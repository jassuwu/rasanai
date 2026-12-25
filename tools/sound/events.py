"""List the separate hits in a recording, to choose one-shots from.

usage: python3 -I tools/sound/events.py WORKDIR key [threshold_db] [gap_seconds]
"""
import array, math, os, subprocess, sys

RATE = 16000


def load(path, ss=0.0, t=None):
    cmd = ["ffmpeg", "-v", "error", "-ss", str(ss)] + (["-t", str(t)] if t else []) + [
        "-i", path, "-af", "highpass=f=60", "-ac", "1", "-ar", str(RATE), "-f", "f32le", "-"]
    a = array.array("f")
    a.frombytes(subprocess.run(cmd, capture_output=True, check=True).stdout)
    return a


def events(a, thr=-30.0, gap=0.1, floor_drop=14.0):
    """Hits whose 5 ms peak passes `thr` dB under the file peak; each ends after `gap` s of quiet."""
    n = RATE // 200
    frames = [max((abs(v) for v in a[i:i + n]), default=0) for i in range(0, len(a), n)]
    top = max(frames) or 1
    level = [20 * math.log10(max(f, 1e-7) / top) for f in frames]
    out, i = [], 0
    hold = int(gap * 200)
    while i < len(level):
        if level[i] < thr:
            i += 1
            continue
        start = i
        while start > 0 and level[start - 1] > thr - floor_drop and i - start < 40:
            start -= 1
        end, quiet = i, 0
        while end < len(level) and quiet < hold:
            quiet = quiet + 1 if level[end] < thr - floor_drop * 0.5 else 0
            end += 1
        end -= quiet
        seg = a[start * n:end * n]
        rms = math.sqrt(sum(v * v for v in seg) / max(1, len(seg)))
        peak = max((abs(v) for v in seg), default=0)
        full = sum(1 for v in seg if abs(v) > 0.985)
        out.append((start / 200, end / 200, 20 * math.log10(max(peak, 1e-7)), 20 * math.log10(max(rms, 1e-7)), full))
        i = end + quiet
    return out


if __name__ == "__main__":
    work, key = sys.argv[1], sys.argv[2]
    thr = float(sys.argv[3]) if len(sys.argv) > 3 else -30
    gap = float(sys.argv[4]) if len(sys.argv) > 4 else 0.1
    path = next(os.path.join(work, "dl", n) for n in os.listdir(os.path.join(work, "dl")) if n.rsplit(".", 1)[0] == key)
    found = events(load(path), thr, gap)
    print(key, len(found), "events")
    print("  " + " | ".join(f"{i}:{s:.2f}-{e:.2f} {p:.0f}/{r:.0f}{'!' if c > 3 else ''}" for i, (s, e, p, r, c) in enumerate(found)))
