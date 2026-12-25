"""Download source recordings listed in sources.json into a scratch directory.

usage: python3 -I tools/sound/fetch.py WORKDIR [key...]

A source is "archive:<item>" (first original audio file), "archive:<item>/<part of file name>",
or "commons:<File title>". Licence, author and page URL go to sources.lock.json.
Downloads are data only; nothing in them is ever executed.
"""
import fcntl, json, os, re, sys, time, urllib.parse, urllib.request

HERE = os.path.dirname(os.path.abspath(__file__))
UA = "sound-fetch-bot/1.0"
AUDIO = (".flac", ".wav", ".mp3", ".ogg", ".oga", ".opus", ".aif", ".aiff", ".m4a")
META = {}


def get(url, timeout=180):
    req = urllib.request.Request(url, headers={"User-Agent": UA})
    with urllib.request.urlopen(req, timeout=timeout) as r:
        return r.read()


def plain(s):
    if isinstance(s, list):
        s = ", ".join(s)
    return re.sub(r"\s+", " ", re.sub(r"<[^>]+>", " ", s or "")).strip()


def archive(ref):
    item, _, want = ref.partition("/")
    if item not in META:
        META[item] = json.loads(get("https://archive.org/metadata/" + item))
    d = META[item]
    m = d["metadata"]
    files = [f for f in d["files"] if f["name"].lower().endswith(AUDIO)]
    if want:
        files = [f for f in files if want.lower() in f["name"].lower()]
        files.sort(key=lambda f: (not f["name"].lower().endswith(".flac"), len(f["name"])))
    else:
        files.sort(key=lambda f: (f.get("source") != "original", not f["name"].lower().endswith((".flac", ".wav"))))
    if not files:
        raise LookupError("no audio matches " + ref)
    f = files[0]
    if int(f.get("size", 0)) > 60e6:  # long uncompressed originals: the mp3 derivative is enough
        stem = f["name"].rsplit(".", 1)[0]
        f = next((g for g in d["files"] if g["name"].lower() == stem.lower() + ".mp3"), f)
    info = {
        "url": "https://archive.org/download/%s/%s" % (item, urllib.parse.quote(f["name"])),
        "page": "https://archive.org/details/" + item,
        "licence": m.get("licenseurl", ""),
        "author": plain(m.get("creator")) or "unnamed uploader",
        "title": plain(m.get("title")),
        "file": f["name"],
    }
    if "aporee" in str(m.get("collection", "")):
        # aporee puts the recordist in the description footer or creator field
        info["desc"] = plain(m.get("description"))[:300]
    return info


def commons(title):
    sys.path.insert(0, HERE)
    import commons as c
    r = c.lookup(title)
    return {"url": r["url"], "page": r["page"], "licence": r["licence"], "author": r["author"],
            "title": r["title"], "file": r["title"], "desc": r["desc"][:300]}


def main():
    work = sys.argv[1]
    os.makedirs(os.path.join(work, "dl"), exist_ok=True)
    sources = json.load(open(os.path.join(HERE, "sources.json")))
    lockpath = os.path.join(HERE, "sources.lock.json")
    lock = json.load(open(lockpath)) if os.path.exists(lockpath) else {}
    for key in sys.argv[2:] or sources:
        kind, _, ref = sources[key].partition(":")
        have = [n for n in os.listdir(os.path.join(work, "dl")) if n.rsplit(".", 1)[0] == key]
        if have and lock.get(key, {}).get("spec") == sources[key]:
            continue
        try:
            info = (archive if kind == "archive" else commons)(ref)
            data = get(info["url"])
        except Exception as e:
            print("FAIL", key, e, flush=True)
            continue
        for n in have:
            os.remove(os.path.join(work, "dl", n))
        ext = urllib.parse.urlparse(info["url"]).path.rsplit(".", 1)[-1].lower()
        with open(os.path.join(work, "dl", key + "." + ext), "wb") as out:
            out.write(data)
        with open(os.path.join(work, "lock.lck"), "w") as guard:  # several fetchers may run at once
            fcntl.flock(guard, fcntl.LOCK_EX)
            lock = json.load(open(lockpath)) if os.path.exists(lockpath) else {}
            lock[key] = {"spec": sources[key], **info}
            json.dump(lock, open(lockpath, "w"), indent=1, ensure_ascii=False, sort_keys=True)
        print("ok", key, len(data) // 1024, "KB", info["licence"][-22:], flush=True)
        time.sleep(1)


if __name__ == "__main__":
    main()
