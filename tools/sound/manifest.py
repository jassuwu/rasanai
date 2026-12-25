"""Writes manifest.json: which part of which recording becomes which sample.

usage: python3 -I tools/sound/manifest.py
"""
import json, os

loops, shots = [], []


def loop(name, src, what, note, lo=None, hi=None, dur=32, xf=3, ss=None, **f):
    e = {"name": name, "src": src, "what": what, "note": note, "dur": dur, "xf": xf, **f}
    if ss is None:
        e.update({"from": lo, "to": hi})
    else:
        e["ss"] = ss
    loops.append(e)


def shot(name, src, what, note, picks, **f):
    shots.append({"name": name, "src": src, "what": what, "note": note, "picks": picks, **f})


def spans(times, lead=0.015, tail=0.1):
    return [[max(0, round(a - lead, 3)), round(b + tail, 3)] for a, b in times]


# ---------------------------------------------------------------- loops
loop("rain-tin-roof", "tinroof-halls", "rain on the tin roof of an old shed", "clean, very steady", 20, 220, dur=40, hp=60)
loop("rain-tin-roof-heavy", "tinroof-lubu", "harder rain ringing on a tin roof (binaural)", "clear metal resonance", 45, 170, dur=36, hp=70)
loop("rain-roof-drips", "tinroof-poznan", "lighter rain under a tin roof, separate drops", "good texture, some louder drips", 10, 230, dur=36, hp=80)
loop("rain-pavement", "rainst-taipei", "steady rain on paving, Taipei", "soft, even, a few small blips", 5, 180, dur=35, hp=80)
loop("thunder-distant", "thunder-poznan", "far thunder rolling over a city, from a balcony", "low and distant; mostly under 1.5 kHz", 8, 230, dur=60, xf=5, hp=30)
loop("night-crickets", "crickets-buis", "crickets at night near a village in Provence", "very clean; recorded quietly, so gained a lot", 10, 360, dur=30, hp=900)
loop("night-crickets-dense", "tdc-crickets-eve", "close, busy evening crickets", "phone recording, strong steady tone", 3, 86, dur=30, hp=500)
loop("morning-birds-street", "dawn-colombo", "morning birds from a balcony in Colombo, street far off", "real street morning; no temple bell; may hold a voice or horn", 250, 425, dur=40, hp=120)
loop("night-suburb", "quietnight-corvallis", "quiet suburban night with insects, Oregon", "calm, constant insect tone", 15, 290, dur=40, hp=60)
loop("wind-winter-trees", "windtree-slovenia", "wind through a pine forest, gusting", "good movement; evergreens, not bare branches", 5, 230, dur=40, hp=50)
loop("wind-trees-soft", "windtree-ulflingen", "gentler wind in conifers", "softer alternative", 6, 84, dur=30, hp=60)
loop("wind-grass", "windgrass-schillig", "wind through grass on the North Sea coast", "even, few gusts", 3, 117, dur=35, hp=80)
loop("car-motorway", "car-campello", "inside a car on a Spanish highway", "low engine and road rumble, little high end", 5, 122, dur=35, hp=30)
loop("tyres-wet-road", "wetroad-livourne", "cars passing on a wet Brussels street", "heard from the kerb, not from inside the car", 4, 170, dur=40, hp=60)
loop("rain-traffic-window", "balcony-annarbor", "light rain and passing traffic from a window", "clear swells as cars pass", 10, 230, dur=45, hp=60)
loop("train-night-interior", "nighttrain-couchette", "in a couchette on the Hamburg to Munich night train", "rhythm and rumble, loud rail joints", 8, 188, dur=40, hp=35)
loop("metro-taipei", "metro-taipei", "inside a Taipei metro car", "motor whine; may hold announcements", 30, 260, dur=36, hp=35)
loop("kitchen-roomtone", "kitchen-wilfredo", "home kitchen with small far-off activity", "broad room noise, a few faint clicks", 95, 232, dur=32, hp=50)
loop("room-tone-fan", "tdc-fan-room", "plain room tone with a faint fan", "very neutral", 3, 74, dur=30, hp=30)
loop("classroom-murmur", "classroom-rc", "indistinct classroom chatter", "mono source, low-passed to push it far away", 1, 63, dur=28, hp=120, lp=3200)
loop("schoolyard-far", "school-yard", "children in a schoolyard at break", "outdoors, voices stay indistinct", 2, 84, dur=30, hp=120, lp=5000)
loop("shop-roomtone", "shop-aldeburgh", "inside a small shop in Aldeburgh", "low voices and handling; not an empty room", 3, 125, dur=30, hp=70)
loop("street-balcony", "balcony-sbc", "city traffic from a 22nd floor balcony", "distant, smooth", 10, 230, dur=45, hp=40)
loop("party-house", "usc-party-living", "party crowd in a large living room, no clear words", "vintage film library tape, band-limited", 2, 60, dur=35, hp=100)
loop("talk-through-wall", "usc-cafe-walla", "people talking in the next room", "made from a cafe murmur, low-passed; not recorded through a wall", 0.5, 24, dur=20, lp=600, lpn=2, hp=90)
loop("lift-hum", "lift-poznan", "inside-building lift machinery hum", "quiet stretch of a lift ride; under 30 s of material", ss=8.0, dur=24, hp=30)
loop("table-fan", "tdc-fan-large", "large fan running steadily", "very smooth; bigger than a table fan", 6, 115, dur=30, hp=30)
loop("table-fan-speed-1", "tdc-fan-hand", "small fan, lowest speed", "hand-held fan, short loop", ss=1.5, dur=9.5, xf=1.5, hp=60)
loop("table-fan-speed-2", "tdc-fan-hand", "small fan, middle speed", "hand-held fan, short loop", ss=15.0, dur=12, xf=1.5, hp=60)
loop("table-fan-speed-3", "tdc-fan-hand", "small fan, high speed", "hand-held fan, short loop", ss=31.0, dur=10, xf=1.5, hp=60)
loop("fridge-hum", "fridge-boulder", "domestic fridge humming", "clean, steady", 8, 95, dur=30, hp=30)
loop("fire-fireplace", "fire-klodzko", "fireplace hissing and crackling", "close, continuous", 5, 80, dur=40, hp=50)
loop("fire-campfire", "tdc-campfire", "wood fire, sharp crackles", "good crackle, phone recording", 2, 58, dur=35, hp=80)
loop("water-boiling", "boil-boulder", "water at a rolling boil", "plain water, not milk; hiss heavy", ss=200.0, dur=40, xf=4, hp=60)
loop("pot-bubbling", "tdc-cauldron", "slow thick bubbling in a big pot", "closest thing to milk or dal", 0.3, 27, dur=22, xf=3, hp=60)
loop("oil-sizzle", "tdc-bacon", "something frying steadily in a pan", "bacon; dense fine crackle", 2, 41, dur=30, hp=120)
loop("cat-purr", "purr-blanca", "cat purring", "real pulsing purr with its breathing; faint birds behind", 4, 80, dur=30, hp=25, lp=2500)
loop("breathing-sleep", "breathing-ezwa", "slow heavy breathing, one person", "cut between breaths; recorded awake, sounds close", ss=3.55, dur=39.6, xf=0.4, hp=60, denoise=8)
loop("static-buzz", "tdc-radio-buzz", "AM radio buzz and hiss", "steady electrical buzz, no crackle", 1, 29, dur=20, xf=2, hp=40)
loop("gas-flame", "tdc-gasburn", "gas burner flame", "short loop", ss=0.3, dur=4, xf=0.8, hp=40)
loop("tap-running", "tdc-sink", "kitchen tap running into a sink", "quiet source, short loop", ss=1.2, dur=5, xf=0.8, hp=120)

