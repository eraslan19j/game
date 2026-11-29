#!/usr/bin/env python3
"""Build real launcher icons for the APK from the Blender hero render.

The old adaptive icon was a vector wedge that turned into an unreadable blob at
48 dp.  Android ships resolution-specific bitmaps for exactly this reason, so we
compose them from `art/release/icon_512.png` (crop + neon rim) and write:

    android/res/mipmap-{mdpi,hdpi,xhdpi,xxhdpi,xxxhdpi}/ic_launcher.png
    android/res/mipmap-{...}/ic_launcher_round.png
    android/res/mipmap-{...}/ic_launcher_foreground.png   (adaptive layer, 108 dp)
    android/res/mipmap-{...}/ic_launcher_background.png   (flat colour)
    android/res/mipmap-anydpi-v26/ic_launcher*.xml        (points at the layers)

Usage: python3 tools/make_mipmaps.py [--src art/release/icon_512.png]
"""
import argparse
import math
import os

from PIL import Image, ImageDraw, ImageFilter

DENSITIES = {           # legacy square icon size, adaptive layer size
    'mdpi': (48, 108),
    'hdpi': (72, 162),
    'xhdpi': (96, 216),
    'xxhdpi': (144, 324),
    'xxxhdpi': (192, 432),
}
ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
RES = os.path.join(ROOT, 'android', 'res')
BG = (4, 6, 12)


def rounded(img, radius, size=None):
    size = size or img.size
    mask = Image.new('L', size, 0)
    d = ImageDraw.Draw(mask)
    d.rounded_rectangle([0, 0, size[0] - 1, size[1] - 1], radius=radius, fill=255)
    out = Image.new('RGBA', size, (0, 0, 0, 0))
    out.paste(img, (0, 0), mask)
    return out


def circle(img, size):
    mask = Image.new('L', size, 0)
    ImageDraw.Draw(mask).ellipse([0, 0, size[0] - 1, size[1] - 1], fill=255)
    out = Image.new('RGBA', size, (0, 0, 0, 0))
    out.paste(img, (0, 0), mask)
    return out


def vignette(img):
    """Darken the corners so the car stays the subject at 48 dp."""
    w, h = img.size
    grad = Image.new('L', (w, h), 0)
    px = grad.load()
    cx, cy = w * 0.5, h * 0.52
    for y in range(h):
        for x in range(w):
            dx = (x - cx) / (w * 0.62)
            dy = (y - cy) / (h * 0.62)
            r = math.hypot(dx, dy)
            k = max(0.0, min(1.0, 1.25 - 0.75 * r))
            px[x, y] = int(255 * k)
    shade = Image.new('RGBA', (w, h), BG + (255,))
    shade.putalpha(Image.eval(grad, lambda v: 255 - v))
    return Image.alpha_composite(img.convert('RGBA'), shade)


def focus_crop(src, zoom=0.92):
    """Square crop centred on the car, slightly above centre."""
    w, h = src.size
    side = int(min(w, h) * zoom)
    cx, cy = int(w * 0.50), int(h * 0.53)
    left = max(0, min(w - side, cx - side // 2))
    top = max(0, min(h - side, cy - side // 2))
    return src.crop((left, top, left + side, top + side))


def accent_ring(img, inset=0.055, width=0.018):
    """Neon rim that survives downscaling to 48 dp."""
    size = img.size
    layer = Image.new('RGBA', size, (0, 0, 0, 0))
    d = ImageDraw.Draw(layer)
    pad = int(size[0] * inset)
    w = max(2, int(size[0] * width))
    d.rounded_rectangle([pad, pad, size[0] - pad, size[1] - pad],
                        radius=int(size[0] * 0.22), outline=(57, 230, 255, 210), width=w)
    glow = layer.filter(ImageFilter.GaussianBlur(max(1, w * 1.6)))
    return Image.alpha_composite(Image.alpha_composite(img, glow), layer)


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('--src', default=os.path.join(ROOT, 'art', 'release', 'icon_512.png'))
    args = ap.parse_args()

    src = Image.open(args.src).convert('RGB')
    art = vignette(focus_crop(src)).resize((512, 512), Image.LANCZOS)
    # the neon rim hugs the very edge of a rounded icon, so it reads as a frame
    base = accent_ring(art, inset=0.028, width=0.014)

    for density, (legacy, adaptive) in DENSITIES.items():
        out = os.path.join(RES, 'mipmap-' + density)
        os.makedirs(out, exist_ok=True)

        sq = base.resize((legacy, legacy), Image.LANCZOS)
        rounded(sq, int(legacy * 0.22)).save(os.path.join(out, 'ic_launcher.png'))
        circle(sq, (legacy, legacy)).save(os.path.join(out, 'ic_launcher_round.png'))

        # adaptive foreground: artwork inside the 66 dp safe zone, fully transparent padding
        fg = Image.new('RGBA', (adaptive, adaptive), (0, 0, 0, 0))
        inner = int(adaptive * 0.66)
        art = base.resize((inner, inner), Image.LANCZOS)
        fg.paste(art, ((adaptive - inner) // 2, (adaptive - inner) // 2), art)
        fg.save(os.path.join(out, 'ic_launcher_foreground.png'))

        bg = Image.new('RGBA', (adaptive, adaptive), BG + (255,))
        bg.save(os.path.join(out, 'ic_launcher_background.png'))

    anydpi = os.path.join(RES, 'mipmap-anydpi-v26')
    os.makedirs(anydpi, exist_ok=True)
    for name in ('ic_launcher.xml', 'ic_launcher_round.xml'):
        with open(os.path.join(anydpi, name), 'w') as f:
            f.write('<?xml version="1.0" encoding="utf-8"?>\n'
                    '<adaptive-icon xmlns:android="http://schemas.android.com/apk/res/android">\n'
                    '    <background android:drawable="@mipmap/ic_launcher_background" />\n'
                    '    <foreground android:drawable="@mipmap/ic_launcher_foreground" />\n'
                    '</adaptive-icon>\n')
    print('mipmaps written for', ', '.join(DENSITIES))


if __name__ == '__main__':
    main()
