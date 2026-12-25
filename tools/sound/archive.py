"""List audio files of archive.org items into a TSV index.

usage: python3 -I tools/sound/archive.py OUT.tsv identifier [identifier...]
"""
import json, sys, time, urllib.request

UA = "sound-fetch-bot/1.0"


def metadata(item):
    req = urllib.request.Request("https://archive.org/metadata/" + item, headers={"User-Agent": UA})
    with urllib.request.urlopen(req, timeout=120) as r:
        return json.load(r)


if __name__ == "__main__":
    with open(sys.argv[1], "a") as out:
        for item in sys.argv[2:]:
            d = metadata(item)
            lic = d.get("metadata", {}).get("licenseurl", "")
            n = 0
            for f in d.get("files", []):
                if f["name"].lower().endswith((".flac", ".wav", ".mp3", ".ogg", ".aif", ".aiff")):
                    out.write("\t".join([item, f["name"], str(f.get("length", "")), str(f.get("size", "")), lic]) + "\n")
                    n += 1
            print(item, n, lic)
            time.sleep(1)