# ---------------------------------------------------------------- one-shots
shot("train-pass-horn", "tdc-train-horn", "diesel train sounds its horn and goes by a level crossing", "horn at the start; little doppler", [[0, 30]], trim=False, single=True, hp=35, fout=3)
shot("train-horn-rain", "tdc-train-rain", "distant train horn in the rain", "loud rain bed, source slightly clipped and repaired", [[0, 11.4]], trim=False, single=True, declip=True, fout=1)
shot("match-strike", "usc-match", "match struck, flaring", "strong and varied; faint tape hiss",
     spans([(0.62, 1.30), (2.02, 3.6), (5.53, 6.56), (7.34, 8.01), (8.72, 9.75), (10.60, 11.27), (12.22, 13.50)], tail=0.25), fout=0.15)
shot("stove-click", "tdc-gasignite", "gas hob igniter click", "sharp and clean", [[0.0, 0.16], [0.27, 0.45], [0.50, 0.70], [0.76, 0.95]])
shot("stove-ignite", "tdc-gasignite", "igniter clicks then the burner catches", "complete gesture", [[0.0, 3.2]], trim=False, single=True, fout=0.4)
shot("pour-water", "tdc-pour-water", "water poured thinly into a cup or mug", "three real pours",
     [["tdc-pour-water", 0.0, 6.1], ["tdc-pour-cup", 0.0, 7.8], ["tdc-pour-mug", 0.0, 7.9]], declip=True, fout=0.3)
