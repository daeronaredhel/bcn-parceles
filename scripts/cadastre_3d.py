# Volums 3D a partir del Cadastre: cada part d'edifici amb el seu nombre de plantes.
#
# Font: servei INSPIRE d'edificis de la Direcció General del Cadastre, fitxer del municipi de Barcelona
#   https://www.catastro.hacienda.gob.es/INSPIRE/Buildings/08/08900-BARCELONA/A.ES.SDGC.BU.08900.zip
#
# Ús: python3 cadastre_3d.py A.ES.SDGC.BU.08900.zip sortida.geojsonl
#
# - Alçada aproximada: 3 m per planta sobre rasant i 1 m més per a la planta baixa.
# - Cada part es lliga a la parcel·la de l'app per la referència cadastral (els 14 primers caràcters de
#   l'identificador) o, si l'app no té aquella referència, per la parcel·la on cau.
# - Les parts només sota rasant (aparcaments soterrats...) no es dibuixen.
# - Edificis singulars: el Cadastre compta plantes, i una església, una torre de pisos alts o un mercat
#   en tenen poques tot i ser molt alts. Si OpenStreetMap en té l'alçada mesurada (etiqueta height) i és
#   clarament més alta, aquells volums d'OpenStreetMap substitueixen les parts del Cadastre que tapen.
# - Edificis nous: el Cadastre tarda a registrar les obres acabades. Si una parcel·la no té cap part al
#   Cadastre però OpenStreetMap / Overture hi té edificis amb plantes o alçada coneguda, es fan servir.
# - Errors evidents: una part petita amb moltes més plantes que la resta de la parcel·la (100 plantes en un
#   magatzem de 5) pren les plantes que en sap OpenStreetMap o, si no en sap res, les de la resta.
import collections
import json
import re
import sys
import zipfile

import shapely
import shapely.prepared
from lxml import etree
from pyproj import Transformer
from shapely.geometry import MultiPolygon, Polygon, mapping, shape
from shapely.strtree import STRtree

PARCELS = "/home/user/data/out/parceles.geojsonl"
OSM_PARTS = "/home/user/data/overture/parts.geojsonl"
OSM_BUILDINGS = "/home/user/data/overture/buildings.geojsonl"
# Terme municipal de Barcelona (ICGC, divisions administratives 1:5000, WFS a geoserveis.icgc.cat).
MUNICIPI = "/home/user/data/bcn-municipi.geojson"

FLOOR_M = 3.0  # alçada d'una planta
GROUND_EXTRA_M = 1.0  # la planta baixa sol ser més alta
LANDMARK_MIN_GAIN_M = 10.0  # OpenStreetMap ha de superar el Cadastre almenys en això...
LANDMARK_MIN_RATIO = 1.2  # ...i en aquesta proporció
# Una part amb almenys tantes plantes, el triple que la resta de la parcel·la i menys d'aquesta superfície
# és un error del Cadastre.
SUSPECT_MIN_FLOORS = 20
SUSPECT_RATIO = 3
SUSPECT_MAX_AREA_M2 = 200
# Les parts més petites (caixes d'escala, celoberts...) només es dibuixen de prop (zoom 16): de lluny no es
# veuen i alentirien el mòbil.
SMALL_PART_M2 = 30
M2 = (111320**2) * 0.7503  # graus² → m² a la latitud de Barcelona


def height_of(floors: int) -> float:
    return round(FLOOR_M * floors + GROUND_EXTRA_M, 1)


def local(tag) -> str:
    return tag.rsplit("}", 1)[-1] if isinstance(tag, str) else ""


_transformers: dict[int, Transformer] = {}


def transformer(epsg: int) -> Transformer:
    if epsg not in _transformers:
        _transformers[epsg] = Transformer.from_crs(epsg, 4326, always_xy=True)
    return _transformers[epsg]


def epsg_of(el, default=25831) -> int:
    for d in el.iter():
        srs = d.get("srsName")
        if srs:
            m = re.search(r"(\d{4,5})\s*$", srs)
            if m:
                return int(m.group(1))
    return default


