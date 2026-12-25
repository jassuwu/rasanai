"""Cut, loop, level and encode the library from manifest.json.

usage: python3 -I tools/sound/build.py WORKDIR [name...]     build (all, or the named entries)
       python3 -I tools/sound/build.py --report              rewrite samples.gen.ts, SOUNDS.md and credits

Loops: equal-power crossfade of the tail into the head, -23 LUFS, peaks under -3 dBFS, stereo Ogg Opus.
One-shots: trimmed, mono Ogg Opus, every member of a family at the same loudest-200 ms level.
Opus is used because its pre-skip is exact, so a looped buffer has no gap in any browser that runs WebGPU.
"""
import array, fcntl, json, math, os, re, subprocess, sys

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.dirname(os.path.dirname(HERE))
OUT = os.path.join(ROOT, "public/lib/audio")
BUILT = os.path.join(HERE, "built.json")
RATE = 48000
TARGET_LUFS = -23.0
CEIL = 10 ** (-3.2 / 20)


def run(cmd, data=None):
    return subprocess.run(cmd, input=data, capture_output=True, check=True)


def source(work, key):
    d = os.path.join(work, "dl")
    return next(os.path.join(d, n) for n in os.listdir(d) if n.rsplit(".", 1)[0] == key)


def decode(path, ss, t, channels, filters):
    """Float samples, with a second of pre-roll so filters have settled before the cut."""
    pre = min(1.0, ss)
    chain = ",".join(filters + [f"aresample={RATE}", f"atrim=start={pre:.4f}:duration={t:.4f}"])
    out = run(["ffmpeg", "-v", "error", "-threads", "1", "-ss", f"{ss - pre:.4f}", "-t", f"{t + pre + 0.5:.4f}", "-i", path,
               "-af", chain, "-ac", str(channels), "-f", "f32le", "-"]).stdout
    a = array.array("f")
    a.frombytes(out)
    return a


RAW = ["-f", "f32le", "-ar", str(RATE)]


def loudness(a, channels, short):
    """Integrated LUFS; for one-shots the loudest 400 ms, padded so there is one whole block."""
    pad = "apad=pad_dur=0.5," if short else ""
    log = run(["ffmpeg", "-hide_banner", "-nostats", *RAW, "-ac", str(channels), "-i", "-", "-af",
               pad + "ebur128=framelog=info", "-f", "null", "-"], a.tobytes()).stderr.decode()
    if short:
        return max(float(x) for x in re.findall(r"M:\s*(-?[\d.]+)", log))
    return float(re.findall(r"I:\s*(-?[\d.]+) LUFS", log)[-1])


def peak_of(a):
    return max(max(a), -min(a), 1e-9)


def soft_clip(a, ceil=CEIL):
    """Memoryless knee from 3 dB under the ceiling, so it cannot open a seam."""
    knee = ceil * 0.7
    span = ceil - knee
    for i, v in enumerate(a):
        if v > knee:
            a[i] = knee + span * math.tanh((v - knee) / span)
        elif v < -knee:
            a[i] = -knee - span * math.tanh((-v - knee) / span)


def scale(a, gain):
    return array.array("f", [v * gain for v in a])


def encode(a, channels, path):
    run(["ffmpeg", "-v", "error", "-y", *RAW, "-ac", str(channels), "-i", "-", "-c:a", "libopus",
         "-b:a", "144k" if channels == 2 else "96k", "-vbr", "on", "-application", "audio", "-map_metadata", "-1",
         path], a.tobytes())


def filters_of(e):
    f = []
    if e.get("declip"):
        f.append("adeclip")
    if e.get("hp"):
        f += [f"highpass=f={e['hp']}:p=2"]
    if e.get("lp"):
        f += [f"lowpass=f={e['lp']}:p=2"] * e.get("lpn", 1)
    if e.get("denoise"):
        f.append(f"afftdn=nr={e['denoise']}:nf=-50:tn=1")
    return f


