# Genera les icones de l'app: una illa de l'Eixample (amb xamfrans) dividida en parcel·les.
import sys
from PIL import Image, ImageDraw

OUT = sys.argv[1]
BG = (31, 41, 55)
BLOCK = (243, 239, 230)
YARD = (200, 214, 186)
LINE = (31, 41, 55)
ACCENT = (234, 88, 12)

x0, y0, x1, y1, c = 112, 112, 400, 400, 64
octagon = [(x0 + c, y0), (x1 - c, y0), (x1, y0 + c), (x1, y1 - c), (x1 - c, y1), (x0 + c, y1), (x0, y1 - c), (x0, y0 + c)]
yard = (192, 192, 320, 320)
dividers = [
    ((224, 112), (224, 192)), ((288, 112), (288, 192)),
    ((224, 320), (224, 400)), ((288, 320), (288, 400)),
    ((112, 224), (192, 224)), ((112, 288), (192, 288)),
    ((320, 224), (400, 224)), ((320, 288), (400, 288)),
    ((192, 192), (144, 144)), ((320, 192), (368, 144)),
    ((192, 320), (144, 368)), ((320, 320), (368, 368)),
]
lot = [(224, 112), (288, 112), (288, 192), (224, 192)]


def render(size, rounded, full_bg=True):
    S = 4
    W = 512 * S
    img = Image.new("RGBA", (W, W), (0, 0, 0, 0))
    d = ImageDraw.Draw(img)
    sc = lambda pts: [(x * S, y * S) for x, y in pts]
    if rounded:
        d.rounded_rectangle((0, 0, W - 1, W - 1), radius=104 * S, fill=BG)
    elif full_bg:
        d.rectangle((0, 0, W, W), fill=BG)
    d.polygon(sc(octagon), fill=BLOCK)
    d.polygon(sc(lot), fill=ACCENT)
    d.rectangle(tuple(v * S for v in yard), fill=YARD)
    for a, b in dividers:
        d.line(sc([a, b]), fill=LINE, width=9 * S)
    d.rectangle(tuple(v * S for v in yard), outline=LINE, width=9 * S)
    d.polygon(sc(octagon), outline=LINE, width=4 * S)
    return img.resize((size, size), Image.LANCZOS)


render(512, True).save(f"{OUT}/icon-512.png")
render(192, True).save(f"{OUT}/icon-192.png")
render(512, False).save(f"{OUT}/maskable-512.png")
render(180, False).convert("RGB").save(f"{OUT}/apple-touch-icon.png")
print("ok")