shot("pour-kettle", "tdc-pour-kettle", "tap water filling a kettle", "steady stream", [[0.2, 13.0]], single=True, fout=0.5)
shot("pour-bottle", "usc-pour-bottle", "liquid glugging into bottles", "thicker sounding pour; vintage tape",
     [[7.0, 12.2], [14.6, 17.9], [21.2, 25.8], [30.0, 33.9]], fout=0.25)
shot("glass-set", "tdc-glass-pint", "pint glass set down on a bar", "source clipped on the hit, repaired with declip",
     spans([(1.45, 1.69), (4.18, 4.43), (6.62, 6.94), (9.13, 9.38), (11.46, 11.70), (16.49, 16.73), (23.70, 23.95), (28.72, 28.96)], tail=0.15), declip=True, fout=0.08)
shot("spoon-steel", "tdc-spoon-drop", "small metal spoon landing and ringing", "a drop, not a stir",
     spans([(0.01, 0.64), (2.31, 2.94), (6.69, 7.14), (8.43, 9.02), (10.41, 11.03), (12.57, 13.34), (15.64, 16.16), (17.63, 18.02)]))
shot("snow-step", "tdc-snow", "footstep crunching in snow", "crunchy and close; some background noise",
     spans([(0.64, 1.00), (1.36, 1.51), (2.06, 2.35), (3.92, 4.29), (4.58, 4.72), (5.30, 5.59), (5.96, 6.12), (6.56, 6.88),
            (7.17, 7.38), (7.82, 8.18), (9.59, 9.88), (10.93, 11.27), (12.14, 12.52), (12.71, 13.19), (13.39, 13.82), (14.12, 14.51), (14.77, 15.14)], tail=0.06), fout=0.06)
shot("stair-step", "usc-stairs-careful", "careful footstep on a wooden stair", "clean singles; vintage tape hiss",
     spans([(0.49, 0.85), (1.49, 1.64), (2.48, 2.60), (3.57, 3.67), (4.63, 4.75), (5.71, 5.80), (6.76, 6.87), (7.79, 7.90), (8.85, 8.94), (9.87, 9.94), (10.88, 10.99)], tail=0.25), fout=0.1)
shot("wet-step", "tdc-puddle", "footstep splashing on wet ground", "puddle steps; wetter than damp pavement",
     spans([(0.07, 0.20), (3.47, 3.67), (5.00, 5.13), (7.79, 8.01), (8.34, 8.39), (8.92, 9.09), (9.54, 9.73), (11.96, 12.14), (12.54, 12.79), (14.92, 14.98), (15.46, 15.72), (16.70, 16.86), (20.84, 20.95), (23.75, 24.20)], tail=0.2), fout=0.08)
shot("door-bathroom-open", "tdc-bathdoor", "bathroom door opening", "latch and hinge; takes 01 to 03 squeak",
     spans([(13.80, 14.27), (18.39, 18.82), (23.52, 23.93), (35.74, 36.62), (69.02, 69.39)], lead=0.05, tail=0.25))
