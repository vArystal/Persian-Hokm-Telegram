"""Compose the 52-card Achaemenid deck from the owner's template sheet.

Every element comes from the uploaded template (frame, four suit emblems, three
royal figures, four ace medallions). Nothing is invented. Rank indices are NOT
baked into the art: the app draws the Persian rank in its own font so it stays
crisp at 48px.
"""
from PIL import Image, ImageFilter
import os

W, H = 512, 716          # 5:7, the ratio of the trick slot and a real card
EL = 'hokm-project/Persian-Hokm-Telegram/tmp/deck/elements'
OUT = 'hokm-project/Persian-Hokm-Telegram/artifacts/hokm-arena/public/art/decks/deck-achaemenid'

SUITS = {
    'hearts':   'emblem-hearts',
    'diamonds': 'emblem-diamonds',
    'spades':   'emblem-spades',
    'clubs':    'emblem-clubs',
}
ACES = {
    'hearts':   'ace-hearts',
    'diamonds': 'ace-diamonds',
    'spades':   'ace-spades',
    'clubs':    'ace-clubs',
}
ROYALS = {'jack': 'royal-jack', 'queen': 'royal-queen', 'king': 'royal-king'}

PIPS = {
    '2':  [(50, 20), (50, 80)],
    '3':  [(50, 20), (50, 50), (50, 80)],
    '4':  [(28, 20), (72, 20), (28, 80), (72, 80)],
    '5':  [(28, 20), (72, 20), (50, 50), (28, 80), (72, 80)],
    '6':  [(28, 20), (72, 20), (28, 50), (72, 50), (28, 80), (72, 80)],
    '7':  [(28, 20), (72, 20), (50, 35), (28, 50), (72, 50), (28, 80), (72, 80)],
    '8':  [(28, 20), (72, 20), (50, 35), (28, 50), (72, 50), (50, 65), (28, 80), (72, 80)],
    '9':  [(28, 18), (72, 18), (28, 42), (72, 42), (50, 50), (28, 58), (72, 58), (28, 82), (72, 82)],
    '10': [(28, 18), (72, 18), (50, 30), (28, 42), (72, 42), (28, 58), (72, 58), (50, 70), (28, 82), (72, 82)],
}
RANKS = ['2', '3', '4', '5', '6', '7', '8', '9', '10', 'jack', 'queen', 'king', 'ace']
MOTIF = (78, 104, W - 78, H - 104)   # x0, y0, x1, y1 — inside the frame ornaments


def up(img, factor=2.2):
    """Smooth upscale of a small JPEG crop, then a light unsharp so edges stay crisp."""
    size = (int(img.width * factor), int(img.height * factor))
    big = img.resize(size, Image.LANCZOS)
    return big.filter(ImageFilter.UnsharpMask(radius=1.4, percent=55, threshold=2))


def load(name, alpha=False):
    path = f'{EL}/{name}.alpha.png' if alpha else f'{EL}/{name}.png'
    return Image.open(path).convert('RGBA')


def fit(img, box_w, box_h):
    scale = min(box_w / img.width, box_h / img.height)
    return img.resize((max(1, int(img.width * scale)), max(1, int(img.height * scale))), Image.LANCZOS)


def main():
    frame = up(load('frame'), 2.8).resize((W, H), Image.LANCZOS)
    # the sheet's frame is 187x275; stretching it to 5:7 is a 4% vertical change
    emblem_cache = {s: up(load(e, alpha=True), 3.0) for s, e in SUITS.items()}
    ace_cache = {s: up(load(a, alpha=True), 2.6) for s, a in ACES.items()}
    royal_cache = {r: up(load(n), 2.4) for r, n in ROYALS.items()}
    mx0, my0, mx1, my1 = MOTIF
    mw, mh = mx1 - mx0, my1 - my0
    written = 0
    for suit in SUITS:
        os.makedirs(f'{OUT}/{suit}', exist_ok=True)
        emblem = emblem_cache[suit]
        for rank in RANKS:
            card = frame.copy()
            if rank == 'ace':
                med = fit(ace_cache[suit], int(mw * 0.86), int(mh * 0.62))
                card.alpha_composite(med, (mx0 + (mw - med.width) // 2, my0 + (mh - med.height) // 2))
            elif rank in ROYALS:
                fig = fit(royal_cache[rank], mw, mh)
                card.alpha_composite(fig, (mx0 + (mw - fig.width) // 2, my0 + (mh - fig.height) // 2))
                # suit markers so a court card still says which suit it is
                for corner in ((0, 0), (1, 1)):
                    mark = fit(emblem, 46, 46)
                    x = mx0 + 8 if corner[0] == 0 else mx1 - 8 - mark.width
                    y = my0 + 8 if corner[1] == 0 else my1 - 8 - mark.height
                    card.alpha_composite(mark, (x, y))
            else:
                pip_h = int(mh * 0.175)
                pip = fit(emblem, int(pip_h * 1.4), pip_h)
                for (px, py) in PIPS[rank]:
                    p = pip if py <= 50 else pip.rotate(180)
                    cx = mx0 + int(mw * px / 100)
                    cy = my0 + int(mh * py / 100)
                    card.alpha_composite(p, (cx - p.width // 2, cy - p.height // 2))
            flat = Image.new('RGB', (W, H), (250, 246, 234))
            flat.paste(card, (0, 0), card)
            flat.save(f'{OUT}/{suit}/{rank}.png', optimize=True)
            flat.save(f'{OUT}/{suit}/{rank}.webp', quality=86, method=6)
            written += 1
    print(f'composed {written} faces into {OUT}')


if __name__ == '__main__':
    main()
