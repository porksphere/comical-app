"""Generate the light and shade drawn across a bound book's cover (Settings -> General -> Book covers).

A book is lit from above. Its spine's highlights are strongest at the head and fade towards the foot,
while its groove deepens, so no single gradient across the cover can draw it: the cues change down the
cover as well as across it. So it is a picture, stretched over each cover like the shadow's.

Measured off Apple Books' large cover, whose spine keeps every cue narrow and inside the first 6.5% of
the width: the board rolling away at the edge, a highlight, a shoulder, one groove and a lip, then
nothing until a catch of light on the fore-edge. Each stop below is where a cue sits, as a percentage
of the cover's width, and its strength at the head and at the foot, positive for white laid over the
art and negative for black. Between head and foot the strength runs straight.

The picture is wide and short. Its cues are a pixel or two across at a card's size, so its width is
what keeps them crisp; down the cover nothing changes faster than one straight ramp.

Run:  python3 scripts/generate-book-spine.py
Writes apps/mobile/assets/images/book-spine.png. Committed output; rerun only to change the design.
"""
from PIL import Image

W_PX, H_PX = 768, 128
SAMPLES = 8                       # per pixel across, so a cue narrower than a pixel keeps its weight
OUT = 'apps/mobile/assets/images/book-spine.png'

# (% of the width from the spine, strength at the head, strength at the foot)
SPINE = [
    (0.00, -0.22, -0.15),         # the board rolling away
    (0.40, -0.25, -0.18),
    (0.85, -0.17, -0.12),
    (1.00, 0.00, -0.06),
    (1.28, 0.56, 0.10),           # the highlight
    (1.43, 0.58, 0.12),
    (1.75, 0.26, -0.02),
    (1.90, 0.18, -0.03),          # its shoulder, which the foot doesn't have
    (2.50, 0.18, -0.02),
    (3.00, 0.07, -0.06),
    (3.25, 0.00, -0.13),
    (3.60, -0.07, -0.22),         # the groove
    (4.10, -0.06, -0.21),
    (4.75, 0.01, -0.12),
    (4.90, 0.07, -0.10),
    (5.45, 0.32, 0.02),           # the lip
    (5.65, 0.29, 0.03),
    (6.10, 0.09, -0.01),
    (6.50, 0.00, 0.00),
]
# The same, measured from the fore-edge: a slow rise, then a bright rim a fraction of a point wide.
FORE_EDGE = [
    (0.00, 0.32, 0.22),
    (0.15, 0.16, 0.09),
    (0.30, 0.10, 0.05),
    (1.80, 0.00, 0.00),
]


def at(stops, x):
    """A (head, foot) strength at `x` percent, straight between stops and nothing past the last."""
    if x >= stops[-1][0]:
        return 0.0, 0.0
    for (x0, h0, f0), (x1, h1, f1) in zip(stops, stops[1:]):
        if x <= x1:
            t = (x - x0) / (x1 - x0)
            return h0 + (h1 - h0) * t, f0 + (f1 - f0) * t
    return 0.0, 0.0


def column(i):
    head = foot = 0.0
    for s in range(SAMPLES):
        x = (i + (s + 0.5) / SAMPLES) / W_PX * 100
        for h, f in (at(SPINE, x), at(FORE_EDGE, 100 - x)):
            head += h / SAMPLES
            foot += f / SAMPLES
    return head, foot


out = Image.new('RGBA', (W_PX, H_PX), (0, 0, 0, 0))
px = out.load()
for i in range(W_PX):
    head, foot = column(i)
    if head == 0 and foot == 0:
        continue
    for j in range(H_PX):
        v = head + (foot - head) * (j + 0.5) / H_PX
        tone = 255 if v > 0 else 0
        px[i, j] = (tone, tone, tone, round(255 * abs(v)))
out.save(OUT, optimize=True)
