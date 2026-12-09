"""Renders the Orbity Rocket playfield sprites into scene/images/orbity/.

Run with: python art/render_sprites.py  (needs Pillow)

The rocket, asteroid and trail are rotated in the scene by spinning their texture
coordinates, so their art must stay inside the circle inscribed in the image.
"""
import math
import random
from pathlib import Path

from PIL import Image, ImageDraw, ImageFilter

OUT = Path(__file__).resolve().parent.parent / 'scene' / 'images' / 'orbity'
SS = 4  # supersampling factor


def canvas(size):
    image = Image.new('RGBA', (size * SS, size * SS), (0, 0, 0, 0))
    return image, ImageDraw.Draw(image)


def save(image, size, name):
    image.resize((size, size), Image.LANCZOS).save(OUT / name)


def scaled(points):
    return [(x * SS, y * SS) for x, y in points]


def ellipse(draw, cx, cy, rx, ry, fill):
    draw.ellipse(((cx - rx) * SS, (cy - ry) * SS, (cx + rx) * SS, (cy + ry) * SS), fill=fill)


def planet(name, base, dark, light, glow, craters):
    size, r = 192, 92
    image, draw = canvas(size)
    c = size / 2
    ellipse(draw, c, c, r, r, base)

    shade = Image.new('RGBA', image.size, (0, 0, 0, 0))
    shade_draw = ImageDraw.Draw(shade)
    ellipse(shade_draw, c + 26, c + 30, r, r, dark + (150,))
    ellipse(shade_draw, c - 30, c - 34, r * 0.55, r * 0.5, light + (120,))
    shade = shade.filter(ImageFilter.GaussianBlur(14 * SS))
    for x, y, radius in craters:
        ellipse(ImageDraw.Draw(shade), c + x, c + y, radius, radius * 0.9, dark + (170,))
        ellipse(ImageDraw.Draw(shade), c + x - radius * 0.2, c + y - radius * 0.25, radius * 0.6, radius * 0.5, glow + (70,))

    mask = Image.new('L', image.size, 0)
    ellipse(ImageDraw.Draw(mask), c, c, r, r, 255)
    image.paste(Image.alpha_composite(image, shade), (0, 0), mask)
    save(image, size, name)


def ring():
    size, r, width, dashes = 256, 120, 6, 26
    image, draw = canvas(size)
    box = ((size / 2 - r) * SS, (size / 2 - r) * SS, (size / 2 + r) * SS, (size / 2 + r) * SS)
    step = 360 / dashes
    for i in range(dashes):
        draw.arc(box, i * step, i * step + step * 0.62, fill=(255, 255, 255, 255), width=width * SS)
    save(image, size, 'ring.png')


def rocket():
    """Nose points up. Everything sits within 58 px of the centre of a 128 px image."""
    size = 128
    image, draw = canvas(size)
    c = size / 2
    white, red, dark_red = (244, 246, 250, 255), (224, 52, 52, 255), (158, 30, 38, 255)

    draw.polygon(scaled([(c - 9, c + 34), (c, c + 58), (c + 9, c + 34)]), fill=(255, 176, 46, 255))
    draw.polygon(scaled([(c - 5, c + 34), (c, c + 48), (c + 5, c + 34)]), fill=(255, 236, 140, 255))

    draw.polygon(scaled([(c - 13, c + 6), (c - 34, c + 38), (c - 13, c + 32)]), fill=red)
    draw.polygon(scaled([(c + 13, c + 6), (c + 34, c + 38), (c + 13, c + 32)]), fill=red)

    body = [(c, c - 56), (c + 10, c - 40), (c + 16, c - 16), (c + 16, c + 30), (c + 10, c + 38),
            (c - 10, c + 38), (c - 16, c + 30), (c - 16, c - 16), (c - 10, c - 40)]
    draw.polygon(scaled(body), fill=white)
    draw.polygon(scaled([(c, c - 56), (c + 10, c - 40), (c + 14, c - 26), (c - 14, c - 26), (c - 10, c - 40)]), fill=red)
    draw.rectangle(((c - 16) * SS, (c + 12) * SS, (c + 16) * SS, (c + 22) * SS), fill=red)
    draw.polygon(scaled([(c - 4, c + 22), (c + 4, c + 22), (c + 4, c + 46), (c - 4, c + 46)]), fill=dark_red)
    ellipse(draw, c, c - 8, 8, 8, (40, 74, 110, 255))
    ellipse(draw, c, c - 8, 5.5, 5.5, (120, 208, 244, 255))
    save(image, size, 'rocket.png')


