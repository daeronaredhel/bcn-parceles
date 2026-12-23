"""Fa les imatges dels plànols antics que serveix la mateixa app (1492, 1715, 1806 i 1877).

Baixa l'escaneig (de l'Arxiu Històric de la Ciutat o de la Cartoteca Digital de l'ICGC), el deforma perquè encaixi
amb els carrers d'avui i el talla en imatges de 256 px. A scripts/planols/<any>.json hi ha l'adreça de l'escaneig, el
contorn del plànol i els punts de control: [x, y, longitud, latitud], amb x i y en píxels de l'escaneig. Els de
«cruilles» són cruïlles llegides una per una, i manen més que els de «punts».
Al final escriu el contorn que va a src/map/oldMaps.ts.

Ús: planols_antics.py <any> <carpeta de sortida> [escaneig ja baixat]
Cal: numpy, scipy, opencv-python-headless, pillow, shapely"""
import json, math, os, sys, urllib.request
from concurrent.futures import ThreadPoolExecutor
from io import BytesIO
from itertools import product

import cv2
import numpy as np
from PIL import Image
from scipy.interpolate import RBFInterpolator
from shapely.geometry import Polygon, box
from shapely.prepared import prep

Image.MAX_IMAGE_PIXELS = None
MINZOOM, MAXZOOM, TILE = 12, 17, 256  # al zoom 17, cada píxel fa 0,9 m, com als escanejos
STEP = 32  # la deformació es calcula cada 32 px i entremig s'interpola
SMOOTH = {"punts": 0.1, "cruilles": 0.004}  # suavitzat (validació creuada): com més alt, menys cas fa de cada punt
QUALITY = 68
PAPER = (240, 233, 219)  # color que ha de tenir el paper, perquè els plànols no quedin foscos
WORLD = 40075016.686 * math.cos(math.radians(41.39))  # metres reals a Barcelona per a tota l'amplada del mapa


def project(lng, lat):
    """Longitud i latitud -> metres locals en projecció Mercator, amb la y cap al sud."""
    x = (np.asarray(lng) + 180) / 360
    y = (1 - np.arcsinh(np.tan(np.radians(lat))) / math.pi) / 2
    return np.stack([x, y], -1) * WORLD


def unproject(p):
    x, y = np.asarray(p).T / WORLD
    return np.stack([x * 360 - 180, np.degrees(np.arctan(np.sinh(math.pi * (1 - 2 * y))))], -1)


class Fit:
    """D'un punt del mapa al píxel de l'escaneig: una transformació afí i una correcció suau (thin-plate spline)."""

    def __init__(self, conf):
        points = np.array([[*p, smooth] for kind, smooth in SMOOTH.items() for p in conf.get(kind, [])], float)
        ground, pixels = project(points[:, 2], points[:, 3]), points[:, :2]
        self.center = ground.mean(0)
        q = self._local(ground)
        self.affine = np.linalg.lstsq(self._pad(q), pixels, rcond=None)[0]
        self.bend = RBFInterpolator(q, pixels - self._pad(q) @ self.affine, kernel="thin_plate_spline", smoothing=points[:, 4])

    def _local(self, ground):
        return (ground - self.center) / 1000

    @staticmethod
    def _pad(q):
        return np.c_[q, np.ones(len(q))]

    def __call__(self, ground):
        q = self._local(np.asarray(ground, float))
        return self._pad(q) @ self.affine + self.bend(q)

    def inverse(self, pixels):
        """Del píxel de l'escaneig al punt del mapa (Newton)."""
        ground = (pixels - self.affine[2]) @ np.linalg.inv(self.affine[:2]) * 1000 + self.center
        for _ in range(12):
            f = self(ground)
            jx, jy = ((self(ground + d) - self(ground - d)) / 20 for d in ([10, 0], [0, 10]))
            e = pixels - f
            det = jx[:, 0] * jy[:, 1] - jx[:, 1] * jy[:, 0]
            ground = ground + np.stack([e[:, 0] * jy[:, 1] - e[:, 1] * jy[:, 0], jx[:, 0] * e[:, 1] - jx[:, 1] * e[:, 0]], -1) / det[:, None]
        return ground


def fetch_image(url):
    with urllib.request.urlopen(url, timeout=180) as r:
        return np.asarray(Image.open(BytesIO(r.read())).convert("RGB"))


def download(conf):
    """La Cartoteca de l'ICGC no dona imatges de més de 9000 px: es baixen a trossos. L'Arxiu Històric dona el fitxer sencer."""
    if conf["escaneig"].endswith(".jpg"):
        return fetch_image(conf["escaneig"])
    w, h = conf["mida"]
    scan = np.empty((h, w, 3), np.uint8)
    for y in range(0, h, 4000):
        for x in range(0, w, 4000):
            region = f"{x},{y},{min(4000, w - x)},{min(4000, h - y)}"
            part = fetch_image(f"{conf['escaneig']}/{region}/full/0/default.jpg")
            scan[y : y + part.shape[0], x : x + part.shape[1]] = part
    return scan


