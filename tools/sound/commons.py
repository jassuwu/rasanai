"""Search Wikimedia Commons for audio. Prints: seconds | licence | author | title.

usage: python3 -I tools/sound/commons.py "rain roof" "purring cat" ...
"""
import html, json, re, sys, time, urllib.parse, urllib.request

UA = "sound-fetch-bot/1.0"
API = "https://commons.wikimedia.org/w/api.php"


def call(params):
    url = API + "?" + urllib.parse.urlencode({"format": "json", "maxlag": "5", **params})
    for attempt in range(12):
        try:
            with urllib.request.urlopen(urllib.request.Request(url, headers={"User-Agent": UA}), timeout=60) as r:
                data = json.load(r)
        except Exception as e:
            data = {"error": {"code": str(e)}}
        if "error" not in data:
            return data
        time.sleep(min(30, 2 + 2 * attempt))
    raise RuntimeError(data["error"])


def text(s):
    return re.sub(r"\s+", " ", html.unescape(re.sub(r"<[^>]+>", " ", s or ""))).strip()


def info(page):
    ii = page["imageinfo"][0]
    m = ii.get("extmetadata", {})
    get = lambda k: text(m.get(k, {}).get("value", ""))
    return {
        "title": page["title"], "seconds": ii.get("duration", 0), "bytes": ii.get("size", 0),
        "url": ii["url"], "page": ii["descriptionurl"], "licence": get("LicenseShortName"),
        "author": get("Artist"), "desc": get("ImageDescription"), "credit": get("Credit"),
    }


PROPS = {"prop": "imageinfo", "iiprop": "url|size|extmetadata"}


def search(term, limit=20):
    d = call({"action": "query", "generator": "search", "gsrnamespace": "6", "gsrlimit": str(limit),
              "gsrsearch": "filetype:audio " + term, **PROPS})
    pages = sorted(d.get("query", {}).get("pages", {}).values(), key=lambda p: p.get("index", 0))
    return [info(p) for p in pages if "imageinfo" in p]


def lookup(title):
    d = call({"action": "query", "titles": title, **PROPS})
    return info(next(iter(d["query"]["pages"].values())))


if __name__ == "__main__":
    for term in sys.argv[1:]:
        print("=== " + term)
        try:
            for r in search(term):
                print(f"{r['seconds']:7.1f} | {r['licence'][:14]:14} | {r['author'][:30]:30} | {r['title'][5:]}")
        except RuntimeError as e:
            print("failed", str(e)[:80])
        sys.stdout.flush()
        time.sleep(1.5)
