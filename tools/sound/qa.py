"""Spectrogram sheets of the built library, to check what cannot be heard.

usage: python3 -I tools/sound/qa.py WORKDIR
Loops are drawn twice end to end, so the join sits in the middle of its row. Each one-shot family is one row,
files in number order. Sheets and their row names land in WORKDIR/qa. Frequency is linear, 0 to 12 kHz.
"""
import json, os, subprocess, sys
from concurrent.futures import ThreadPoolExecutor

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.dirname(os.path.dirname(HERE))
DRAW = ("aresample=24000,showspectrumpic=s=1400x150:legend=0:scale=log:drange=90:color=intensity,"
        "pad=1400:158:0:0:white")


def path(entry):
    return os.path.join(ROOT, "public", entry["url"].lstrip("/"))


def row(job):
    out, files, twice = job
    cmd = ["ffmpeg", "-v", "error", "-y", "-threads", "1"]
    if twice:
        cmd += ["-stream_loop", "1", "-i", files[0]]
        graph = "aformat=channel_layouts=mono," + DRAW
    else:
        for f in files:
            cmd += ["-i", f]
        # a short silence after each file separates the members of a family
        graph = "".join(f"[{i}:a]apad=pad_dur=0.25[a{i}];" for i in range(len(files)))
        graph += "".join(f"[a{i}]" for i in range(len(files))) + f"concat=n={len(files)}:v=0:a=1," + DRAW
    subprocess.run(cmd + ["-filter_complex", graph, "-frames:v", "1", out], check=True)


def main():
    out = os.path.join(sys.argv[1], "qa")
    os.makedirs(out, exist_ok=True)
    built = json.load(open(os.path.join(HERE, "built.json")))
    groups = {}
    for name in sorted(built):
        b = built[name]
        groups.setdefault((not b["loop"], b["group"]), []).append(path(b))
    jobs = {False: [], True: []}
    for (shot, group), files in sorted(groups.items()):
        jobs[shot].append((os.path.join(out, group + ".png"), files, not shot))
    with ThreadPoolExecutor(8) as pool:
        list(pool.map(row, jobs[False] + jobs[True]))
    for shot, prefix in ((False, "loops"), (True, "shots")):
        for n in range(0, len(jobs[shot]), 8):
            part = jobs[shot][n:n + 8]
            cmd = ["ffmpeg", "-v", "error", "-y"]
            for p, _, _ in part:
                cmd += ["-i", p]
            graph = ["-filter_complex", f"vstack=inputs={len(part)}"] if len(part) > 1 else []
            subprocess.run(cmd + graph + ["-frames:v", "1", os.path.join(out, f"{prefix}{n // 8 + 1}.png")], check=True)
            print(f"{prefix}{n // 8 + 1}:", " ".join(os.path.basename(p)[:-4] for p, _, _ in part))


if __name__ == "__main__":
    main()