def ring_coords(container, t: Transformer):
    """Coordenades d'un anell (gml:posList o una llista de gml:pos) en graus."""
    vals = []
    dim = 2
    for d in container.iter():
        name = local(d.tag)
        if name == "posList":
            dim = int(d.get("srsDimension") or 2)
            vals = d.text.split()
            break
        if name == "pos":
            vals.extend(d.text.split()[:2])
    if not vals:
        return None
    xs = [float(v) for v in vals[0::dim]]
    ys = [float(v) for v in vals[1::dim]]
    lon, lat = t.transform(xs, ys)
    return [(round(x, 7), round(y, 7)) for x, y in zip(lon, lat)]


def geometry_of(el):
    """Polígons (amb forats) d'un element INSPIRE, en graus. None si no en té."""
    t = transformer(epsg_of(el))
    polys = []
    for patch in el.iter():
        if local(patch.tag) not in ("PolygonPatch", "Polygon"):
            continue
        ext, holes = None, []
        for child in patch:
            kind = local(child.tag)
            if kind not in ("exterior", "interior"):
                continue
            r = ring_coords(child, t)
            if not r or len(r) < 4:
                continue
            if kind == "exterior":
                ext = r
            else:
                holes.append(r)
        if ext:
            p = Polygon(ext, holes)
            if not p.is_valid:
                p = shapely.make_valid(p)
                p = MultiPolygon([g for g in getattr(p, "geoms", [p]) if g.geom_type == "Polygon"]) if p.geom_type != "Polygon" else p
            if not p.is_empty:
                polys.append(p)
    if not polys:
        return None
    if len(polys) == 1:
        return polys[0]
    flat = []
    for p in polys:
        flat.extend(p.geoms if p.geom_type == "MultiPolygon" else [p])
    return MultiPolygon(flat)


def child_text(el, name):
    for d in el.iter():
        if local(d.tag) == name:
            if d.get("{http://www.w3.org/2001/XMLSchema-instance}nil") == "true":
                return None
            return (d.text or "").strip() or None
    return None


def to_int(s):
    try:
        return int(float(s))
    except (TypeError, ValueError):
        return None


def ref_of(gml_id: str) -> str:
    local_id = gml_id.split("ES.SDGC.BU.", 1)[-1]
    return local_id.split("_", 1)[0][:14]


def members(zf: zipfile.ZipFile, suffix: str, wanted: str):
    """Recorre els elements `wanted` (BuildingPart, Building) d'un GML del zip sense carregar-lo sencer."""
    names = [n for n in zf.namelist() if n.lower().endswith(suffix)]
    if not names:
        raise SystemExit(f"No hi ha cap fitxer *{suffix} al zip: {zf.namelist()}")
    with zf.open(names[0]) as fh:
        for _, el in etree.iterparse(fh, events=("end",), tag=f"{{*}}{wanted}", huge_tree=True):
            yield el
            el.clear(keep_tail=False)
            parent = el.getparent()
            if parent is not None:
                while el.getprevious() is not None:
                    del parent[0]
                # L'element <member> que el conté també es buida.
                grand = parent.getparent()
                if grand is not None:
                    while parent.getprevious() is not None:
                        del grand[0]


