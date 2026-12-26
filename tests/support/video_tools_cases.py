"""Unit tests for the BildeQuiz video tools (Dec 2026), run by tests/video-tools.test.js.

tools/shrink_bildequiz_videos.py  - which videos need work, the ffmpeg command, the run itself
                                    (and one real ffmpeg run on two tiny made-up videos)
tools/replace_s3_videos.py        - against a fake S3 on localhost (HEAD, ranged GET, PUT), so the
                                    tool's own urllib + curl code runs; only the EC2 signer is replaced

TOOLS_ROOT=<dir with tools/> runs the same cases on other copies of the tools (fail-on-old check).
Prints one JSON line per case: {"name", "ok", "msg"}.
"""
import hashlib
import http.server
import importlib.util
import io
import json
import os
import shutil
import subprocess
import sys
import tempfile
import threading
import unittest
import urllib.parse
from contextlib import redirect_stdout
from unittest import mock

sys.dont_write_bytecode = True  # no __pycache__ in tools/
TOOLS = os.path.join(os.environ.get("TOOLS_ROOT") or os.path.join(os.path.dirname(__file__), "..", ".."), "tools")


def load(name):
    spec = importlib.util.spec_from_file_location(name, os.path.join(TOOLS, name + ".py"))
    mod = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(mod)
    return mod


shrink = load("shrink_bildequiz_videos")
replace = load("replace_s3_videos")


# ---- made-up MP4 files: only the top-level boxes matter for "index first" ----
def box(kind, payload_len, big=False):
    if big:  # 64-bit size: size field 1, real size in the next 8 bytes
        return (1).to_bytes(4, "big") + kind + (16 + payload_len).to_bytes(8, "big") + b"\0" * payload_len
    return (8 + payload_len).to_bytes(4, "big") + kind + b"\0" * payload_len


def mp4(*boxes):
    return b"".join(boxes)


MOOV_FIRST = mp4(box(b"ftyp", 16), box(b"moov", 200), box(b"mdat", 3000))
MDAT_FIRST = mp4(box(b"ftyp", 16), box(b"mdat", 3000), box(b"moov", 200))


def write(path, data):
    with open(path, "wb") as f:
        f.write(data)
    return path


# ---- fake S3: HEAD / ranged GET / PUT, keys stored unquoted like S3 does ----
class FakeS3(http.server.ThreadingHTTPServer):
    def __init__(self):
        super().__init__(("127.0.0.1", 0), FakeS3Handler)
        self.store, self.puts, self.force_type = {}, [], None
        threading.Thread(target=self.serve_forever, daemon=True).start()

    @property
    def base(self):
        return f"http://127.0.0.1:{self.server_address[1]}"

    def put_object(self, key, data, ctype):
        self.store[key] = (data, ctype, '"%s"' % hashlib.md5(data).hexdigest())

    def url(self, key):  # the public link, as in report.json (spaces as %20)
        return self.base + "/" + urllib.parse.quote(key)


class FakeS3Handler(http.server.BaseHTTPRequestHandler):
    def log_message(self, *a):
        pass

    def _key(self):
        return urllib.parse.unquote(urllib.parse.urlsplit(self.path).path.lstrip("/"))

    def _head(self, status, data, ctype, etag, extra=None):
        self.send_response(status)
        self.send_header("Content-Length", str(len(data)))
        self.send_header("Content-Type", ctype)
        self.send_header("ETag", etag)
        for k, v in (extra or {}).items():
            self.send_header(k, v)
        self.end_headers()

    def do_HEAD(self):
        obj = self.server.store.get(self._key())
        if not obj:
            self.send_error(404)
            return
        self._head(200, *obj)

    def do_GET(self):
        obj = self.server.store.get(self._key())
        if not obj:
            self.send_error(404)
            return
        data, ctype, etag = obj
        rng = self.headers.get("Range")
        if rng:
            a, b = (int(x) for x in rng.split("=")[1].split("-"))
            if a >= len(data):
                self.send_error(416)
                return
            part = data[a:b + 1]
            self._head(206, part, ctype, etag, {"Content-Range": f"bytes {a}-{a + len(part) - 1}/{len(data)}"})
            self.wfile.write(part)
            return
        self._head(200, data, ctype, etag)
        self.wfile.write(data)

    def do_PUT(self):
        data = self.rfile.read(int(self.headers["Content-Length"]))
        ctype = self.server.force_type or self.headers.get("Content-Type")
        self.server.puts.append((self._key(), ctype))
        self.server.put_object(self._key(), data, ctype)
        self.send_response(200)
        self.send_header("Content-Length", "0")
        self.end_headers()


