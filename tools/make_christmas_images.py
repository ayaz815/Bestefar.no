"""Christmas versions of the header logo and key (Dec 2026).

Draws a Santa hat on the blue "B" and a red ribbon bow on the key, on top of the
original pictures, same size as the originals so the header does not move.
Run from the repo root:  python3 tools/make_christmas_images.py [<generator public dir>]
Writes httpd.www/assets/frontend/images/logo/logo_jul-*.png and key_jul*.png.
With the generator's public folder (~/Per Olav Projects/frontend/public) it also writes
logo_jul.jpeg there: the same hat, scaled onto the generator's smaller logo.jpeg (582x180).
"""
import sys
import math
import os
from PIL import Image, ImageDraw

LOGO_DIR = os.path.join(os.path.dirname(__file__), "..", "httpd.www", "assets", "frontend", "images", "logo")
SS = 4  # supersampling: draw 4x, shrink -> smooth edges

RED, RED_DARK, RED_LIGHT = (205, 32, 52, 255), (150, 18, 36, 255), (232, 82, 96, 255)
FUR, FUR_SHADE = (247, 248, 250, 255), (205, 213, 222, 255)


def bezier(p0, p1, p2, p3, n=40):
    return [tuple((1 - t) ** 3 * a + 3 * (1 - t) ** 2 * t * b + 3 * (1 - t) * t ** 2 * c + t ** 3 * d
                  for a, b, c, d in zip(p0, p1, p2, p3)) for t in (i / n for i in range(n + 1))]


def path(*segs):
    """segs: ('M', p) | ('L', p) | ('C', c1, c2, p) -> polygon points."""
    pts = []
    for s in segs:
        if s[0] in ("M", "L"):
            pts.append(s[1])
        else:
            pts.extend(bezier(pts[-1], s[1], s[2], s[3])[1:])
    return pts


def rounded_rect(x0, y0, x1, y1, r, n=12):
    pts = []
    for cx, cy, a0 in ((x1 - r, y0 + r, -90), (x1 - r, y1 - r, 0), (x0 + r, y1 - r, 90), (x0 + r, y0 + r, 180)):
        pts += [(cx + r * math.cos(math.radians(a0 + 90 * i / n)), cy + r * math.sin(math.radians(a0 + 90 * i / n))) for i in range(n + 1)]
    return pts


def rotate(pts, deg, c):
    a = math.radians(deg)
    return [(c[0] + (x - c[0]) * math.cos(a) - (y - c[1]) * math.sin(a),
             c[1] + (x - c[0]) * math.sin(a) + (y - c[1]) * math.cos(a)) for x, y in pts]


def layer(size):
    img = Image.new("RGBA", (size[0] * SS, size[1] * SS), (0, 0, 0, 0))
    return img, ImageDraw.Draw(img)


def poly(d, pts, fill):
    d.polygon([(x * SS, y * SS) for x, y in pts], fill=fill)


def circle(d, cx, cy, r, fill):
    d.ellipse([(cx - r) * SS, (cy - r) * SS, (cx + r) * SS, (cy + r) * SS], fill=fill)


def compose(base_name, draw_fn, out_stem, sizes):
    base = Image.open(os.path.join(LOGO_DIR, base_name)).convert("RGBA")
    over, d = layer(base.size)
    draw_fn(d)
    over = over.resize(base.size, Image.LANCZOS)
    full = Image.alpha_composite(base, over)
    for w, h, suffix in sizes:
        img = full if (w, h) == base.size else full.resize((w, h), Image.LANCZOS)
        img.save(os.path.join(LOGO_DIR, out_stem + suffix + ".png"), optimize=True)