def main(zip_path: str, out_path: str):
    n = collections.Counter()

    # Parcel·les de l'app.
    refs, polys = [], []
    for line in open(PARCELS):
        f = json.loads(line)
        refs.append(f["properties"]["id"])
        polys.append(shape(f["geometry"]))
    ref_set = set(refs)
    tree = STRtree(polys)
    municipi = shapely.prepared.prep(shape(json.load(open(MUNICIPI))["geometry"]))
    print("parcel·les de l'app:", len(refs))

    def parcel_of(geom) -> str:
        pt = geom.point_on_surface()
        for i in tree.query(pt, predicate="within"):
            return refs[i]
        best, area = "", 0.0
        for i in tree.query(geom, predicate="intersects"):
            a = polys[i].intersection(geom).area
            if a > area:
                best, area = refs[i], a
        return best

    def in_barcelona(geom) -> bool:
        return municipi.contains(geom.representative_point())

    zf = zipfile.ZipFile(zip_path)
    print("fitxers del zip:", zf.namelist())

    # Nombre d'edificis del fitxer: serveix per comprovar que és complet (Barcelona en té uns 70.000).
    print("edificis del Cadastre:", sum(1 for _ in members(zf, "building.gml", "Building")))

    # Parts d'edifici del Cadastre.
    cad = []  # (geom, floors, ref)
    for el in members(zf, "buildingpart.gml", "BuildingPart"):
        n["parts"] += 1
        gid = el.get("{http://www.opengis.net/gml/3.2}id") or el.get("{http://www.opengis.net/gml}id") or ""
        floors = to_int(child_text(el, "numberOfFloorsAboveGround"))
        if not floors or floors <= 0:
            n["només sota rasant o sense plantes"] += 1
            continue
        geom = geometry_of(el)
        if geom is None or geom.is_empty:
            n["sense geometria"] += 1
            continue
        ref = ref_of(gid)
        if ref not in ref_set:
            ref = parcel_of(geom)
            n["referència no trobada (per posició)" if ref else "fora de les parcel·les"] += 1
        cad.append((geom, floors, ref))
    print("parts del Cadastre amb plantes:", len(cad))

    # Volums d'OpenStreetMap amb alçada mesurada (edificis singulars).
    osm_parts, osm_by_building = [], collections.defaultdict(list)
    others = []  # edificis amb alçada coneguda per a les parcel·les que el Cadastre deixa buides
    for path, kind in ((OSM_PARTS, "part"), (OSM_BUILDINGS, "building")):
        for line in open(path):
            f = json.loads(line)
            p = f["properties"]
            if p.get("is_underground"):
                continue
            osm_only = p.get("src") == ["OpenStreetMap"]
            if kind == "building" and p.get("has_parts"):
                continue
            g = shape(f["geometry"])
            if g.is_empty or g.geom_type not in ("Polygon", "MultiPolygon"):
                continue
            h = p.get("height")
            explicit = h is not None
            if h is None and p.get("num_floors"):
                h = height_of(int(p["num_floors"]))
            if h is None:
                continue
            b = p.get("min_height")
            if b is None and p.get("min_floor"):
                b = FLOOR_M * p["min_floor"] + GROUND_EXTRA_M
            item = {
                "geom": g,
                "h": float(h),
                "b": float(b or 0),
                "explicit": explicit,
                "floors": p.get("num_floors"),
                "src": tuple(p.get("src") or ()),
            }
            others.append(item)
            if not osm_only:
                continue  # per als edificis singulars només compta l'alçada mesurada a OpenStreetMap
            if kind == "part" and p.get("building_id"):
                osm_by_building[p["building_id"]].append(item)
                item["building"] = p["building_id"]
            osm_parts.append(item)
    landmarks = [o for o in osm_parts if o["explicit"]]
    print("volums d'OpenStreetMap amb alçada mesurada:", len(landmarks))

    # Errors evidents del Cadastre: una part petita amb moltes més plantes que la resta de la parcel·la.
    by_ref = collections.defaultdict(list)
    for i, c in enumerate(cad):
        by_ref[c[2]].append(i)
    with_floors = [o for o in others if o["floors"]]
    floors_tree = STRtree([o["geom"] for o in with_floors])
    fixed = []
    for idx in by_ref.values():
        for i in idx:
            geom, floors, ref = cad[i]
            rest = max((cad[j][1] for j in idx if j != i), default=None)
            if rest is None or floors < SUSPECT_MIN_FLOORS or floors < SUSPECT_RATIO * rest:
                continue
            if geom.area * M2 >= SUSPECT_MAX_AREA_M2:
                continue
            osm = [
                int(with_floors[k]["floors"])
                for k in floors_tree.query(geom, predicate="intersects")
                if with_floors[k]["geom"].intersection(geom).area > 0.5 * geom.area
            ]
            new = max(osm) if osm else rest
            cad[i] = (geom, new, ref)
            fixed.append((ref, floors, new, "OpenStreetMap" if osm else "resta de la parcel·la"))
    print("parts amb un nombre de plantes impossible:", fixed)

    # Cada edifici d'OpenStreetMap amb alguna alçada mesurada, amb totes les seves parts.
    groups: dict = {}
    for o in landmarks:
        key = o.get("building") or id(o)
        if key not in groups:
            groups[key] = osm_by_building[o["building"]] if o.get("building") else [o]

    cad_tree = STRtree([c[0] for c in cad])
    replaced = set()  # índexs de parts del Cadastre substituïdes
    extra = []  # volums d'OpenStreetMap que s'afegeixen
    landmark_list = []
    for group in groups.values():
        union = shapely.union_all([x["geom"] for x in group])
        if not in_barcelona(union):
            n["singulars fora de Barcelona (no es dibuixen)"] += 1
            continue
        h_osm = max(x["h"] for x in group if x["explicit"])
        under = [
            i
            for i in cad_tree.query(union, predicate="intersects")
            if cad[i][0].intersection(union).area > 0.3 * min(cad[i][0].area, union.area)
        ]
        h_cad = max((height_of(cad[i][1]) for i in under), default=0.0)
        if h_osm < h_cad + LANDMARK_MIN_GAIN_M or h_osm < LANDMARK_MIN_RATIO * h_cad:
            continue  # el Cadastre ja ho descriu prou bé
        # Els volums d'OpenStreetMap substitueixen les parts del Cadastre que tapen.
        for i in cad_tree.query(union, predicate="intersects"):
            if cad[i][0].intersection(union).area > 0.5 * cad[i][0].area:
                replaced.add(i)
        extra.extend(group)
        c = union.centroid
        landmark_list.append((round(h_osm), h_cad, len(group), round(c.x, 5), round(c.y, 5)))
    print("edificis singulars amb l'alçada d'OpenStreetMap:", len(landmark_list), "· parts del Cadastre substituïdes:", len(replaced))

    # Parcel·les sense cap part del Cadastre (ni cap edifici singular): edificis nous d'OpenStreetMap / Overture.
    extra_refs = [parcel_of(o["geom"]) for o in extra]
    covered = {cad[i][2] for i in range(len(cad)) if i not in replaced} | set(extra_refs)
    pairs = [(r, poly) for r, poly in zip(refs, polys) if r not in covered]
    empty = [r for r, _ in pairs]
    empty_polys = [poly for _, poly in pairs]
    empty_tree = STRtree(empty_polys)
    extra_ids = {id(o) for o in extra}
    fill = []  # (geom, item, ref)
    for o in others:
        if id(o) in extra_ids:
            continue
        g = o["geom"]
        if g.area * M2 < 40:
            continue
        for i in empty_tree.query(g.representative_point(), predicate="within"):
            if empty_polys[i].intersection(g).area >= 0.6 * g.area:
                fill.append((g, o, empty[i]))
            break
    print("parcel·les sense res al Cadastre:", len(set(empty)), "· amb edificis d'OpenStreetMap / Overture:", len({f[2] for f in fill}))
    print("origen d'aquests volums:", collections.Counter(f[1]["src"] for f in fill).most_common())

    with open(out_path, "w") as out:

        def emit(geom, props):
            feature = {"type": "Feature", "properties": props, "geometry": mapping(geom)}
            if geom.area * M2 < SMALL_PART_M2:
                feature["tippecanoe"] = {"minzoom": 16}
            out.write(json.dumps(feature, separators=(",", ":")) + "\n")

        floors_hist = collections.Counter()
        parcels_done = set()
        for i, (geom, floors, ref) in enumerate(cad):
            if i in replaced:
                continue
            emit(geom, {"h": height_of(floors), "f": floors, "ref": ref})
            floors_hist[min(floors, 20)] += 1
            parcels_done.add(ref)
            n["volums del Cadastre"] += 1
        for o, ref in zip(extra, extra_refs):
            props = {"h": round(o["h"], 1), "ref": ref}
            if o["b"]:
                props["b"] = round(o["b"], 1)
            if o.get("floors"):
                props["f"] = int(o["floors"])
            emit(o["geom"], props)
            parcels_done.add(ref)
            n["volums d'OpenStreetMap (singulars)"] += 1
        for g, o, ref in fill:
            props = {"h": round(o["h"], 1), "ref": ref}
            if o["b"]:
                props["b"] = round(o["b"], 1)
            if o.get("floors"):
                props["f"] = int(o["floors"])
            emit(g, props)
            parcels_done.add(ref)
            n["volums d'OpenStreetMap / Overture (parcel·les sense res al Cadastre)"] += 1

    print(dict(n))
    print("parcel·les amb volum:", len(parcels_done & ref_set), "de", len(ref_set))
    print("plantes → parts:", sorted(floors_hist.items()))
    print("singulars (alçada OSM, alçada Cadastre, volums, lon, lat):", sorted(landmark_list, reverse=True)[:30])


if __name__ == "__main__":
    main(sys.argv[1], sys.argv[2])
