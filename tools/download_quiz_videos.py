"""Download the videos of all BildeQuiz or BilderMusikk shows, as the start for
tools/shrink_bildequiz_videos.py (writes the manifest.json it reads).

Reads the public show lists of api.bestefar.no (read-only) and downloads every video once
(a video used twice gets dup=true on the later rows). Files keep their S3 names. Running it
again skips files that are already complete, so a broken download can just be started again.

  python3 tools/download_quiz_videos.py imagemusic <out dir>
  python3 tools/download_quiz_videos.py image <out dir>
"""
import json
import os
import sys
import time
import urllib.parse
import urllib.request

API = "https://api.bestefar.no/api"
LISTS = {
    "image": (f"{API}/image-quiz/get-all-image-quizzes", "quizForms", "mediaFileUrl"),
    "imagemusic": (f"{API}/image-music/get-all-image-music-shows", "screens", "mediaFileUrl"),
}
VIDEO = (".mp4", ".mov", ".m4v", ".webm")


def shows(kind):
    url, _, _ = LISTS[kind]
    data = json.load(urllib.request.urlopen(url, timeout=120))
    if isinstance(data, dict):
        data = next((v for v in data.values() if isinstance(v, list)), [])
    return data


def video_rows(kind, show_list):
    """One row per video use, in show order; the same file twice -> dup on the later rows."""
    _, pages_field, url_field = LISTS[kind]
    rows, seen = [], set()
    for show in show_list:
        for i, page in enumerate(show.get(pages_field) or []):
            url = (page.get(url_field) or "").split("?")[0]
            if not url.lower().endswith(VIDEO):
                continue
            rows.append({"quizId": show.get("_id") or show.get("id"), "quizName": show.get("quizName", ""), "form": i,
                         "key": urllib.parse.urlsplit(url).path.lstrip("/"), "url": url, "dup": url in seen})
            seen.add(url)
    return rows


def head(url):
    with urllib.request.urlopen(urllib.request.Request(url, method="HEAD"), timeout=60) as r:
        return int(r.headers["Content-Length"]), r.headers.get("Content-Type", ""), r.headers.get("Cache-Control", "")


def download(url, path, size, tries=5):
    if os.path.exists(path) and os.path.getsize(path) == size:
        return False
    tmp = path + ".part"
    for attempt in range(1, tries + 1):
        try:
            with urllib.request.urlopen(url, timeout=300) as r, open(tmp, "wb") as f:
                while True:
                    block = r.read(1 << 20)
                    if not block:
                        break
                    f.write(block)
            if os.path.getsize(tmp) == size:
                os.replace(tmp, path)
                return True
        except OSError as err:  # connection reset, timeout: try again
            print(f"     try {attempt}/{tries} failed ({err}), again", flush=True)
            time.sleep(3 * attempt)
    sys.exit(f"incomplete download: {os.path.basename(path)}")


def main(kind, out_dir):
    if kind not in LISTS:
        sys.exit(f"type must be one of {', '.join(LISTS)}")
    os.makedirs(out_dir, exist_ok=True)
    rows = video_rows(kind, shows(kind))
    names = {}
    for r in rows:
        names.setdefault(os.path.basename(r["url"]), set()).add(r["url"])
    clash = [n for n, urls in names.items() if len(urls) > 1]
    if clash:
        sys.exit(f"two different videos with the same file name: {clash}")
    for r in rows:
        r["bytes"], r["contentType"], r["cacheControl"] = head(r["url"])
    json.dump(rows, open(os.path.join(out_dir, "manifest.json"), "w"), ensure_ascii=False, indent=1)
    total = sum(r["bytes"] for r in rows if not r["dup"])
    print(f"{len(rows)} video uses, {sum(not r['dup'] for r in rows)} files, {total / 1e6:.0f} MB")
    for r in rows:
        if r["dup"]:
            continue
        got = download(r["url"], os.path.join(out_dir, os.path.basename(r["url"])), r["bytes"])
        print(f"{'got ' if got else 'had '} {r['bytes'] / 1e6:7.1f} MB  {r['quizName'][:24]:24} {os.path.basename(r['url'])[:60]}", flush=True)


if __name__ == "__main__":
    if len(sys.argv) != 3:
        sys.exit(__doc__)
    main(sys.argv[1], sys.argv[2])