shot("door-bathroom-close", "tdc-bathdoor", "bathroom door shutting", "hot source, repaired where clipped",
     spans([(14.82, 15.24), (19.46, 19.83), (58.22, 58.59), (67.88, 68.25), (76.33, 76.68)], lead=0.05, tail=0.3), declip=True)
shot("car-door-open", "tdc-cardoor-open", "car door opening", "short and dry", [[0, 0.4]], single=True, fin=0.001)
shot("car-door-close", "tdc-cardoor-close", "car door shutting", "short thunk, repaired clip", [[0, 0.45]], single=True, declip=True, fin=0.001)
shot("lift-door", "usc-liftdoor", "lift door opening and closing", "one vintage, one modern with motor",
     [["usc-liftdoor", 0.0, 4.8], ["tdc-elevator", 2.9, 5.0], ["tdc-elevator", 9.1, 10.8], ["liftdoor-stephan", 0.2, 6.4]], fout=0.2)
shot("lift-ding", "tdc-ding", "single bright ding", "hand bell and timer bell, not a recorded lift",
     [["tdc-ding", 0.0, 0.9], ["tdc-timer-ding", 0.0, 0.55]], fout=0.15)
shot("button-press", "tdc-button-kbd", "plastic button pressed", "small dry clicks",
     spans([(8.46, 8.55), (9.01, 9.13), (12.16, 12.30), (15.10, 15.14), (16.16, 16.20), (17.14, 17.29)], lead=0.008, tail=0.05), fout=0.01)
shot("switch-click", "tdc-switch-proj", "toggle switch on a film projector", "firm mechanical click",
     spans([(0.05, 0.18), (3.60, 3.71), (6.53, 6.66), (11.83, 11.89), (16.42, 16.48), (20.26, 20.33), (28.16, 28.25), (42.22, 42.34)], lead=0.008, tail=0.08))
shot("power-down", "tdc-vac-off", "a motor or machine switching off and spinning down", "vacuum, large fan, computer",
     [["tdc-vac-off", 57.0, 62.0], ["tdc-fan-large", 116.0, 121.9], ["tdc-pc-off", 38.0, 48.0]], trim=False, declip=True, fin=0.4, fout=0.4)
shot("fridge-stop", "tdc-fridge-mini", "small fridge running, then switching off", "quiet source", [[50.0, 55.5]], trim=False, single=True, fin=0.4, fout=0.1)
shot("crowd-ohh", "usc-crowd-ohh", "crowd reacting with an ohh", "vintage; some cheering mixed in",
     [["usc-crowd-ohh", 13.5, 17.5], ["usc-crowd-ohh", 45.2, 49.0], ["usc-crowd-ohh", 51.4, 55.5], ["usc-crowd-ohh", 61.0, 65.0]], trim=False, lp=4500, fin=0.1, fout=0.8)
shot("dog-far", "dogfar-klodzko", "dog barking some way off", "real distance, outdoor air",
     [["dogfar-klodzko", 26.55, 29.9], ["dogfar-klodzko", 43.8, 45.5], ["dogfar-klodzko", 46.8, 48.5], ["dogfar-klodzko", 68.25, 70.0],
      ["dogfar-stary", 3.6, 5.1], ["dogfar-stary", 14.45, 16.0], ["dogfar-stary", 27.65, 28.9]], lp=6000, hp=120, fin=0.02, fout=0.3)
shot("pen-felt", "tdc-marker", "felt marker writing on paper", "soft squeak and drag",
     [[5.0, 7.0], [12.0, 14.0], [30.0, 32.5], [45.0, 47.0]], hp=250, trim=False, fin=0.05, fout=0.15)
shot("pen-scratch", "tdc-pencil-pen", "pen nib scratching across paper", "quill nib; stands in for ballpoint",
     [[2.0, 4.0], [10.0, 12.0], [20.0, 22.5], [30.0, 32.0]], hp=250, trim=False, fin=0.05, fout=0.15)
shot("pen-cap", "tdc-cap-open", "marker cap off and on", "tiny clicks",
     [["tdc-cap-open", 0.0, 0.2], ["tdc-cap-close", 0.0, 0.2], ["tdc-highlighter", 0.15, 0.4], ["tdc-highlighter", 8.58, 8.8]], fin=0.002, fout=0.02)
