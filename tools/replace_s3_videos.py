"""Put the small BildeQuiz videos on S3 under the SAME names, so no quiz has to change.

For each video that tools/shrink_bildequiz_videos.py re-encoded (report.json):
  1. the backend on EC2 signs a 5-minute upload link with its own utils/s3Upload.js
     (the AWS keys never leave the server; the link is never printed),
  2. the new file is PUT with the same Content-Type as before,
  3. the public link is checked: new size, same Content-Type, index first (starts at once).
A video that is already on S3 with exactly these bytes (S3 ETag = MD5 of the file) is skipped,
so running it again after a stop only does the rest.

Rollback = run it with the originals folder (manifest.json, no report.json), e.g.
5_backups/2026-12-24_bildequiz_videos_original: it puts back only the videos that differ on S3,
checks size + Content-Type (some originals have the index at the end, as before) and logs to
restored.json there. A file name ("Blue star.mp4" or "Blue%20star.mp4") limits it to that file.

  python3 tools/replace_s3_videos.py <dir with report.json + new files> [file name ...]
  python3 tools/replace_s3_videos.py <originals dir with manifest.json> [file name ...]
"""
import hashlib
import json
import os
import shlex
import subprocess
import sys
import urllib.parse
import urllib.request

EC2 = "bestefar-ec2"
BACKEND = "/home/ubuntu/bestefar-backend"
SIGN = ("require('./utils/s3Upload').generatePresignedUrl(process.argv[1], process.argv[2])"
        ".then(u => process.stdout.write(u)).catch(e => { console.error(e.message); process.exit(1); })")


def signed_put_url(key, content_type):
    remote = f"cd {BACKEND} && node -e {shlex.quote(SIGN)} {shlex.quote(key)} {shlex.quote(content_type)}"
    return subprocess.run(["ssh", EC2, remote], capture_output=True, text=True, check=True).stdout.strip()


def head(url):
    req = urllib.request.Request(url, method="HEAD")
    with urllib.request.urlopen(req, timeout=60) as r:
        return int(r.headers["Content-Length"]), r.headers["Content-Type"], r.headers.get("ETag", "")


def index_first_online(url):
    """Walk the top-level boxes of the public file with small range requests."""
    pos = 0
    for _ in range(20):
        req = urllib.request.Request(url, headers={"Range": f"bytes={pos}-{pos + 15}"})
        with urllib.request.urlopen(req, timeout=60) as r:
            b = r.read()
        size, kind = int.from_bytes(b[:4], "big"), b[4:8]
        if size == 1:
            size = int.from_bytes(b[8:16], "big")
        if kind == b"moov":
            return True
        if kind == b"mdat" or size == 0:
            return False
        pos += size
    return False


def md5(path):
    h = hashlib.md5()
    with open(path, "rb") as f:
        for block in iter(lambda: f.read(1 << 20), b""):
            h.update(block)
    return h.hexdigest()


def main(folder, only):
    rollback = not os.path.exists(os.path.join(folder, "report.json"))
    rows = json.load(open(os.path.join(folder, "manifest.json" if rollback else "report.json")))
    log_path = os.path.join(folder, "restored.json" if rollback else "replaced.json")
    log = json.load(open(log_path)) if os.path.exists(log_path) else []
    for r in rows:
        name = os.path.basename(r["url"])
        path = os.path.join(folder, name)
        if only and name not in only and urllib.parse.unquote(name) not in only:
            continue
        if not os.path.exists(path) or (not rollback and not r.get("reasons")):
            continue                                  # not re-encoded: nothing to replace
        key = urllib.parse.unquote(r["key"])          # the real S3 key ("Big star.mp4", not "Big%20star.mp4")
        ctype = r["contentType"]
        new_bytes = os.path.getsize(path)
        before = head(r["url"])
        if before[2].strip('"') == md5(path):
            print(f"SAME {new_bytes / 1e6:6.1f} MB already on S3, skipped  {key}")
            continue
        put = signed_put_url(key, ctype)
        subprocess.run(["curl", "-sf", "-X", "PUT", "-T", path, "-H", f"Content-Type: {ctype}", put],
                       check=True, capture_output=True)
        after = head(r["url"])
        fast = index_first_online(r["url"])
        # the small videos must start at once; an original goes back exactly as it was
        ok = after[0] == new_bytes and after[1] == ctype and (fast or rollback)
        log.append({"key": key, "url": r["url"], "contentType": ctype, "before_bytes": before[0],
                    "after_bytes": after[0], "etag": after[2], "faststart": fast, "ok": ok})
        json.dump(log, open(log_path, "w"), ensure_ascii=False, indent=1)
        print(f"{'OK  ' if ok else 'FAIL'} {before[0] / 1e6:7.1f} MB -> {after[0] / 1e6:6.1f} MB  {after[1]}  start at once={fast}  {key}")
        if not ok:
            sys.exit("stopped: check this file before going on")


if __name__ == "__main__":
    main(sys.argv[1], set(sys.argv[2:]))
