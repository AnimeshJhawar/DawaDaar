"""One-off: cut the DawaDaar mark out of the founder's logo sheet and make the app icons.

Run from the repo root: python3 scripts/brand.py
"""
from PIL import Image, ImageDraw

SRC = 'docs/brand/source.webp'


def color_to_alpha(im, bg):
    """Turns the flat background colour transparent, keeping anti-aliased edges smooth."""
    im = im.convert('RGBA')
    px = im.load()
    for y in range(im.height):
        for x in range(im.width):
            r, g, b, _ = px[x, y]
            a = max(abs(c - k) / (255 - k if c > k else k) if (255 - k if c > k else k) else 0 for c, k in zip((r, g, b), bg))
            a = min(1.0, a * 1.15)
            if a < 0.04:
                px[x, y] = (0, 0, 0, 0)
                continue
            col = tuple(max(0, min(255, round((c - (1 - a) * k) / a))) for c, k in zip((r, g, b), bg))
            px[x, y] = (*col, round(a * 255))
    return im


def bounds(im, box, is_mark):
    px = im.load()
    xs, ys = [], []
    for x in range(box[0], box[2]):
        for y in range(box[1], box[3]):
            if is_mark(px[x, y]):
                xs.append(x); ys.append(y)
    return min(xs), min(ys), max(xs) + 1, max(ys) + 1


def square(im, size, pad):
    side = max(im.size)
    canvas = Image.new('RGBA', (side, side), (0, 0, 0, 0))
    canvas.paste(im, ((side - im.width) // 2, (side - im.height) // 2), im)
    inner = round(size * (1 - 2 * pad))
    canvas = canvas.resize((inner, inner), Image.LANCZOS)
    out = Image.new('RGBA', (size, size), (0, 0, 0, 0))
    out.paste(canvas, ((size - inner) // 2, (size - inner) // 2), canvas)
    return out


src = Image.open(SRC).convert('RGB')


def tile_crop(box, is_mark, pad, bg):
    """The mark cut tight, then centred on a plain square of the sheet's own background colour (no keying, no halos)."""
    x0, y0, x1, y1 = bounds(src, box, is_mark)
    m = 6
    mark = src.crop((x0 - m, y0 - m, x1 + m, y1 + m))
    side = round(max(mark.size) * (1 + 2 * pad))
    # Fill with the crop's own edge colour so the seam does not show.
    edge = [mark.getpixel((x, y)) for x in range(mark.width) for y in (0, mark.height - 1)] + [mark.getpixel((x, y)) for y in range(mark.height) for x in (0, mark.width - 1)]
    bg = tuple(sorted(c[i] for c in edge)[len(edge) // 2] for i in range(3))
    canvas = Image.new('RGB', (side, side), bg)
    canvas.paste(mark, ((side - mark.width) // 2, (side - mark.height) // 2))
    return canvas


def rounded(im, size, radius):
    im = im.resize((size, size), Image.LANCZOS).convert('RGBA')
    mask = Image.new('L', (size, size), 0)
    ImageDraw.Draw(mask).rounded_rectangle((0, 0, size - 1, size - 1), radius=radius, fill=255)
    im.putalpha(mask)
    return im


dark_bg = src.getpixel((300, 200))
is_dark_mark = lambda p: abs(p[0] - dark_bg[0]) + abs(p[1] - dark_bg[1]) + abs(p[2] - dark_bg[2]) > 60
light_bg = src.getpixel((1000, 700))
dark = tile_crop((260, 180, 640, 470), is_dark_mark, 0.14, dark_bg)
light = tile_crop((900, 250, 1200, 600), lambda p: sum(p) < 690, 0.14, light_bg)

# Header marks for each theme (rounded tiles).
rounded(dark, 256, 56).save('public/brand/mark-dark.png')
rounded(light, 256, 56).save('public/brand/mark-light.png')
rounded(dark, 64, 14).save('public/brand/favicon-64.png')

# App icons from the dark tile.
rounded(dark, 192, 42).save('public/icons/icon-192.png')
rounded(dark, 512, 112).save('public/icons/icon-512.png')
dark.resize((180, 180), Image.LANCZOS).save('public/icons/apple-touch-icon.png')
# Maskable: full bleed, the mark kept inside the 80% safe zone.
safe = tile_crop((260, 180, 640, 470), is_dark_mark, 0.3, dark_bg)
safe.resize((512, 512), Image.LANCZOS).save('public/icons/maskable-512.png')
print('done', dark.size, light.size)
