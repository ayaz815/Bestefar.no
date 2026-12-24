"""Make the BildeQuiz videos small enough for phones and iPads (Dec 2026).

Reads manifest.json (written next to the downloaded originals) and re-encodes only the
videos that need it: bigger than 1080p, more than 30 fps, more than 5 Mbit/s, or with the
index at the end (cannot start before the whole file is downloaded).
Output: same file name and container (.mp4 stays mp4, .mov stays mov), H.264 High 4.1,
yuv420p (plays on every iPhone/iPad), max 1920x1080, max 30 fps, index first (faststart),
sound kept as AAC 128k when there is sound. The originals are never changed.

  python3 tools/shrink_bildequiz_videos.py <originals dir> <output dir> [--available]
  --available: skip videos that are still downloading (run again without it at the end)
"""
import json
import os
import subprocess
import sys

MAX_H, MAX_FPS, MAX_KBPS = 1080, 30, 5000


def probe(path):
    out = subprocess.run(["ffprobe", "-v", "error", "-show_entries",
                          "stream=codec_type,width,height,r_frame_rate:format=duration,bit_rate",
                          "-of", "json", path], capture_output=True, text=True, check=True).stdout
    p = json.loads(out)
    v = next(s for s in p["streams"] if s["codec_type"] == "video")
    num, den = (int(x) for x in v["r_frame_rate"].split("/"))
    return {"w": v["width"], "h": v["height"], "fps": num / den,
            "kbps": int(p["format"].get("bit_rate", 0)) // 1000,
            "sec": float(p["format"]["duration"]),
            "audio": any(s["codec_type"] == "audio" for s in p["streams"])}


def index_first(path):
    """True when the 'moov' index comes before the 'mdat' media data (top-level boxes)."""
    with open(path, "rb") as f:
        while True:
            head = f.read(8)
            if len(head) < 8:
                return False
            size, kind = int.from_bytes(head[:4], "big"), head[4:]
            if size == 1:
                size = int.from_bytes(f.read(8), "big")
                f.seek(size - 16, 1)
            else:
                f.seek(size - 8, 1)
            if kind == b"moov":
                return True
            if kind == b"mdat":
                return False
            if size == 0:
                return False


def needs_work(info, fast):
    reasons = []
    if info["h"] > MAX_H:
        reasons.append(f"{info['w']}x{info['h']}")
    if info["fps"] > MAX_FPS + 0.5:
        reasons.append(f"{info['fps']:.0f} fps")
    if info["kbps"] > MAX_KBPS:
        reasons.append(f"{info['kbps']} kb/s")
    if not fast:
        reasons.append("index at the end")
    return reasons


def encode(src, dst, info):
    # out_range=tv + format: plain yuv420p even when the source is full-range (yuvj420p)
    vf = [f"scale=-2:'min({MAX_H},ih)':out_range=tv"]
    if info["fps"] > MAX_FPS + 0.5:
        vf.append(f"fps={MAX_FPS}")
    vf.append("format=yuv420p")
    cmd = ["ffmpeg", "-v", "error", "-y", "-i", src, "-map", "0:v:0", "-map", "0:a:0?",
           "-vf", ",".join(vf), "-c:v", "libx264", "-preset", "slow", "-crf", "22",
           "-maxrate", "4500k", "-bufsize", "9000k", "-profile:v", "high", "-level:v", "4.1",
           "-pix_fmt", "yuv420p", "-movflags", "+faststart", "-map_metadata", "-1"]
    cmd += ["-c:a", "aac", "-b:a", "128k"] if info["audio"] else ["-an"]
    cmd += ["-f", "mov" if dst.lower().endswith(".mov") else "mp4", dst]
    subprocess.run(cmd, check=True)


def main(orig_dir, out_dir, available_only=False):
    os.makedirs(out_dir, exist_ok=True)
    rows = json.load(open(os.path.join(orig_dir, "manifest.json")))
    report = []
    for r in rows:
        name = os.path.basename(r["url"])
        src, dst = os.path.join(orig_dir, name), os.path.join(out_dir, name)
        if not os.path.exists(src) or os.path.getsize(src) != r["bytes"]:
            if available_only:
                continue
            sys.exit(f"incomplete download: {name}")
        info, fast = probe(src), index_first(src)
        reasons = needs_work(info, fast)
        entry = {**r, "before": {**info, "bytes": r["bytes"], "faststart": fast}, "reasons": reasons}
        if reasons:
            if not os.path.exists(dst):
                encode(src, dst, info)
            after = probe(dst)
            entry["after"] = {**after, "bytes": os.path.getsize(dst), "faststart": index_first(dst)}
        report.append(entry)
        state = f"-> {entry['after']['bytes'] / 1e6:6.1f} MB" if reasons else "   kept"
        print(f"{r['bytes'] / 1e6:7.1f} MB {state}  {r['quizName'][:22]:22} {name[:50]}  {', '.join(reasons)}")
    json.dump(report, open(os.path.join(out_dir, "report.json"), "w"), ensure_ascii=False, indent=1)


if __name__ == "__main__":
    main(sys.argv[1], sys.argv[2], "--available" in sys.argv[3:])