def santa_hat(d, place=lambda p: p, s=1.0):
    # Logo 982x333: the "B" is x 53-177, y 41-293; the "e" starts at x 207, top y 113.
    # place/s move and scale the hat onto another logo (the generator's).
    poly_ = lambda pts, fill: poly(d, [place(p) for p in pts], fill)
    circle_ = lambda x, y, r, fill: circle(d, *place((x, y)), r * s, fill)
    cone = path(("M", (44, 40)), ("C", (56, 18), (98, 4), (148, 4)), ("C", (198, 4), (236, 30), (250, 68)),
                ("L", (232, 76)), ("C", (220, 54), (204, 42), (188, 40)), ("L", (198, 50)))
    shade = path(("M", (150, 5)), ("C", (198, 4), (236, 30), (250, 68)), ("L", (232, 76)),
                 ("C", (220, 54), (204, 42), (188, 40)), ("C", (184, 24), (170, 12), (150, 5)))
    shine = path(("M", (58, 40)), ("C", (68, 22), (96, 11), (128, 9)), ("C", (100, 17), (80, 28), (72, 42)))
    poly_(cone, RED)
    poly_(shade, RED_DARK)
    poly_(shine, RED_LIGHT)
    band_c = (120, 55)
    poly_(rotate(rounded_rect(34, 36, 206, 74, 19), 3.7, band_c), FUR_SHADE)
    poly_(rotate(rounded_rect(34, 36, 206, 67, 15.5), 3.7, band_c), FUR)
    circle_(244, 79, 21, FUR_SHADE)   # pompom, above the "e" (bottom at y 100)
    circle_(241, 75, 18, FUR)


def ribbon_bow(d):
    # Key 951x408: shaft y 128-274 up to x ~620, head x 620-945. Ribbon round the neck.
    poly(d, [(586, 122), (622, 122), (622, 280), (586, 280)], RED)          # ribbon round the neck
    poly(d, [(612, 122), (622, 122), (622, 280), (612, 280)], RED_DARK)
    k = (604, 104)                                                          # knot
    loop_l = path(("M", k), ("C", (574, 44), (494, 34), (492, 88)), ("C", (490, 136), (562, 134), k))
    loop_r = path(("M", k), ("C", (634, 44), (714, 34), (716, 88)), ("C", (718, 136), (646, 134), k))
    in_l = path(("M", (592, 102)), ("C", (566, 70), (522, 66), (520, 94)), ("C", (520, 118), (560, 118), (592, 102)))
    in_r = path(("M", (616, 102)), ("C", (642, 70), (686, 66), (688, 94)), ("C", (688, 118), (648, 118), (616, 102)))
    tail_l = [(586, 112), (612, 118), (572, 216), (560, 200), (544, 210)]   # V-cut ends
    tail_r = [(596, 118), (622, 112), (664, 210), (648, 200), (636, 216)]
    poly(d, tail_l, RED)
    poly(d, tail_r, RED_DARK)
    poly(d, loop_l, RED)
    poly(d, loop_r, RED)
    poly(d, in_l, RED_DARK)
    poly(d, in_r, RED_DARK)
    poly(d, rounded_rect(584, 84, 624, 126, 12), RED)
    poly(d, rounded_rect(590, 90, 606, 104, 6), RED_LIGHT)


def generator_logo(public_dir):
    # Generator logo.jpeg 582x180 (black, no transparency): its "B" is x 32-90, y 22-143,
    # about 0.48 of the website's B (x 54-176, y 42-292) -> same hat, scaled and moved.
    s = 0.48
    place = lambda p: (32 + (p[0] - 54) * s, 22 + (p[1] - 42) * s)
    base = Image.open(os.path.join(public_dir, "logo.jpeg")).convert("RGBA")
    over, d = layer(base.size)
    santa_hat(d, place, s)
    over = over.resize(base.size, Image.LANCZOS)
    Image.alpha_composite(base, over).convert("RGB").save(
        os.path.join(public_dir, "logo_jul.jpeg"), quality=92, optimize=True)


if __name__ == "__main__":
    compose("logo_3000-982x333.png", santa_hat, "logo_jul",
            [(982, 333, "-982x333"), (768, 260, "-768x260"), (300, 101, "-300x101")])
    compose("key_3-1.png", ribbon_bow, "key_jul",
            [(951, 408, ""), (768, 329, "-768x329"), (300, 129, "-300x129")])
    if len(sys.argv) > 1:
        generator_logo(sys.argv[1])
    print("done")
