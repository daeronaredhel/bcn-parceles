"""Fa les recreacions de la ciutat d'abans de 1806 que es veuen a la vista «Antics».

Surten de la Carta Històrica de Barcelona, del Museu d'Història de Barcelona (MUHBA), amb llicència CC BY-NC-SA 4.0:
https://www.barcelona.cat/museuhistoria/cartahistorica/. L'script baixa les dades obertes de cada època (el botó «GIS»
de la pàgina) i els noms dels edificis, i les converteix a GeoJSON.

De cada mena d'element (illes, muralla, rieres...) en fa un de sol, amb la mena a la propietat «c»: els colors els posa
src/map/recreations.ts. Els noms són punts, amb el text a la propietat «n».

Ús: recreacions.py <carpeta de sortida>
Cal: numpy, shapely"""
import json, math, os, re, sqlite3, sys, urllib.error, urllib.request
from collections import defaultdict

import numpy as np
import shapely
from shapely.geometry import box, mapping

BASE = "https://www.barcelona.cat/museuhistoria/cartahistorica"
# Les que surten a l'app. L'script també sap convertir la resta de les que té el museu d'abans de 1806: 150ac 100ac 10ac 200
# 550 1100 1500 1550 1600 1650. src/map/recreations.ts explica per què no hi són.
EPOCHS = "260 1000 1200 1250 1300 1400 1700 1750".split()
NAMES = {"10ac": "14ac"}  # al fitxer de noms, aquesta època hi surt amb un altre any
HALF_WORLD = 20037508.342789244  # mitja amplada del món en metres (EPSG:3857)

# Codi que fa servir el museu («colorindex») -> mena. Els codis que no són aquí, el museu tampoc no els dibuixa.
POLYGONS = {
    1: "mar",
    10: "mar",  # llera dels rius
    7: "banc",  # bancs de sorra davant de la costa
    23: "banc",
    12: "aiguamoll",
    13: "sorra",
    17: "sorra",  # platges i terrenys guanyats pels rius i el mar
    54: "zona",  # taques al voltant de la ciutat; el museu no explica què són
    50: "illa",
    52: "singular",
    60: "singular",
    80: "muralla",  # restes romanes
    90: "muralla",
}
LINES = {
    10: "riu",
    11: "torrent",
    14: "aqueducte",
    15: "rec",  # Rec Comtal
    16: "sequia",
    62: "cami",  # trama de Baetulo
    80: "mur",  # restes romanes
    92: "fossat",
    93: "fossat",
    105: "carrer",
    106: "cami",
    107: "cami",
}
OUTLINES = {92: "fossat", 105: "carrer"}  # polígons dels quals només es dibuixa el contorn

# El museu escriu els noms en majúscules. Aquestes paraules van en minúscula, si no són la primera.
LOWER = set(
    "a al amb d de del dels el els en fins i l la les n o per "
    "actual adossades agustines ampliació aproximat aquae casal convent cort costa decumana egipcíaques episcopal grup "
    "illes jueu lloc meridional militar muralla occidental penedides pescadors plaça portuàries septentrional suburbanes "
    "tancat veguer".split()
)
FIXES = {
    "XARXA DE CENTURIACIÓ ROMANA": None,  # no és un lloc
    "ABOLICIÓ DELS TEMPLERS (1317) PALAU MENOR (1370)": "Palau Menor (1370)",
    "BALUART DEL PORTAL NOU": "Baluard del Portal Nou",
    "CONVENT DE JUNQUERES": "Convent de Jonqueres",
    "CONVENT DE STA. CATERINA": "Convent de Santa Caterina",
    "DRASSANA CONSTRUÏDA PER PERE II": "Drassana construïda per Pere II",
    "FORUM": "Fòrum",
    "INICI CATEDRAL GÒTICA": "Inici de la catedral gòtica",
    "NULLCONVENT DE SANTA CLARA": "Convent de Santa Clara",
    "OBERTURA DEL C. NOU D'EN MASSAGUER (1442-44)": "Obertura del carrer Nou d'en Massaguer (1442-1444)",
    "OBERTURA DEL CARRER PETRITXOL (1465)": "Obertura del carrer de Petritxol (1465)",
    "PENYA DEL MORO (FINS AL S. IV A.C)": "Penya del Moro (fins al s. IV aC)",
    "PORXO DEL FORMENT (1314) PALLOLS (1387-89)": "Porxo del Forment (1314), Pallols (1387-1389)",
    "RIU BESÓS": "Riu Besòs",
}