def steadiest(path, lo, hi, length):
    """Start of the window between lo and hi whose level moves least (bumps cost more than hiss)."""
    out = run(["ffmpeg", "-v", "error", "-ss", str(lo), "-t", str(hi - lo), "-i", path, "-af", "highpass=f=80",
               "-ac", "1", "-ar", "4000", "-f", "s16le", "-"]).stdout
    a = array.array("h")
    a.frombytes(out)
    env = [20 * math.log10(max(1.0, math.sqrt(sum(v * v for v in a[i:i + 1000]) / 1000))) for i in range(0, len(a) - 999, 1000)]
    w = int(length * 4)
    best = (1e9, 0)
    for i in range(0, max(1, len(env) - w + 1), 2):
        s = env[i:i + w]
        med = sorted(s)[len(s) // 2]
        cost = math.sqrt(sum((x - med) ** 2 for x in s) / len(s)) + 0.2 * (max(s) - med)
        best = min(best, (cost, i))
    return lo + best[1] / 4


def build_loop(work, e):
    path = source(work, e["src"])
    dur, xf = e.get("dur", 32.0), e.get("xf", 3.0)
    ss = e.get("ss")
    if ss is None:
        ss = steadiest(path, e.get("from", 2.0), e.get("to", e.get("from", 2.0) + 200), dur + xf)
    a = decode(path, ss, dur + xf, 2, filters_of(e))
    n = min(len(a) // 2, int((dur + xf) * RATE))
    x = int(xf * RATE)
    length = n - x
    out = array.array("f", a[:length * 2])
    for i in range(x):
        w = (i + 0.5) / x * math.pi / 2
        up, down = math.sin(w), math.cos(w)
        for c in (0, 1):
            out[2 * i + c] = a[2 * i + c] * up + a[2 * (length + i) + c] * down
    lufs = loudness(out, 2, False)
    gain = 10 ** ((TARGET_LUFS - lufs) / 20)
    over = 20 * math.log10(peak_of(out) * gain / CEIL)
    if over > 8:  # very spiky material: give up loudness rather than crush it
        gain *= 10 ** (-(over - 8) / 20)
    out = scale(out, gain)
    if peak_of(out) > CEIL * 0.7:
        soft_clip(out)
    name = e["name"]
    file = name + ".loop.ogg"
    encode(out, 2, os.path.join(OUT, file))
    # join check on the decoded file: the step across the wrap against the steps either side of it
    d = decode(os.path.join(OUT, file), 0, length / RATE + 1, 2, [])
    m = len(d) // 2
    steps = sorted(abs(d[2 * i] - d[2 * i - 2]) for i in range(1, min(m, RATE * 5)))
    wrap = abs(d[0] - d[2 * (m - 1)])
    seam = wrap / max(steps[int(len(steps) * 0.999)], 1e-6)
    def level(lo, hi):
        s = d[lo * 2:hi * 2]
        return 20 * math.log10(max(1e-6, math.sqrt(sum(v * v for v in s) / len(s))))
    half = RATE // 2
    jump = level(0, half) - level(m - half, m)
    return {name: entry(e, file, m / RATE, True, loudness(out, 2, False), out, seam=round(seam, 2),
                        jump=round(jump, 1), cut=f"{ss:.1f}s +{dur + xf:.0f}s", frames=m - length)}


def entry(e, file, seconds, loop, lufs, a, **extra):
    d = {"url": "/lib/audio/" + file, "seconds": round(seconds, 3), "loop": loop, "lufs": round(lufs, 1),
         "peak": round(20 * math.log10(peak_of(a)), 1), "src": e["src"], "what": e["what"], "note": e.get("note", ""),
         "group": e["name"]}
    d.update(extra)
    return d


def trim(a, floor_db=-42.0):
    """Cut to the first and last sample within floor_db of the peak, keeping 4 ms before and 30 ms after."""
    th = peak_of(a) * 10 ** (floor_db / 20)
    first = next((i for i, v in enumerate(a) if abs(v) > th), 0)
    last = next((i for i in range(len(a) - 1, -1, -1) if abs(a[i]) > th), len(a) - 1)
    return a[max(0, first - RATE // 250):min(len(a), last + int(RATE * 0.03))]


def fade(a, fin, fout):
    n, m = min(len(a), int(fin * RATE)), min(len(a), int(fout * RATE))
    for i in range(n):
        a[i] *= i / n
    for i in range(m):
        a[len(a) - 1 - i] *= i / m


def max_rms(a, window=0.2):
    w = int(window * RATE)
    step = w // 4
    best = max(sum(v * v for v in a[i:i + w]) for i in range(0, max(1, len(a) - w + 1), step))
    return 10 * math.log10(max(best / w, 1e-12))


def build_shots(work, e):
    """picks: [key, start, end] or [start, end] against the entry's src."""
    cuts = []
    for p in e["picks"]:
        key, s, t = p if len(p) == 3 else (e["src"], *p)
        a = decode(source(work, key), s, t - s, 1, filters_of({"hp": 50, **e}))
        if e.get("trim", True):
            a = trim(a, e.get("floor", -42.0))
        fade(a, e.get("fin", 0.003), min(e.get("fout", 0.03), len(a) / RATE / 3))
        cuts.append((key, a))
    # level with peaks at -3; the family meets at its median loudness so none sticks out
    rms = [max_rms(a) for _, a in cuts]
    head = sorted(r - 20 * math.log10(peak_of(a) / CEIL) for r, (_, a) in zip(rms, cuts))
    target = head[len(head) // 2]
    out = {}
    for i, ((key, a), r) in enumerate(zip(cuts, rms)):
        gain = 10 ** ((target - r) / 20)
        over = 20 * math.log10(peak_of(a) * gain / CEIL)
        if over > 6:
            gain *= 10 ** (-(over - 6) / 20)
        a = scale(a, gain)
        if peak_of(a) > CEIL:
            soft_clip(a)
        single = len(cuts) == 1 and e.get("single")
        name = e["name"] if single else f"{e['name']}-{i + 1:02d}"
        file = name + ".ogg"
        encode(a, 1, os.path.join(OUT, file))
        extra = {} if single else {"family": e["name"]}
        out[name] = entry({**e, "src": key}, file, len(a) / RATE, False, loudness(a, 1, True), a, **extra)
    return out


def report():
    built = json.load(open(BUILT))
    lock = json.load(open(os.path.join(HERE, "sources.lock.json")))
    manifest = json.load(open(os.path.join(HERE, "manifest.json")))
    ts = ["// Generated by tools/sound/build.py. Do not edit; change tools/sound/manifest.py.",
          "export interface Sample { url: string; seconds: number; loop: boolean; family?: string; lufs: number }",
          "export const samples: Record<string, Sample> = {"]
    for name in sorted(built):
        b = built[name]
        fam = f" family: '{b['family']}'," if "family" in b else ""
        ts.append(f"  '{name}': {{ url: '{b['url']}', seconds: {b['seconds']}, loop: {str(b['loop']).lower()},{fam} lufs: {b['lufs']} }},")
    ts.append("}\n")
    open(os.path.join(ROOT, "src/core/samples.gen.ts"), "w").write("\n".join(ts))

    def lic(key):
        u = lock[key]["licence"]
        if "zero" in u or u == "CC0":
            return "CC0"
        if "publicdomain" in u or u.lower().startswith("public"):
            return "public domain"
        m = re.search(r"licenses/by/([\d.]+)", u)
        return "CC BY " + m.group(1) if m else u

    groups = {}
    for name, b in built.items():
        groups.setdefault((b["loop"], b["group"]), []).append((name, b))
    md = ["# Sounds", "",
          "Real recordings in `public/lib/audio`, listed in `src/core/samples.gen.ts`. Ogg Opus. Loops play whole-buffer",
          "with no gap: -23 LUFS unless noted, peaks under -3 dBFS, stereo. One-shots are mono and level within a family",
          "(`audio.pick(family)`); their `lufs` is the loudest 400 ms. The notes come from spectrograms",
          "and level statistics, so trust your ears over them. Credits: `docs/credits/sound.md`.",
          "Rebuild with `tools/sound/fetch.py` then `tools/sound/build.py`.", ""]
    for loop, title in ((True, "Loops"), (False, "One-shots")):
        md += [f"## {title}", "", "| name | seconds | what it is | quality note | licence |", "|---|---|---|---|---|"]
        for (l, g), items in sorted(groups.items()):
            if l != loop:
                continue
            items.sort()
            secs = [b["seconds"] for _, b in items]
            span = f"{secs[0]:.1f}" if len(secs) == 1 else f"{min(secs):.1f} to {max(secs):.1f}"
            label = f"`{g}`" + (f" ({len(items)}: `-01` to `-{len(items):02d}`)" if "family" in items[0][1] else "")
            lics = ", ".join(sorted({lic(b["src"]) for _, b in items}))
            md.append(f"| {label} | {span} | {items[0][1]['what']} | {items[0][1]['note']} | {lics} |")
        md.append("")
    open(os.path.join(ROOT, "docs/SOUNDS.md"), "w").write("\n".join(md) + "\n")

    used = {}
    for b in built.values():
        used.setdefault(b["src"], set()).add(b["group"])
    cr = ["# Sound credits", "",
          "All recordings are CC0, public domain or CC BY. Changes made: trimmed, filtered, looped with a crossfade,",
          "levelled and re-encoded. CC BY items must stay credited wherever the site ships.", "",
          "| used in | title | author | licence | source |", "|---|---|---|---|---|"]
    for key in sorted(used, key=lambda k: (lic(k) != "CC BY 4.0", lic(k)[:5] != "CC BY", k)):
        s = lock[key]
        title = s["title"]
        if s["spec"].startswith("archive:") and ("Red_Library" in s["spec"] or "SSE_Library" in s["spec"] or "designers-choice" in s["spec"]):
            title += ": " + s["file"].rsplit("/", 1)[-1].rsplit(".", 1)[0]
        url = lock[key]["licence"] if lock[key]["licence"].startswith("http") else ""
        licence = f"[{lic(key)}]({url})" if url else lic(key)
        cr.append(f"| {', '.join(sorted(used[key]))} | {title.replace('|', '/')} | {s['author'].replace('|', '/')} | {licence} | {s['page']} |")
    cr += ["", "Notes on provenance:", ""] + [f"- {n}" for n in manifest["provenance"]]
    open(os.path.join(ROOT, "docs/credits/sound.md"), "w").write("\n".join(cr) + "\n")


def record(work, group, made):
    with open(os.path.join(work, "built.lck"), "w") as guard:  # several builders may run at once
        fcntl.flock(guard, fcntl.LOCK_EX)
        built = json.load(open(BUILT)) if os.path.exists(BUILT) else {}
        for k in [k for k, v in built.items() if v["group"] == group]:
            old = os.path.join(ROOT, "public", built[k]["url"].lstrip("/"))
            if k not in made and os.path.exists(old):
                os.remove(old)
            del built[k]
        built.update(made)
        json.dump(built, open(BUILT, "w"), indent=1, sort_keys=True, ensure_ascii=False)


def main():
    if sys.argv[1] == "--report":
        return report()
    work, only = sys.argv[1], set(sys.argv[2:])
    os.makedirs(OUT, exist_ok=True)
    manifest = json.load(open(os.path.join(HERE, "manifest.json")))
    for kind, fn in (("loops", build_loop), ("shots", build_shots)):
        for e in manifest[kind]:
            if only and e["name"] not in only:
                continue
            try:
                made = fn(work, e)
            except Exception as err:
                detail = getattr(err, "stderr", b"") or b""
                print("FAIL", e["name"], repr(err)[:200], detail[-200:], flush=True)
                continue
            record(work, e["name"], made)
            for k, v in made.items():
                print(f"{k:28} {v['seconds']:7.2f}s {v['lufs']:6.1f} LUFS peak {v['peak']:5.1f}"
                      + (f" seam {v['seam']} jump {v['jump']}dB from {v['cut']}" if v["loop"] else ""), flush=True)


if __name__ == "__main__":
    main()