shot("paper-tear", "tdc-paper1", "paper torn", "five different rips",
     [["tdc-paper1", 0.0, 0.7], ["tdc-paper2", 0.0, 0.7], ["tdc-paper-long", 0.0, 1.0], ["usc-paper-rips", 7.5, 7.95], ["usc-paper-rips", 9.85, 10.42]])
shot("tape-peel", "tdc-sticker", "sticker or tape peeled away", "close; dry crackle",
     [["tdc-sticker", 0.04, 0.4], ["tdc-sticker", 1.18, 1.62], ["tdc-sticker", 2.68, 3.4], ["tdc-tape-rip", 0.0, 0.6]])
shot("scrape-concrete", "tdc-scrape", "something hard scraped on concrete or dirt", "board scrape and shovel; not wet cement",
     [["tdc-scrape", 0.2, 1.9], ["tdc-scrape", 2.0, 3.6], ["tdc-scrape", 3.6, 5.1]], fin=0.02, fout=0.1)
shot("fabric-rub", "usc-fabric-a", "heavy cloth rubbing and shifting", "coat weight; not specifically velvet",
     [["usc-fabric-a", 0.05, 2.5], ["usc-fabric-a", 5.75, 8.0], ["usc-fabric-a", 8.0, 10.5], ["usc-fabric-a", 14.0, 16.5], ["usc-fabric-a", 20.0, 22.5], ["usc-fabric-b", 9.0, 11.5]], fin=0.02, fout=0.2)
shot("rice-hand", "tdc-rice", "hand digging and scooping dry rice", "excellent, close and detailed",
     spans([(0.33, 2.71), (3.38, 5.04), (6.04, 8.47), (9.34, 10.61), (16.75, 17.66), (18.13, 20.53), (25.66, 27.45), (28.27, 29.62)], lead=0.03, tail=0.08), fout=0.08)
shot("grain-pour", "tdc-cereal", "dry grains poured into a bowl", "cereal",
     [["tdc-cereal", 0.0, 7.3]], single=True, fout=0.3)
shot("water-drip", "tdc-drip-bath", "single drip into water", "bathtub, clear plinks",
     spans([(1.63, 1.70), (3.24, 3.38), (4.85, 5.06), (6.46, 6.62), (8.09, 8.28), (9.60, 9.79), (11.21, 11.35), (16.06, 16.18), (22.55, 22.73), (25.79, 25.98)], lead=0.01, tail=0.35), hp=150, fout=0.12)
shot("toilet-flush-wall", "tdc-flush-far", "toilet flushing in another room", "distant take, low-passed", [[0.0, 24.0]], lp=900, trim=False, single=True, fin=0.3, fout=3)
shot("knock-door", "tdc-knock-bath", "knuckles knocking on a door", "knock groups, two different doors",
     [["tdc-knock-bath", 0.0, 1.05], ["tdc-knock-bath", 2.45, 3.3], ["tdc-knock-bath", 5.85, 6.95], ["tdc-knock-bath", 10.35, 11.35], ["tdc-knock-bath", 12.4, 13.6],
      ["usc-knock-a", 1.28, 2.45], ["usc-knock-a", 2.65, 3.1], ["usc-knock-a", 4.75, 6.2]], fout=0.12)
shot("sniff", "tdc-sniffs", "sniff", "quiet source, noise-reduced",
     [[0.08, 0.66], [1.38, 1.99], [3.28, 3.8], [6.65, 7.15], [8.55, 9.2]], denoise=10, hp=120, floor=-34, fout=0.05)
shot("inhale", "tdc-inhale", "a deep breath in, then out", "one person", [[0.0, 1.65], [1.65, 3.0]], denoise=8, floor=-36, fin=0.03, fout=0.15)
shot("tissue", "tdc-tissue", "tissue pulled from a box", "one take; vary pitch", [[0.0, 0.8]], single=True, floor=-36)
shot("sneeze", "sneeze-jc", "sneeze, several people", "home recordings, quality varies; some repaired clipping",
     [["sneeze-jc", 0.25, 1.05], ["sneeze-jc", 2.18, 2.9], ["sneeze-ezwa", 0.85, 1.5], ["sneeze-neo", 0.0, 0.35], ["sneeze-twice", 2.0, 2.9]], declip=True, fout=0.06)
