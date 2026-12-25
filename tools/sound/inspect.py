"""Stats and spectrogram sheets for downloaded recordings.

usage: python3 -I tools/sound/inspect.py WORKDIR sheet-name key...   (writes WORKDIR/sheets/<name>.png)
The row order of each sheet matches the printed order. Frequency axis is linear, 0 to 12 kHz.
"""
import array, math, os, subprocess, sys


def source(work, key):
    d = os.path.join(work, "dl")
    for n in os.listdir(d):
        if n.rsplit(".", 1)[0] == key:
            return os.path.join(d, n)
    raise FileNotFoundError(key)


def pcm(path, rate=8000, ss=0.0, t=None, channels=1):
    cmd = ["ffmpeg", "-v", "error", "-ss", str(ss)] + (["-t", str(t)] if t else []) + [
        "-i", path, "-ac", str(channels), "-ar", str(rate), "-f", "s16le", "-"]
    a = array.array("h")
    a.frombytes(subprocess.run(cmd, capture_output=True, check=True).stdout)
    return a


def db(x):
    return 20 * math.log10(max(x, 0.5) / 32768)


def envelope(a, rate, frame=0.1):
    n = int(rate * frame)
    return [db(math.sqrt(sum(v * v for v in a[i:i + n]) / n)) for i in range(0, len(a) - n + 1, n)]


CAP = 240  # long field recordings: judge the first four minutes


def stats(path):
    """Peak and clipped-sample count at the source rate (ffmpeg), level percentiles from 8 kHz."""
    log = subprocess.run(["ffmpeg", "-hide_banner", "-nostats", "-t", str(CAP), "-i", path, "-af", "volumedetect", "-f", "null", "-"],
                         capture_output=True, text=True, check=True).stderr
    peak = float(log.split("max_volume:")[1].split("dB")[0])
    clipped = int(log.split("histogram_0db:")[1].split()[0]) if "histogram_0db:" in log else 0
    env = envelope(pcm(path, t=CAP), 8000)
    order = sorted(env)
    pick = lambda q: order[int(q * (len(order) - 1))] if order else -96
    return len(env) / 10, peak, clipped, pick(0.1), pick(0.5), pick(0.95)


def steadiest(path, length, n=3):
    """Start times of the windows whose level moves least."""
    env = envelope(pcm(path), 8000, 0.25)
    w = int(length / 0.25)
    scored = []
    for i in range(0, max(1, len(env) - w), 4):
        s = env[i:i + w]
        med = sorted(s)[len(s) // 2]
        spread = math.sqrt(sum((x - med) ** 2 for x in s) / len(s))
        scored.append((round(spread + 0.15 * (max(s) - med), 2), i * 0.25, round(med)))
    out = []
    for sc, t, med in sorted(scored):
        if all(abs(t - u) >= length * 0.8 for _, u, _ in out):
            out.append((sc, t, med))
        if len(out) == n:
            break
    return out


def spectrogram(path, png, ss=0.0, t=None):
    cmd = ["ffmpeg", "-v", "error", "-y", "-ss", str(ss)] + (["-t", str(t)] if t else []) + [
        "-i", path, "-lavfi",
        "aformat=channel_layouts=mono,aresample=24000,showspectrumpic=s=1400x180:legend=0:scale=log:drange=90:color=intensity,"
        "pad=1400:186:0:0:white", "-frames:v", "1", png]
    subprocess.run(cmd, check=True)


def sheet(pngs, out):
    cmd = ["ffmpeg", "-v", "error", "-y"]
    for p in pngs:
        cmd += ["-i", p]
    if len(pngs) > 1:
        cmd += ["-filter_complex", f"vstack=inputs={len(pngs)}"]
    subprocess.run(cmd + ["-frames:v", "1", out], check=True)


if __name__ == "__main__":
    work, name, keys = sys.argv[1], sys.argv[2], sys.argv[3:]
    os.makedirs(os.path.join(work, "sheets"), exist_ok=True)
    pngs = []
    for k in keys:
        try:
            p = source(work, k)
            dur, peak, clip, p10, p50, p95 = stats(p)
        except Exception as e:
            print(k, "ERR", e)
            continue
        png = os.path.join(work, "sheets", k + ".png")
        spectrogram(p, png, t=CAP)
        pngs.append(png)
        print(f"{len(pngs):2} {k:24} {dur:7.1f}s peak {peak:5.1f} clip {clip:5} rms10/50/95 {p10:4.0f} {p50:4.0f} {p95:4.0f}", flush=True)
    sheet(pngs, os.path.join(work, "sheets", name + ".png"))