class Base(unittest.TestCase):
    def setUp(self):
        self.dir = tempfile.mkdtemp(prefix="video-tools-")
        self.addCleanup(shutil.rmtree, self.dir, True)

    def path(self, *parts):
        return os.path.join(self.dir, *parts)


class ReplaceS3(Base):
    def setUp(self):
        super().setUp()
        self.s3 = FakeS3()
        self.addCleanup(self.s3.server_close)
        self.addCleanup(self.s3.shutdown)
        self.signed = []

        def sign(key, ctype):  # stands in for the EC2 signer; keeps what it was asked for
            self.signed.append((key, ctype))
            return self.s3.base + "/" + urllib.parse.quote(key) + "?X-Amz-Signature=test"

        patcher = mock.patch.object(replace, "signed_put_url", side_effect=sign)
        patcher.start()
        self.addCleanup(patcher.stop)

    def row(self, key, ctype="video/mp4", reasons=("3840x2160",)):
        return {"key": urllib.parse.quote(key), "url": self.s3.url(key), "contentType": ctype,
                "quizName": "Q", "bytes": 0, "reasons": list(reasons)}

    def report(self, folder, rows, name="report.json"):
        os.makedirs(folder, exist_ok=True)
        json.dump(rows, open(os.path.join(folder, name), "w"))

    def run_tool(self, folder, only=()):
        out = io.StringIO()
        with redirect_stdout(out):
            replace.main(folder, set(only))
        return out.getvalue()

    def log(self, folder, name="replaced.json"):
        return json.load(open(os.path.join(folder, name)))

    def test_replaces_only_the_re_encoded_videos_under_the_same_name(self):
        small = self.path("small")
        os.makedirs(small)
        big = mp4(box(b"ftyp", 16), box(b"mdat", 9000), box(b"moov", 200))
        for key in ("imageFiles/Blue star.mp4", "imageFiles/kept.mp4", "imageFiles/missing.mp4"):
            self.s3.put_object(key, big, "video/mp4")
        write(os.path.join(small, "Blue%20star.mp4"), MOOV_FIRST)
        write(os.path.join(small, "kept.mp4"), MOOV_FIRST)  # not re-encoded: must stay as it is
        self.report(small, [self.row("imageFiles/Blue star.mp4"), self.row("imageFiles/kept.mp4", reasons=()),
                            self.row("imageFiles/missing.mp4")])
        out = self.run_tool(small)
        self.assertEqual(self.signed, [("imageFiles/Blue star.mp4", "video/mp4")], "the real S3 key, with a space")
        self.assertEqual(self.s3.store["imageFiles/Blue star.mp4"][0], MOOV_FIRST)
        self.assertEqual(self.s3.store["imageFiles/kept.mp4"][0], big)
        self.assertEqual(self.s3.store["imageFiles/missing.mp4"][0], big)
        [entry] = self.log(small)
        self.assertEqual((entry["ok"], entry["faststart"], entry["before_bytes"], entry["after_bytes"]),
                         (True, True, len(big), len(MOOV_FIRST)))
        self.assertIn("OK ", out)

    def test_mov_keeps_its_content_type(self):
        small = self.path("small")
        os.makedirs(small)
        self.s3.put_object("imageFiles/leaf.mov", MDAT_FIRST * 3, "video/quicktime")
        write(os.path.join(small, "leaf.mov"), MOOV_FIRST)
        self.report(small, [self.row("imageFiles/leaf.mov", ctype="video/quicktime")])
        self.run_tool(small)
        self.assertEqual(self.s3.puts, [("imageFiles/leaf.mov", "video/quicktime")])
        self.assertTrue(self.log(small)[0]["ok"])

    def test_stops_when_the_new_file_would_not_start_at_once(self):
        small = self.path("small")
        os.makedirs(small)
        for key in ("imageFiles/a.mp4", "imageFiles/b.mp4"):
            self.s3.put_object(key, MOOV_FIRST * 5, "video/mp4")
        write(os.path.join(small, "a.mp4"), MDAT_FIRST)  # index at the end
        write(os.path.join(small, "b.mp4"), MOOV_FIRST)
        self.report(small, [self.row("imageFiles/a.mp4"), self.row("imageFiles/b.mp4")])
        with self.assertRaises(SystemExit) as stop:
            self.run_tool(small)
        self.assertIn("stopped", str(stop.exception))
        self.assertEqual([e["ok"] for e in self.log(small)], [False])
        self.assertEqual(self.s3.store["imageFiles/b.mp4"][0], MOOV_FIRST * 5, "nothing after the failed file")

    def test_stops_when_s3_answers_with_another_content_type(self):
        small = self.path("small")
        os.makedirs(small)
        self.s3.put_object("imageFiles/a.mp4", MDAT_FIRST * 2, "video/mp4")
        self.s3.force_type = "binary/octet-stream"
        write(os.path.join(small, "a.mp4"), MOOV_FIRST)
        self.report(small, [self.row("imageFiles/a.mp4")])
        with self.assertRaises(SystemExit):
            self.run_tool(small)
        self.assertFalse(self.log(small)[0]["ok"])

    def test_running_again_skips_what_is_already_on_s3(self):
        small = self.path("small")
        os.makedirs(small)
        for key in ("imageFiles/a.mp4", "imageFiles/b.mp4"):
            self.s3.put_object(key, MDAT_FIRST * 4, "video/mp4")
        write(os.path.join(small, "a.mp4"), MOOV_FIRST)
        write(os.path.join(small, "b.mp4"), MOOV_FIRST + box(b"free", 8))
        self.report(small, [self.row("imageFiles/a.mp4"), self.row("imageFiles/b.mp4")])
        self.run_tool(small)
        self.assertEqual(len(self.s3.puts), 2)
        out = self.run_tool(small)
        self.assertEqual(len(self.s3.puts), 2, "no second upload")
        self.assertEqual(len(self.signed), 2, "no new upload link asked from EC2")
        self.assertEqual(len(self.log(small)), 2, "log not doubled")
        self.assertEqual(out.count("already on S3"), 2)

    def test_a_file_name_limits_the_run_with_or_without_percent20(self):
        small = self.path("small")
        os.makedirs(small)
        for key in ("imageFiles/Blue star.mp4", "imageFiles/Big star.mp4"):
            self.s3.put_object(key, MDAT_FIRST * 4, "video/mp4")
        write(os.path.join(small, "Blue%20star.mp4"), MOOV_FIRST)
        write(os.path.join(small, "Big%20star.mp4"), MOOV_FIRST)
        self.report(small, [self.row("imageFiles/Blue star.mp4"), self.row("imageFiles/Big star.mp4")])
        self.run_tool(small, ["Blue star.mp4"])
        self.assertEqual([k for k, _ in self.s3.puts], ["imageFiles/Blue star.mp4"])
        self.run_tool(small, ["Big%20star.mp4"])
        self.assertEqual([k for k, _ in self.s3.puts], ["imageFiles/Blue star.mp4", "imageFiles/Big star.mp4"])

    def test_rollback_with_the_originals_folder_puts_back_only_what_changed(self):
        orig = self.path("originals")
        os.makedirs(orig)
        original_slow = MDAT_FIRST * 6  # one original had the index at the end: it goes back like that
        write(os.path.join(orig, "Dovendyr.mp4"), original_slow)
        write(os.path.join(orig, "Lyset.mp4"), MOOV_FIRST * 6)
        write(os.path.join(orig, "untouched.mp4"), MOOV_FIRST * 2)
        self.s3.put_object("imageFiles/Dovendyr.mp4", MOOV_FIRST, "video/mp4")  # the small ones are live
        self.s3.put_object("imageFiles/Lyset.mp4", MOOV_FIRST, "video/mp4")
        self.s3.put_object("imageFiles/untouched.mp4", MOOV_FIRST * 2, "video/mp4")
        manifest = [{k: v for k, v in self.row(k).items() if k != "reasons"}
                    for k in ("imageFiles/Dovendyr.mp4", "imageFiles/Lyset.mp4", "imageFiles/untouched.mp4")]
        self.report(orig, manifest, "manifest.json")
        self.run_tool(orig)
        self.assertEqual(self.s3.store["imageFiles/Dovendyr.mp4"][0], original_slow)
        self.assertEqual(self.s3.store["imageFiles/Lyset.mp4"][0], MOOV_FIRST * 6)
        self.assertEqual([k for k, _ in self.signed], ["imageFiles/Dovendyr.mp4", "imageFiles/Lyset.mp4"])
        log = self.log(orig, "restored.json")
        self.assertEqual([(e["key"], e["ok"]) for e in log], [("imageFiles/Dovendyr.mp4", True), ("imageFiles/Lyset.mp4", True)])
        self.assertFalse(os.path.exists(os.path.join(orig, "replaced.json")))

    def test_index_first_online_reads_the_boxes_with_small_ranges(self):
        cases = {
            "moov first": (MOOV_FIRST, True),
            "mdat first": (MDAT_FIRST, False),
            "free box before moov": (mp4(box(b"ftyp", 16), box(b"free", 40), box(b"moov", 60), box(b"mdat", 500)), True),
            "64-bit free box before moov": (mp4(box(b"ftyp", 16), box(b"free", 40, big=True), box(b"moov", 60), box(b"mdat", 50)), True),
            "64-bit mdat first": (mp4(box(b"ftyp", 16), box(b"mdat", 500, big=True), box(b"moov", 60)), False),
        }
        for label, (data, want) in cases.items():
            self.s3.put_object("imageFiles/x.mp4", data, "video/mp4")
            self.assertIs(replace.index_first_online(self.s3.url("imageFiles/x.mp4")), want, label)


