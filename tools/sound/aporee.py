"""Search archive.org audio (radio aporee field recordings and others) with free licences only.

usage: python3 -I tools/sound/aporee.py 'lucene query' ...
"""
import json, sys, time, urllib.parse, urllib.request

UA = "sound-fetch-bot/1.0"
FREE = ('(licenseurl:*publicdomain* OR licenseurl:*\\/licenses\\/by\\/*)')


def search(q, rows=25):
    params = [("q", f"({q}) AND {FREE} AND mediatype:audio"), ("fl[]", "identifier"), ("fl[]", "title"),
              ("fl[]", "licenseurl"), ("fl[]", "creator"), ("rows", str(rows)), ("output", "json"),
              ("sort[]", "downloads desc")]
    req = urllib.request.Request("https://archive.org/advancedsearch.php?" + urllib.parse.urlencode(params),
                                 headers={"User-Agent": UA})
    with urllib.request.urlopen(req, timeout=90) as r:
        return json.load(r)["response"]["docs"]


if __name__ == "__main__":
    for q in sys.argv[1:]:
        print("=== " + q)
        for d in search(q):
            print(f"{d['identifier'][:40]:40} {d.get('licenseurl', '')[30:]:18} {str(d.get('title'))[:150]}")
        sys.stdout.flush()
        time.sleep(1)