def asteroid():
    """A long rock lying along the x axis: 200 px long, 100 px thick in a 256 px image."""
    size = 256
    image, draw = canvas(size)
    c = size / 2
    rng = random.Random(11)
    points = []
    steps = 96
    for i in range(steps):
        a = i / steps * math.tau
        wobble = 1 + 0.06 * math.sin(a * 3 + 0.6) + 0.04 * math.sin(a * 5 + 2.1) + rng.uniform(-0.012, 0.012)
        dx, dy = math.cos(a), math.sin(a)
        # Superellipse: rounder than a rectangle, fuller than an ellipse.
        px = math.copysign(abs(dx) ** 0.75, dx) * 100 * wobble
        py = math.copysign(abs(dy) ** 0.75, dy) * 50 * wobble
        points.append((c + px, c + py))
    draw.polygon(scaled(points), fill=(176, 110, 52, 255))

    detail = Image.new('RGBA', image.size, (0, 0, 0, 0))
    detail_draw = ImageDraw.Draw(detail)
    for x, y, rx, ry in [(-48, 14, 26, 14), (22, 20, 34, 13), (58, -8, 18, 12), (-10, -22, 20, 9)]:
        ellipse(detail_draw, c + x, c + y, rx, ry, (146, 86, 38, 210))
    for x, y, rx, ry in [(-40, -24, 30, 9), (34, -30, 26, 7)]:
        ellipse(detail_draw, c + x, c + y, rx, ry, (204, 140, 76, 150))
    detail = detail.filter(ImageFilter.GaussianBlur(3 * SS))
    mask = Image.new('L', image.size, 0)
    ImageDraw.Draw(mask).polygon(scaled(points), fill=255)
    image.paste(Image.alpha_composite(image, detail), (0, 0), mask)

    draw = ImageDraw.Draw(image)
    for x, y, r in [(-112, -22, 6), (-104, 30, 4), (108, 24, 7), (114, -18, 4), (-78, -58, 5), (70, 60, 5)]:
        ellipse(draw, c + x, c + y, r, r * 0.8, (164, 100, 46, 255))
    save(image, size, 'asteroid.png')


def trail():
    """One streak of the exhaust trail, lying along the x axis. The scene turns and thickens it per segment."""
    size = 128
    image, draw = canvas(size)
    c = size / 2
    draw.rounded_rectangle(((c - 51) * SS, (c - 4) * SS, (c + 51) * SS, (c + 4) * SS), radius=4 * SS,
                           fill=(238, 226, 104, 255))
    save(image, size, 'trail.png')


if __name__ == '__main__':
    OUT.mkdir(parents=True, exist_ok=True)
    planet('planet0.png', (226, 64, 44), (150, 28, 30), (255, 150, 90), (255, 120, 80),
           [(-30, -14, 17), (26, 22, 21), (-8, 40, 11), (34, -34, 9)])
    planet('planet1.png', (38, 196, 152), (16, 120, 104), (150, 255, 214), (110, 240, 200),
           [(-26, -24, 20), (30, 8, 24), (-20, 36, 13), (18, -44, 8)])
    ring()
    rocket()
    asteroid()
    trail()
    print('Sprites written to', OUT)
