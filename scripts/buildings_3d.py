# Prepara els volums 3D: cada part d'edifici amb la seva alçada i la referència de la parcel·la on cau.
import json, sys
import shapely
from shapely.geometry import shape, mapping
from shapely.strtree import STRtree

PARCELS = "/home/user/data/out/parceles.geojsonl"
PARTS = "/home/user/data/overture/parts.geojsonl"
BUILDINGS = "/home/user/data/overture/buildings.geojsonl"
OUT = sys.argv[1]
FLOOR_M = 3.2

ILLES = "/home/user/data/out/illes.geojsonl"
M2 = (111320 ** 2) * 0.7503  # graus² -> m² a la latitud de Barcelona (cos 41,4°)

illes = [shape(json.loads(l)["geometry"]) for l in open(ILLES)]
illes_tree = STRtree(illes)

def near_city(geom):
    return len(illes_tree.query(geom.centroid, predicate="dwithin", distance=0.0006)) > 0

refs, polys = [], []
for line in open(PARCELS):
    f = json.loads(line)
    refs.append(f["properties"]["id"])
    polys.append(shape(f["geometry"]))
tree = STRtree(polys)
print("parcel·les", len(polys))

def parcel_of(geom):
    pt = geom.point_on_surface()
    for i in tree.query(pt, predicate="within"):
        return refs[i]
    # Si el punt cau just en una vora, la parcel·la que més se superposa.
    best, area = "", 0.0
    for i in tree.query(geom, predicate="intersects"):
        a = polys[i].intersection(geom).area
        if a > area:
            best, area = refs[i], a
    return best

def heights(p):
    h = p.get("height")
    if h is None and p.get("num_floors") is not None:
        h = max(1, p["num_floors"]) * FLOOR_M
    b = p.get("min_height")
    if b is None and p.get("min_floor") is not None:
        b = p["min_floor"] * FLOOR_M
    return h, b

parts_geoms = []
for line in open(PARTS):
    f = json.loads(line)
    g = shape(f["geometry"])
    if not g.is_empty:
        parts_geoms.append(g)
parts_tree = STRtree(parts_geoms)

def covered_by_parts(geom):
    a = geom.area
    covered = sum(parts_geoms[i].intersection(geom).area for i in parts_tree.query(geom, predicate="intersects"))
    return covered > 0.5 * a

n = {"part": 0, "building": 0, "noheight": 0, "noref": 0, "skip": 0, "outside": 0, "dup": 0, "tiny": 0}
with open(OUT, "w") as out:
    def emit(geom, p, kind):
        if p.get("is_underground"):
            n["skip"] += 1
            return
        h, b = heights(p)
        props = {}
        if h is None:
            if geom.area * M2 < 50:
                n["tiny"] += 1  # elements petits sense plantes (terrats, patis coberts...)
                return
            if kind == "building" and covered_by_parts(geom):
                n["dup"] += 1  # contorn d'un edifici que ja es dibuixa amb les seves parts
                return
            n["noheight"] += 1
            h = 3.0
            props["sa"] = 1  # sense alçada coneguda
        props["h"] = round(float(h), 1)
        if b:
            props["b"] = round(float(b), 1)
        ref = parcel_of(geom)
        if not ref:
            if not near_city(geom):
                n["outside"] += 1  # fora del municipi de Barcelona
                return
            n["noref"] += 1
        props["ref"] = ref
        out.write(json.dumps({"type": "Feature", "properties": props, "geometry": mapping(geom)}, separators=(",", ":")) + "\n")
        n[kind] += 1

    for line in open(PARTS):
        f = json.loads(line)
        g = shape(f["geometry"])
        if g.is_empty or g.geom_type not in ("Polygon", "MultiPolygon"):
            continue
        emit(g, f["properties"], "part")
    for line in open(BUILDINGS):
        f = json.loads(line)
        p = f["properties"]
        if p.get("has_parts"):
            continue  # ja es dibuixen les seves parts
        g = shape(f["geometry"])
        if g.is_empty or g.geom_type not in ("Polygon", "MultiPolygon"):
            continue
        emit(g, p, "building")
print(n)