def to_meters(lng, lat):
    """Longitud i latitud -> EPSG:3857."""
    return lng * HALF_WORLD / 180, math.asinh(math.tan(math.radians(lat))) * HALF_WORLD / math.pi


def to_lnglat(points):
    """EPSG:3857 -> longitud i latitud, amb 6 decimals (10 cm)."""
    lng, lat = points.T / HALF_WORLD * 180
    return np.round(np.stack([lng, np.degrees(np.arctan(np.sinh(np.radians(lat))))], -1), 6)


BOUNDS = box(*to_meters(1.97, 41.26), *to_meters(2.34, 41.52))  # una mica més que BCN_MAX_BOUNDS (src/config.ts)


def fetch(path):
    with urllib.request.urlopen(f"{BASE}/{path}", timeout=60) as r:
        return r.read()


def shapes(db, table):
    """Geometria i codi de cada fila d'una taula."""
    for blob, code in db.execute(f"SELECT GEOMETRY, colorindex FROM {table}"):
        if blob:
            yield shapely.make_valid(shapely.from_wkb(blob)), code


def pieces(geometry, kind):
    """Coordenades de les parts del tipus que toca (Polygon o LineString) que cauen dins dels límits del mapa."""
    for part in shapely.get_parts(shapely.get_parts(geometry.intersection(BOUNDS))):
        # Hi ha elements de mida zero, restes del dibuix original.
        if part.geom_type == kind and part.length > 0.1:
            yield mapping(shapely.transform(part, to_lnglat))["coordinates"]


def place_name(text):
    """CONVENT DE L'ENCARNACIÓ -> Convent de l'Encarnació"""
    text = re.sub(r"\s+", " ", text).strip()
    if text in FIXES:
        return FIXES[text]
    name = re.sub(r"[^\W\d_]+(·[^\W\d_]+)*", lambda w: w[0] if w[0] in LOWER else w[0].capitalize(), text.lower())
    return name[:1].upper() + name[1:]


def convert(epoch):
    db = sqlite3.connect(":memory:")
    db.deserialize(fetch(f"sqlites/{epoch}.sqlite"))
    groups = defaultdict(list)
    for geometry, code in shapes(db, "polygon"):
        if code in POLYGONS:
            groups[POLYGONS[code], "Polygon"] += pieces(geometry, "Polygon")
        elif code in OUTLINES:
            groups[OUTLINES[code], "LineString"] += pieces(geometry.boundary, "LineString")
    for geometry, code in shapes(db, "line"):
        if code in LINES:
            groups[LINES[code], "LineString"] += pieces(geometry, "LineString")
    features = [
        {
            "type": "Feature",
            "properties": {"c": name},
            "geometry": {"type": f"Multi{kind}", "coordinates": parts},
        }
        for (name, kind), parts in groups.items()
        if parts
    ]
    try:
        places = json.loads(fetch(f"vectors/singulars_{NAMES.get(epoch, epoch)}.geojson"))["features"]
    except urllib.error.HTTPError as err:
        if err.code != 404:
            raise
        places = []  # de 150 aC, 1200 i 1650 no n'hi ha
    for place in places:
        name = place_name(place["properties"]["text"] or "")
        point = shapely.Point(place["geometry"]["coordinates"][:2])
        if name and BOUNDS.contains(point):
            features.append({"type": "Feature", "properties": {"n": name}, "geometry": mapping(shapely.transform(point, to_lnglat))})
    return {"type": "FeatureCollection", "features": features}


def main(outdir):
    os.makedirs(outdir, exist_ok=True)
    for epoch in EPOCHS:
        data = convert(epoch)
        path = os.path.join(outdir, f"{epoch}.json")
        with open(path, "w") as f:
            json.dump(data, f, ensure_ascii=False, separators=(",", ":"))
        names = sum("n" in f["properties"] for f in data["features"])
        print(f"{epoch}: {os.path.getsize(path) / 1e3:.0f} kB, {names} noms", flush=True)


if __name__ == "__main__":
    main(sys.argv[1])