class ShrinkRules(Base):
    INFO = {"w": 1920, "h": 1080, "fps": 25.0, "kbps": 4000, "sec": 10.0, "audio": True}

    def test_index_first_on_local_files(self):
        cases = {
            "moov first": (MOOV_FIRST, True),
            "mdat first": (MDAT_FIRST, False),
            "64-bit free box before moov": (mp4(box(b"ftyp", 16), box(b"free", 40, big=True), box(b"moov", 60), box(b"mdat", 50)), True),
            "64-bit mdat first": (mp4(box(b"ftyp", 16), box(b"mdat", 500, big=True), box(b"moov", 60)), False),
            "mdat to the end of the file (size 0)": (mp4(box(b"ftyp", 16), b"\0\0\0\0mdat" + b"\0" * 100), False),
            "empty file": (b"", False),
            "cut off after ftyp": (box(b"ftyp", 16), False),
        }
        for label, (data, want) in cases.items():
            self.assertIs(shrink.index_first(write(self.path("v.mp4"), data)), want, label)

    def test_which_videos_need_work(self):
        ok = dict(self.INFO)
        self.assertEqual(shrink.needs_work(ok, True), [], "1080p 25 fps 4 Mbit/s, index first: kept")
        self.assertEqual(shrink.needs_work({**ok, "fps": 29.97}, True), [], "NTSC 29.97 is fine")
        self.assertEqual(shrink.needs_work({**ok, "fps": 30.4}, True), [])
        self.assertEqual(shrink.needs_work({**ok, "kbps": 5000}, True), [], "5 Mbit/s is the limit, not over it")
        self.assertEqual(shrink.needs_work({**ok, "w": 3840, "h": 2160}, True), ["3840x2160"])
        self.assertEqual(shrink.needs_work({**ok, "fps": 59.94}, True), ["60 fps"])
        self.assertEqual(shrink.needs_work({**ok, "kbps": 5001}, True), ["5001 kb/s"])
        self.assertEqual(shrink.needs_work(ok, False), ["index at the end"])
        self.assertEqual(shrink.needs_work({"w": 3840, "h": 2160, "fps": 60.0, "kbps": 90000}, False),
                         ["3840x2160", "60 fps", "90000 kb/s", "index at the end"])

    def ffmpeg_cmd(self, info, dst):
        with mock.patch.object(shrink.subprocess, "run") as run:
            shrink.encode("in.mp4", dst, info)
        return run.call_args[0][0]

    def test_ffmpeg_command(self):
        cmd = self.ffmpeg_cmd(self.INFO, "out.mp4")
        vf = cmd[cmd.index("-vf") + 1]
        self.assertEqual(vf, "scale=-2:'min(1080,ih)':out_range=tv,format=yuv420p", "no fps filter at 25 fps")
        for pair in (["-c:v", "libx264"], ["-profile:v", "high"], ["-level:v", "4.1"], ["-pix_fmt", "yuv420p"],
                     ["-movflags", "+faststart"], ["-c:a", "aac"], ["-b:a", "128k"], ["-f", "mp4"], ["-map", "0:a:0?"]):
            self.assertIn(pair, [cmd[i:i + 2] for i in range(len(cmd) - 1)], pair)
        self.assertIn(["-map", "0:v:0"], [cmd[i:i + 2] for i in range(len(cmd) - 1)], "first video stream only")
        self.assertEqual(cmd[-1], "out.mp4")
        self.assertNotIn("-an", cmd)

    def test_ffmpeg_command_60fps_no_sound_and_mov(self):
        cmd = self.ffmpeg_cmd({**self.INFO, "fps": 60.0, "audio": False}, "leaf.MOV")
        self.assertIn("fps=30", cmd[cmd.index("-vf") + 1])
        self.assertIn("-an", cmd)
        self.assertNotIn("aac", cmd)
        self.assertEqual(cmd[cmd.index("-f") + 1], "mov", "a .mov stays a .mov (also in capitals)")


