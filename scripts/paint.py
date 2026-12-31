"""Paints the pictures of the hand-painted look, one brush stroke at a time.

python scripts/paint.py web/painted
"""

import sys
from pathlib import Path

import numpy as np
from PIL import Image, ImageDraw
from scipy import ndimage

rng = np.random.default_rng(12)
INK = (29, 32, 66)


def rgb(text):
    return tuple(int(text[i : i + 2], 16) for i in (1, 3, 5))


def noise(h, w, size, amount=1.0):
    """Soft bumps, about `size` pixels across, from -amount to amount."""
    small = rng.standard_normal((h // size + 4, w // size + 4))
    big = ndimage.zoom(small, (h / (small.shape[0] - 3), w / (small.shape[1] - 3)), order=3)
    big = big[:h, :w]
    return big / np.abs(big).max() * amount


def brushes(length, width, count=6, angles=16):
    """Strokes with visible bristles, in every direction."""
    made = []
    for _ in range(count):
        bristles = ndimage.gaussian_filter1d(rng.uniform(0.15, 1.25, width + 4), 0.7)[2:-2]
        along = np.linspace(0, 1, length)
        ends = np.clip(np.minimum(along, 1 - along) * 7, 0, 1)
        mask = np.clip(bristles[:, None] * ends[None], 0, 1)
        mask *= np.clip(1.1 + ndimage.gaussian_filter(rng.standard_normal(mask.shape), (0.6, 5)) * 2, 0, 1)
        edge = np.sin(np.linspace(0, np.pi, width)) ** 0.4
        mask = np.pad(mask * edge[:, None], 2)
        made.append([ndimage.rotate(mask, a * 180 / angles, order=1) for a in range(angles)])
    return made


def paint(picture, angle, layers, jitter=9, start=None):
    """Covers `picture` with strokes that follow `angle` (radians, an array or one number)."""
    h, w = picture.shape[:2]
    out = (picture if start is None else start).astype(float).copy()
    field = np.broadcast_to(angle, (h, w))
    for length, width, step, strength in layers:
        kit = brushes(length, width)
        blurred = ndimage.gaussian_filter(picture.astype(float), (width / 5, width / 5, 0))
        spots = [(y, x) for y in range(0, h, step) for x in range(0, w, step)]
        rng.shuffle(spots)
        for y, x in spots:
            y = int(np.clip(y + rng.integers(-step, step + 1), 0, h - 1))
            x = int(np.clip(x + rng.integers(-step, step + 1), 0, w - 1))
            turn = field[y, x] + rng.normal(0, 0.14)
            brush = kit[rng.integers(len(kit))][int(round(-turn / np.pi * 16)) % 16]
            colour = blurred[y, x] + rng.normal(0, jitter) + rng.normal(0, jitter / 3, 3)
            bh, bw = brush.shape
            top, left = y - bh // 2, x - bw // 2
            y0, x0, y1, x1 = max(top, 0), max(left, 0), min(top + bh, h), min(left + bw, w)
            a = brush[y0 - top : y1 - top, x0 - left : x1 - left, None] * strength
            out[y0:y1, x0:x1] += (colour - out[y0:y1, x0:x1]) * a
    return np.clip(out, 0, 255)


def wobble(image, amount, size):
    """Bends an image a little, so that no edge is straight."""
    a = np.asarray(image).astype(float)
    h, w = a.shape[:2]
    ys, xs = np.mgrid[0:h, 0:w].astype(float)
    ys += noise(h, w, size, amount)
    xs += noise(h, w, size, amount)
    if a.ndim == 2:
        return ndimage.map_coordinates(a, [ys, xs], order=1, mode="nearest")
    return np.stack([ndimage.map_coordinates(a[..., i], [ys, xs], order=1, mode="nearest") for i in range(a.shape[2])], -1)


class Crayon:
    """Black wax lines on their own layer."""

    def __init__(self, w, h):
        self.size = (w, h)
        self.image = Image.new("L", (w * 2, h * 2), 0)
        self.draw = ImageDraw.Draw(self.image)

    def line(self, points, width=5, closed=False):
        points = np.array(points, float)
        if closed:
            points = np.vstack([points, points[:1]])
        for (x0, y0), (x1, y1) in zip(points[:-1], points[1:]):
            n = max(2, int(np.hypot(x1 - x0, y1 - y0)) + 2)
            for t in np.linspace(0, 1, n):
                x, y = x0 + (x1 - x0) * t, y0 + (y1 - y0) * t
                r = width * (0.8 + 0.3 * np.sin((x + y) / 23) + rng.uniform(-0.12, 0.12))
                self.draw.ellipse([2 * x - r, 2 * y - r, 2 * x + r, 2 * y + r], fill=255)

    def layer(self, grain=0.42):
        w, h = self.size
        a = np.asarray(self.image.resize(self.size, Image.LANCZOS)).astype(float) / 255
        a = wobble(a, 2.2, 38)
        tooth = ndimage.gaussian_filter(rng.standard_normal((h, w)), 0.75)
        tooth /= tooth.std()
        return np.clip(a * 1.25 - np.clip(tooth * grain, 0, 0.75), 0, 1)


def oval(cx, cy, rx, ry, a0=0, a1=360, n=60):
    t = np.radians(np.linspace(a0, a1, n))
    return np.stack([cx + rx * np.cos(t), cy + ry * np.sin(t)], -1)


class Scene:
    """Flat shapes first; painting them and drawing the lines comes after."""

    def __init__(self, w, h):
        self.w, self.h = w, h
        self.image = Image.new("RGB", (w, h), "#d9cfae")
        self.mask = Image.new("L", (w, h), 0)
        self.lines = Crayon(w, h)

    def fill(self, points, colour, line=0):
        points = [tuple(p) for p in np.asarray(points, float)]
        ImageDraw.Draw(self.image).polygon(points, fill=colour)
        ImageDraw.Draw(self.mask).polygon(points, fill=255)
        if line:
            self.lines.line(points, line, closed=True)

    def painted(self, layers, angle, jitter=10, bend=3.0):
        both = np.dstack([np.asarray(self.image), np.asarray(self.mask)])
        both = wobble(both, bend, 46)
        # Colour runs past the edge of a shape, so that strokes do not pick up the background.
        inside = both[..., 3] > 128
        near = ndimage.distance_transform_edt(~inside, return_distances=False, return_indices=True)
        colour = both[..., :3][near[0], near[1]]
        colour = paint(colour, angle, layers, jitter)
        ragged = ndimage.gaussian_filter(both[..., 3], 1.2) / 255 + noise(self.h, self.w, 7, 0.32)
        return colour, np.clip((ragged - 0.42) * 5, 0, 1)


def join(colour, alpha, lines, ink=INK):
    """Paint with the crayon on top."""
    a = alpha + lines * (1 - alpha)
    c = colour * (1 - lines[..., None]) + np.array(ink) * lines[..., None]
    c = np.where(alpha[..., None] < 0.02, np.array(ink), c)
    return Image.fromarray(np.dstack([c, a * 255]).clip(0, 255).astype(np.uint8), "RGBA")


def wall(w, h, top, middle, low, streak):
    """A wall in long upright strokes."""
    ys = np.linspace(0, 1, h)[:, None] + noise(h, w, 260, 0.22)
    stops = np.array([rgb(top), rgb(middle), rgb(low)], float)
    picture = np.stack([np.interp(ys, [0, 0.5, 1], stops[:, i]) for i in range(3)], -1)
    patches = np.clip(noise(h, w, 130, 1.0) - 0.15, 0, 1)[..., None] * 0.55
    picture = picture * (1 - patches) + np.array(rgb(streak)) * patches
    return paint(picture, np.pi / 2, [(170, 30, 34, 0.75), (120, 16, 26, 0.6)], 5)


def tile(size, colour, jitter):
    """Paper that repeats without a seam."""
    big = np.tile(np.array(rgb(colour), float), (size * 2, size * 2, 1))
    big = paint(big, 0.12, [(110, 20, 20, 0.6)], jitter)
    a = big[: size, : size].copy()
    ramp = np.clip(np.linspace(0, 1, size) * 5, 0, 1)
    a = a * ramp[:, None, None] + big[size:, :size] * (1 - ramp)[:, None, None]
    return a * ramp[None, :, None] + np.roll(a, size // 2, 1) * (1 - ramp)[None, :, None]


def window(w, h):
    s = Scene(w, h)
    s.fill([(0, 0), (w - 60, 0), (w - 60, h), (0, h)], "#cfdcc8")
    d = ImageDraw.Draw(s.image)
    for _ in range(260):
        x, y = rng.uniform(-30, w - 50), rng.uniform(0, h)
        if y < h * 0.3 + rng.uniform(0, h * 0.14):
            continue
        r = rng.uniform(14, 46)
        green = ["#7d8f43", "#94a35a", "#5f7339", "#b1b878", "#6f8a55"][rng.integers(5)]
        d.ellipse([x - r, y - r * 0.8, x + r, y + r * 0.8], fill=green)
    leaves = np.full((h, w), 0.9) + noise(h, w, 90, 1.4)
    colour, alpha = s.painted([(60, 22, 18, 0.75), (34, 11, 12, 0.6)], leaves, 13)
    lines = s.lines
    edge = w - 58
    for x, thick in ((edge, 11), (edge + 26, 6), (edge * 0.46, 8)):
        lines.line([(x, -5), (x + 6, h * 0.5), (x - 3, h + 5)], thick)
    for i in range(7):
        y = h * (0.05 + i * 0.158)
        lines.line([(-5, y - 26), (edge, y + 8)], 7)
    return join(colour, alpha, lines.layer(0.3), (24, 24, 34))


def plant():
    """A pot with big leaves, for the pages without a table."""
    w, h = 460, 620
    s = Scene(w, h)
    greens = ["#6f8a45", "#8ea152", "#567539", "#a3b264", "#7d9a4a"]
    stems = [(-1.05, 250), (0.95, 262), (-0.55, 345), (0.5, 360), (-0.05, 420), (-1.35, 170), (1.3, 176)]
    for i, (lean, reach) in enumerate(stems):
        t = np.linspace(0, 1, 24)
        x = 230 + np.sin(lean) * reach * 0.74 * t**1.35
        y = 440 - np.cos(lean * 0.75) * reach * t
        s.lines.line(np.stack([x, y], -1)[:15], 4)
        # The leaf sits on the last part of its stem.
        dx, dy = x[-1] - x[13], y[-1] - y[13]
        long = np.hypot(dx, dy)
        ux, uy = dx / long, dy / long
        along = np.linspace(0, 1, 26)
        wide = np.sin(np.pi * along**0.8) * long * 0.36
        cx, cy = x[13] + dx * along, y[13] + dy * along
        left = np.stack([cx - uy * wide, cy + ux * wide], -1)
        right = np.stack([cx + uy * wide, cy - ux * wide], -1)[::-1]
        s.fill(np.vstack([left, right]), greens[i % 5], 4)
        s.lines.line(np.stack([cx, cy], -1)[1:22], 2.4)
    s.fill([(140, 428), (320, 428), (296, 600), (164, 600)], "#c8703a", 5)
    s.fill([(128, 410), (332, 410), (326, 452), (134, 452)], "#d98350", 5)
    s.fill([(152, 505), (309, 505), (305, 535), (156, 535)], "#eed79a")
    colour, alpha = s.painted([(40, 15, 11, 0.75), (22, 8, 7, 0.65)], noise(h, w, 100, 1.2) + 0.8, 12)
    return join(colour, alpha, s.lines.layer())


def table_scene():
    """A lamp and a table. The food is a layer of its own, and waits as thin outlines."""
    w, h, floor = 900, 900, 762
    base = Scene(w, h)
    base.fill([(446, -5), (454, -5), (454, 60), (446, 60)], "#2c2c40")
    base.fill([*oval(450, 172, 138, 122, 180, 360), *oval(450, 172, 138, 20, 0, 180)], "#c8703a", 5)
    base.fill(oval(450, 176, 112, 13), "#f7d982", 3)
    base.fill([(28, 752), (872, 748), (884, 786), (18, 792)], "#c98f56", 5)
    base.fill([(24, 790), (878, 786), (868, 822), (36, 826)], "#a96f3f", 5)
    for x in (92, 770):
        base.fill([(x, 824), (x + 42, 824), (x + 32, 905), (x + 8, 905)], "#97613a", 5)
    base.lines.line([(450, -5), (451, 56)], 6)
    base.lines.line([(120, 770), (330, 767)], 2)
    base.lines.line([(470, 772), (760, 768)], 2)

    food = Scene(w, h)
    ghost = Crayon(w, h)

    def shape(points, colour, line=4, outline=False):
        food.fill(points, colour, line)
        if outline:
            ghost.line(points, 2.2, closed=True)

    # Rice
    shape(oval(128, 640, 76, 62, 180, 360), "#fbf5e4", 4, True)
    shape([*oval(128, 640, 92, 112, 0, 180)], "#5d86b4", 5, True)
    shape([(98, 744), (158, 744), (164, floor), (92, floor)], "#4c72a0", 4)
    food.fill([(46, 668), (210, 668), (203, 688), (53, 688)], "#e9c65c")
    for x, y in ((100, 606), (128, 596), (152, 612), (118, 620), (82, 624), (168, 626)):
        food.lines.line([(x, y), (x + 9, y - 4)], 2)
    # Eggs
    shape(oval(270, 716, 34, 45), "#e8b98c", 4, True)
    shape(oval(320, 722, 38, 40), "#fdf8ea", 4, True)
    food.fill(oval(320, 724, 20, 20), "#eda72f")
    # Broccoli
    shape([(402, 690), (446, 690), (440, floor), (410, floor)], "#a9bd6b", 4, True)
    crown = np.vstack([oval(388, 662, 36, 34, 100, 280, 16), oval(424, 634, 42, 38, 200, 340, 16), oval(462, 662, 36, 34, 260, 440, 16)])
    shape(crown, "#557f3c", 4, True)
    for x, y in ((398, 650), (424, 628), (450, 652), (424, 666)):
        food.fill(oval(x, y, 14, 11), "#7fa552")
        food.lines.line(oval(x, y, 13, 10, 190, 330, 9), 2)
    # Fish on a plate
    shape([(500, 742), (704, 742), (672, floor), (532, floor)], "#f3ead3", 4, True)
    fish = np.vstack([oval(590, 706, 78, 36, 190, 350, 22), [(694, 678), (690, 734)], oval(590, 706, 78, 36, 10, 170, 22)])
    shape(fish, "#e2875f", 4, True)
    food.fill(oval(588, 720, 58, 13), "#f3b994")
    food.lines.line(oval(560, 706, 14, 24, -70, 70, 12), 3)
    food.lines.line(oval(536, 698, 3, 3), 3)
    for x in (598, 622, 646):
        food.lines.line(oval(x, 706, 8, 16, -70, 70, 9), 2)
    # Fruit
    shape(oval(748, 716, 42, 45), "#e39b36", 4, True)
    food.fill(oval(736, 702, 14, 13), "#f3c069")
    food.fill([(748, 672), (772, 652), (782, 660), (760, 678)], "#6d8d45", 3)
    # Milk
    shape([(804, 620), (868, 620), (860, floor), (812, floor)], "#dcebf0", 4, True)
    food.fill([(808, 652), (865, 652), (859, floor - 5), (813, floor - 5)], "#fffaf0")
    food.lines.line([(808, 652), (865, 651)], 3)

    turn = noise(h, w, 120, 0.9) + 0.3
    layers = [(44, 16, 11, 0.75), (24, 8, 7, 0.65)]
    colour, alpha = base.painted(layers, turn * 0.3, 11)
    lines = np.maximum(base.lines.layer(), ghost.layer(0.5) * 0.42)
    table = join(colour, alpha, lines)
    colour, alpha = food.painted(layers, turn, 11, 2.0)
    return table, join(colour, alpha, food.lines.layer())


def save(image, path, quality):
    if not isinstance(image, Image.Image):
        image = Image.fromarray(image.clip(0, 255).astype(np.uint8))
    image.save(path, "WEBP", quality=quality, method=6)
    print(path.name, image.size, path.stat().st_size // 1024, "KB")


if __name__ == "__main__":
    folder = Path(sys.argv[1])
    folder.mkdir(parents=True, exist_ok=True)
    save(wall(1500, 1000, "#a7cbe2", "#c3dbdc", "#eee6c6", "#f1e9c3"), folder / "wall.webp", 50)
    save(tile(360, "#fbf5e6", 4), folder / "paper.webp", 85)
    save(tile(200, "#d98a55", 14), folder / "stroke.webp", 80)
    save(window(420, 1000), folder / "window.webp", 62)
    save(plant(), folder / "plant.webp", 72)
    table, food = table_scene()
    save(table, folder / "table.webp", 72)
    save(food, folder / "food.webp", 76)