def clean(scan, contour):
    """Aclareix el paper fins al to de PAPER i tapa el fons negre que hi ha al voltant del full."""
    mask = np.zeros(scan.shape[:2], np.uint8)
    cv2.fillPoly(mask, [np.round(contour).astype(np.int32)], 1)
    sample = scan[::7, ::7][mask[::7, ::7] > 0]
    paper = np.median(sample[sample.min(1) > 150], axis=0)
    table = np.stack([np.clip((np.arange(256) - 12) * v / (p - 12), 0, 255) for p, v in zip(paper, PAPER)], -1)
    out = cv2.LUT(scan, np.round(table).astype(np.uint8)[None])
    out[mask == 0] = PAPER
    small = cv2.resize(scan, None, fx=0.25, fy=0.25, interpolation=cv2.INTER_AREA).max(2)
    n, labels = cv2.connectedComponents((small < 48).astype(np.uint8))
    edge = np.unique(np.r_[labels[0], labels[-1], labels[:, 0], labels[:, -1]])
    back = np.isin(labels, edge[edge > 0]).astype(np.uint8)
    back = cv2.resize(cv2.dilate(back, np.ones((5, 5), np.uint8)), scan.shape[1::-1], interpolation=cv2.INTER_NEAREST)
    out[back > 0] = PAPER
    return out


def main(year, outdir, scan_file=None):
    here = os.path.dirname(os.path.abspath(__file__))
    with open(os.path.join(here, "planols", f"{year}.json")) as f:
        conf = json.load(f)
    fit = Fit(conf)

    # Contorn del plànol sobre el mapa, arrodonit igual que a l'app perquè hi hagi totes les imatges que demana.
    corners = np.array(conf["contorn"], float)
    along = np.linspace(0, 1, 30, endpoint=False)[:, None]
    contour = np.concatenate([a + (b - a) * along for a, b in zip(corners, np.roll(corners, -1, 0))])
    ground = Polygon(fit.inverse(contour)).simplify(2).exterior.coords[:-1]
    lnglat = np.round(unproject(np.array(ground)), 5)
    outline = Polygon(project(lnglat[:, 0], lnglat[:, 1])).buffer(1)
    inside = prep(outline)

    scan = np.asarray(Image.open(scan_file).convert("RGB")) if scan_file else download(conf)
    scan = clean(scan, corners)

    # Posició a l'escaneig d'una malla de punts del mapa. Comença i acaba en una vora d'imatge del zoom mínim.
    pixel = WORLD / 2**MAXZOOM / TILE  # metres
    block = TILE * 2 ** (MAXZOOM - MINZOOM)
    left, top = np.floor(np.array(outline.bounds[:2]) / pixel / block).astype(int) * block
    right, bottom = np.ceil(np.array(outline.bounds[2:]) / pixel / block).astype(int) * block
    gx, gy = np.meshgrid(np.arange(left, right + 1, STEP), np.arange(top, bottom + 1, STEP))
    nodes = np.stack([gx, gy], -1).reshape(-1, 2) * pixel
    grid = np.concatenate([fit(part) for part in np.array_split(nodes, 40)]).reshape(*gx.shape, 2).astype(np.float32)

    def make(z, x, y):
        k = 2 ** (MAXZOOM - z)
        centers = (np.arange(TILE) + 0.5) * k
        jj, ii = np.float32(np.meshgrid((x * TILE * k - left + centers) / STEP, (y * TILE * k - top + centers) / STEP))
        uv = [cv2.remap(grid[..., i], jj, ii, cv2.INTER_LINEAR) / k - 0.5 for i in (0, 1)]
        img = cv2.remap(scan, *uv, cv2.INTER_CUBIC, borderMode=cv2.BORDER_CONSTANT, borderValue=PAPER)
        path = os.path.join(outdir, str(z), str(x), f"{y}.webp")
        os.makedirs(os.path.dirname(path), exist_ok=True)
        Image.fromarray(img).save(path, quality=QUALITY, method=6)
        return os.path.getsize(path)

    total = count = 0
    for z in range(MAXZOOM, MINZOOM - 1, -1):
        side = WORLD / 2**z
        x0, y0, x1, y1 = (int(v // side) for v in outline.bounds)
        tiles = [(x, y) for x, y in product(range(x0, x1 + 1), range(y0, y1 + 1)) if inside.intersects(box(x * side, y * side, (x + 1) * side, (y + 1) * side))]
        with ThreadPoolExecutor() as pool:
            sizes = list(pool.map(lambda t: make(z, *t), tiles))
        print(f"zoom {z}: {len(tiles)} imatges, {sum(sizes) / 1e6:.1f} MB", flush=True)
        total, count = total + sum(sizes), count + len(tiles)
        scan = cv2.resize(scan, None, fx=0.5, fy=0.5, interpolation=cv2.INTER_AREA)
    print(f"total: {count} imatges, {total / 1e6:.1f} MB")
    print("contorn:", json.dumps(lnglat.tolist()))


if __name__ == "__main__":
    main(*sys.argv[1:4])