class ShrinkRun(Base):
    def manifest(self, folder, files):
        rows = [{"url": f"https://s3.example/imageFiles/{n}", "key": f"imageFiles/{n}", "bytes": b,
                 "quizName": "Om rare dyr", "contentType": "video/mp4"} for n, b in files]
        json.dump(rows, open(os.path.join(folder, "manifest.json"), "w"))

    def test_incomplete_download_stops_unless_available_only(self):
        orig, out = self.path("orig"), self.path("out")
        os.makedirs(orig)
        write(os.path.join(orig, "a.mp4"), MOOV_FIRST)
        self.manifest(orig, [("a.mp4", len(MOOV_FIRST) + 10)])  # still downloading
        with self.assertRaises(SystemExit) as stop, redirect_stdout(io.StringIO()):
            shrink.main(orig, out)
        self.assertIn("incomplete download: a.mp4", str(stop.exception))
        with redirect_stdout(io.StringIO()):
            shrink.main(orig, out, available_only=True)
        self.assertEqual(json.load(open(os.path.join(out, "report.json"))), [])

    def test_report_and_no_second_encode_of_a_finished_file(self):
        orig, out = self.path("orig"), self.path("out")
        os.makedirs(orig)
        write(os.path.join(orig, "big.mp4"), MDAT_FIRST)
        write(os.path.join(orig, "fine.mp4"), MOOV_FIRST)
        self.manifest(orig, [("big.mp4", len(MDAT_FIRST)), ("fine.mp4", len(MOOV_FIRST))])
        infos = {"big.mp4": {"w": 3840, "h": 2160, "fps": 60.0, "kbps": 20000, "sec": 9.0, "audio": False},
                 "fine.mp4": {"w": 1280, "h": 720, "fps": 25.0, "kbps": 2000, "sec": 9.0, "audio": True}}
        small = {"w": 1920, "h": 1080, "fps": 30.0, "kbps": 3000, "sec": 9.0, "audio": False}
        encoded = []

        def fake_encode(src, dst, info):
            encoded.append(os.path.basename(src))
            write(dst, MOOV_FIRST)

        probe = lambda p: small if os.path.dirname(p) == out else infos[os.path.basename(p)]
        with mock.patch.object(shrink, "probe", side_effect=probe), \
             mock.patch.object(shrink, "encode", side_effect=fake_encode), redirect_stdout(io.StringIO()):
            shrink.main(orig, out)
            shrink.main(orig, out)  # second run: the finished file is not encoded again
        self.assertEqual(encoded, ["big.mp4"])
        report = {os.path.basename(r["url"]): r for r in json.load(open(os.path.join(out, "report.json")))}
        self.assertEqual(report["big.mp4"]["reasons"], ["3840x2160", "60 fps", "20000 kb/s", "index at the end"])
        self.assertEqual(report["big.mp4"]["after"], {**small, "bytes": len(MOOV_FIRST), "faststart": True})
        self.assertEqual(report["fine.mp4"]["reasons"], [])
        self.assertNotIn("after", report["fine.mp4"])
        self.assertFalse(os.path.exists(os.path.join(out, "fine.mp4")), "a video that is fine is not copied")
        self.assertEqual(open(os.path.join(orig, "big.mp4"), "rb").read(), MDAT_FIRST, "originals never change")