shot("coin", "tdc-nickel", "coin dropped and spinning, or coins clinked", "clean modern drops plus vintage clinks",
     [["tdc-nickel", 0.0, 1.7], ["tdc-penny", 0.15, 1.35], ["tdc-penny7", 0.0, 2.0], ["usc-coins", 0.3, 1.95], ["usc-coins", 2.8, 3.85]], declip=True, fout=0.15)
shot("garage-shutter", "usc-garage", "electric garage door motor moving and stopping", "stand-in for a shutter; no slat rattle",
     [["usc-garage", 0.0, 12.0], ["tdc-garage-openx", 0.0, 13.4]], trim=False, fin=0.05, fout=0.4)
shot("frying-drop", "fry-ezwa", "food lowered into hot oil, a rush of sizzle", "good attack; chips, not leaves",
     [[2.35, 7.85], [8.25, 9.6], [11.4, 12.9], [20.6, 26.0]], fin=0.02, fout=0.6)
shot("oil-pop", "popcorn-micro", "single small pop, for seeds in hot oil", "popcorn in a microwave bag, high-passed; not oil",
     [[1.51, 1.62], [4.02, 4.14], [4.89, 5.04], [6.29, 6.44], [13.88, 13.99], [20.58, 20.70], [31.53, 31.76], [37.66, 37.89], [39.75, 39.97], [42.66, 42.88], [44.53, 44.62], [46.29, 46.45], [62.25, 62.35], [66.48, 66.57]],
     hp=900, fin=0.001, fout=0.02, floor=-30)
shot("snore", "snore-sardin", "one snore", "clean, one sleeper",
     spans([(0.48, 1.64), (4.53, 5.54), (8.68, 9.98), (12.74, 13.96), (17.01, 17.96), (24.98, 26.07), (32.74, 33.63), (40.54, 41.62)], lead=0.08, tail=0.3), fin=0.03, fout=0.2)

gaps = [
    "TV or CRT whine: nothing usable (easy to synthesise: a faint 15.6 kHz line plus hum).",
    "Mustard seeds popping in hot oil: no real recording; oil-pop is high-passed popcorn.",
    "Chilli or curry leaves hitting hot oil: frying-drop (chips) stands in.",
    "Matchbox tray sliding: not found.",
    "Thick liquid pouring (batter, oil): pour-bottle glugs stand in.",
    "Trowel on wet cement: only scrape-concrete (dry).",
    "Rolling shutter door with slats: only an electric garage motor.",
    "Temple bell or distant temple with the morning birds: morning-birds-street has birds and street only.",
    "Lift ding and lift motor: ding is a hand bell and a timer; the hum is short of a true motor-room recording.",
    "Real table fan at three speeds: a hand-held fan and a large fan stand in.",
    "Ballpoint pen: felt marker and quill nib only.",
    "Rain on a canvas roof or umbrella-like tarp: tin only.",
    "Boiling milk (rising and foaming): water and a slow bubbling pot only.",
    "Velvet or corduroy rubbing: generic heavy cloth only.",
    "Train passing with a clear doppler sweep: horn and pass are there, the sweep is weak.",
]
provenance = [
    "radio aporee recordings are published on archive.org under Public Domain Mark 1.0 or CC BY, as set by each uploader.",
    "Designer's Choice (Nicholas A. Judy) is offered as CC0 on archive.org.",
    "Red Library and SSE Library items are the USC Cinema / Sunset Editorial effects, marked CC0 on archive.org.",
    "Not used on purpose: BigSoundBank, OpenGameArt and Kenney block automated or AI fetching in robots.txt.",
]
here = os.path.dirname(os.path.abspath(__file__))
json.dump({"loops": loops, "shots": shots, "gaps": gaps, "provenance": provenance},
          open(os.path.join(here, "manifest.json"), "w"), indent=1, ensure_ascii=False)
print(len(loops), "loops,", len(shots), "one-shot sets,", sum(len(s["picks"]) for s in shots), "one-shots")
