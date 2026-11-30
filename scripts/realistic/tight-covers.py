"""Square, figure-first crops of the move covers for small thumbnails.

Reads public/covers/<id>.webp (the full mat view) and writes
public/covers/tight/<id>.webp: a square around the figure itself, with a sliver
of mat, so a standing figure fills the thumbnail instead of a third of it.
render-covers.cjs runs this at the end; it can also be run on its own:

    python3 scripts/realistic/tight-covers.py [id,id,...]
"""
import glob
import os
import sys

from PIL import Image

ROOT = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', '..', 'public', 'covers')
OUT = os.path.join(ROOT, 'tight')
SIZE = 240  # thumbnails show at up to ~120 css px


def is_mat(r, g, b):
    # The mat is a desaturated teal-blue; the figure (skin, grey top, dark trousers) is not.
    return b > r + 15 and g > r


def tight(path):
    im = Image.open(path).convert('RGBA')
    w, h = im.size
    px = im.load()
    x0, y0, x1, y1 = w, h, -1, -1
    for y in range(0, h, 2):
        for x in range(0, w, 2):
            r, g, b, a = px[x, y]
            if a > 200 and not is_mat(r, g, b):
                x0, x1, y0, y1 = min(x0, x), max(x1, x), min(y0, y), max(y1, y)
    if x1 < 0:
        x0, y0, x1, y1 = 0, 0, w, h
    side = max(x1 - x0, y1 - y0, 140) * 1.18
    cx, cy = (x0 + x1) / 2, (y0 + y1) / 2
    bx0, by0 = int(cx - side / 2), int(cy - side / 2)
    s = int(side)
    sq = Image.new('RGBA', (s, s), (0, 0, 0, 0))
    crop = im.crop((max(bx0, 0), max(by0, 0), min(bx0 + s, w), min(by0 + s, h)))
    sq.paste(crop, (max(-bx0, 0), max(-by0, 0)))
    return sq.resize((SIZE, SIZE), Image.LANCZOS)


def main():
    only = set(sys.argv[1].split(',')) if len(sys.argv) > 1 and sys.argv[1] else None
    os.makedirs(OUT, exist_ok=True)
    n = 0
    for f in sorted(glob.glob(os.path.join(ROOT, '*.webp'))):
        name = os.path.basename(f)
        if only and name[:-5] not in only:
            continue
        tight(f).save(os.path.join(OUT, name), 'WEBP', quality=80, method=6)
        n += 1
    print(f'wrote {n} tight covers into {OUT}')


if __name__ == '__main__':
    main()