@unittest.skipUnless(shutil.which("ffmpeg") and shutil.which("ffprobe"), "ffmpeg not installed")
class ShrinkRealFfmpeg(Base):
    def test_real_encode_small_fast_start_plain_yuv420p(self):
        orig, out = self.path("orig"), self.path("out")
        os.makedirs(orig)
        src = os.path.join(orig, "big.mp4")
        # 2 s, 60 fps, full-range colour (like the phone videos that needed the yuv420p fix), sound,
        # index at the end (the mp4 default without +faststart)
        subprocess.run(["ffmpeg", "-v", "error", "-y", "-f", "lavfi", "-i", "testsrc2=size=640x360:rate=60:duration=2",
                        "-f", "lavfi", "-i", "sine=frequency=440:duration=2", "-pix_fmt", "yuvj420p",
                        "-c:v", "libx264", "-c:a", "aac", "-shortest", src], check=True)
        fine = os.path.join(orig, "fine.mp4")
        subprocess.run(["ffmpeg", "-v", "error", "-y", "-f", "lavfi", "-i", "testsrc2=size=320x180:rate=25:duration=2",
                        "-pix_fmt", "yuv420p", "-c:v", "libx264", "-b:v", "300k", "-movflags", "+faststart", fine], check=True)
        self.assertFalse(shrink.index_first(src))
        json.dump([{"url": f"https://s3.example/imageFiles/{n}", "key": f"imageFiles/{n}", "bytes": os.path.getsize(p),
                    "quizName": "Test", "contentType": "video/mp4"} for n, p in (("big.mp4", src), ("fine.mp4", fine))],
                  open(os.path.join(orig, "manifest.json"), "w"))
        with mock.patch.object(shrink, "MAX_H", 180), redirect_stdout(io.StringIO()):
            shrink.main(orig, out)
        report = {os.path.basename(r["url"]): r for r in json.load(open(os.path.join(out, "report.json")))}
        after = report["big.mp4"]["after"]
        self.assertEqual((after["w"], after["h"]), (320, 180))
        self.assertAlmostEqual(after["fps"], 30.0, places=2)
        self.assertTrue(after["faststart"])
        self.assertTrue(after["audio"], "sound kept")
        self.assertAlmostEqual(after["sec"], 2.0, delta=0.1)
        pix = subprocess.run(["ffprobe", "-v", "error", "-select_streams", "v:0", "-show_entries",
                              "stream=pix_fmt,profile", "-of", "json", os.path.join(out, "big.mp4")],
                             capture_output=True, text=True, check=True).stdout
        stream = json.loads(pix)["streams"][0]
        self.assertEqual(stream["pix_fmt"], "yuv420p", "plain yuv420p (plays on every iPhone/iPad), not yuvj420p")
        self.assertEqual(stream["profile"], "High")
        self.assertEqual(report["fine.mp4"]["reasons"], [])
        self.assertFalse(os.path.exists(os.path.join(out, "fine.mp4")))


class JsonResult(unittest.TextTestResult):
    def __init__(self, *a, **k):
        super().__init__(*a, **k)
        self.rows = []

    def addSuccess(self, test):
        self.rows.append({"name": test.id().split(".", 1)[1], "ok": True, "msg": ""})

    def addFailure(self, test, err):
        self.rows.append({"name": test.id().split(".", 1)[1], "ok": False, "msg": self._exc_info_to_string(err, test)})

    addError = addFailure

    def addSkip(self, test, reason):
        self.rows.append({"name": test.id().split(".", 1)[1], "ok": True, "msg": "", "skipped": reason})


if __name__ == "__main__":
    suite = unittest.defaultTestLoader.loadTestsFromModule(sys.modules[__name__])
    result = unittest.TextTestRunner(stream=io.StringIO(), resultclass=JsonResult).run(suite)
    for row in result.rows:
        print(json.dumps(row))
