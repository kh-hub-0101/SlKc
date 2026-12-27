"""把 songs.csv 併入 ../songs.json，並補齊 youtubeId 與封面。只需標準函式庫。
用法：python tools/build_songs.py  （選用環境變數 YOUTUBE_API_KEY 自動搜尋影片）"""
import csv, hashlib, json, os, re, urllib.parse, urllib.request
from datetime import date
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
OUT, SRC = ROOT / "songs.json", ROOT / "tools" / "songs.csv"
KEY = os.getenv("YOUTUBE_API_KEY")

def key_of(s):
    return (s["artist"].strip().lower(), s["title"].strip().lower())

def video_id(url):
    m = re.search(r"(?:v=|youtu\.be/|shorts/|embed/)([\w-]{11})", url or "")
    return m.group(1) if m else ""

def search(s):
    q = urllib.parse.urlencode({"part": "snippet", "type": "video", "videoEmbeddable": "true",
        "maxResults": 1, "q": f"{s['artist']} {s['title']} official MV", "key": KEY})
    try:
        with urllib.request.urlopen("https://www.googleapis.com/youtube/v3/search?" + q, timeout=15) as r:
            items = json.load(r)["items"]
        return items[0]["id"]["videoId"] if items else ""
    except Exception as e:
        print("搜尋失敗：", s["title"], e)
        return ""

songs = {key_of(s): s for s in json.loads(OUT.read_text("utf-8"))} if OUT.exists() else {}
with SRC.open(encoding="utf-8-sig", newline="") as f:
    for row in csv.DictReader(f):
        row = {k: (v or "").strip() for k, v in row.items()}
        old = songs.get(key_of(row), {})
        songs[key_of(row)] = {**old, **{k: v for k, v in row.items() if v}}

for k, s in songs.items():
    s.setdefault("id", "k" + hashlib.sha1("|".join(k).encode()).hexdigest()[:12])
    s.setdefault("album", "")
    s["month"] = date.fromisoformat(s["releaseDate"]).month
    vid = video_id(s.get("youtubeUrl")) or s.get("youtubeId", "")
    if not vid and KEY and not s["id"].startswith("demo-"):
        vid = search(s)
        if vid:
            print("請人工確認：", s["artist"], s["title"], vid)
    s["youtubeId"] = vid
    s["youtubeUrl"] = f"https://www.youtube.com/watch?v={vid}" if vid else ""
    s["cover"] = s.get("cover") or (f"https://i.ytimg.com/vi/{vid}/hqdefault.jpg" if vid else "")

result = sorted(songs.values(), key=lambda s: s["releaseDate"])
OUT.write_text(json.dumps(result, ensure_ascii=False, indent=2), "utf-8")
print(f"已寫入 {len(result)} 首")
