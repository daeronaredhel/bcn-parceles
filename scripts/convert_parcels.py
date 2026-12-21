"""Convert Barcelona municipal parcel shapefiles (EPSG:25831) to GeoJSON-seq (WGS84)
plus a compact search index. Usage: convert_parcels.py <src_dir> <out_dir>"""
import json, sys, os, collections
import shapefile
from pyproj import Transformer
from shapely.geometry import shape, mapping
from shapely.ops import transform as shp_transform

src, out = sys.argv[1], sys.argv[2]
tr = Transformer.from_crs("EPSG:25831", "EPSG:4326", always_xy=True)
def to_wgs(geom):
    g = shp_transform(lambda x, y, z=None: tr.transform(x, y), geom)
    return g

def rnd(coords, nd=7):
    if isinstance(coords, (list, tuple)) and coords and isinstance(coords[0], (int, float)):
        return [round(coords[0], nd), round(coords[1], nd)]
    return [rnd(c, nd) for c in coords]

def convert(shp_name, out_name, props_fn, index=None):
    r = shapefile.Reader(os.path.join(src, shp_name), encoding="latin1")
    fields = [f[0] for f in r.fields[1:]]
    n = 0; bad = 0
    with open(os.path.join(out, out_name), "w") as fo:
        for sr in r.iterShapeRecords():
            rec = dict(zip(fields, sr.record))
            try:
                g = shape(sr.shape.__geo_interface__)
            except Exception:
                bad += 1; continue
            if g.is_empty:
                bad += 1; continue
            if not g.is_valid:
                g = g.buffer(0)
            gw = to_wgs(g)
            props = props_fn(rec, g)
            gj = mapping(gw)
            feat = {"type": "Feature", "properties": props,
                    "geometry": {"type": gj["type"], "coordinates": rnd(gj["coordinates"])}}
            fo.write(json.dumps(feat, ensure_ascii=False, separators=(",", ":")) + "\n")
            if index is not None:
                index(props, gw)
            n += 1
    print(out_name, "features:", n, "skipped:", bad)

refs = collections.Counter()
idx = {}
def parcel_props(rec, g):
    ref = (rec.get("REF_CADAST") or "").strip()
    illa = (rec.get("CODI_ILLA") or "").strip()
    parc = (rec.get("CODI_PARC") or "").strip()
    pid = ref if ref else f"{illa}-{parc}"
    refs[pid] += 1
    return {"id": pid, "ref": ref, "illa": illa, "parc": parc,
            "dte": (rec.get("DISTRICTE") or "").strip(),
            "area": round(float(rec.get("AREA") or 0), 1)}

def parcel_index(props, gw):
    minx, miny, maxx, maxy = gw.bounds
    c = gw.representative_point()
    pid = props["id"]
    entry = [round(minx, 6), round(miny, 6), round(maxx, 6), round(maxy, 6),
             round(c.x, 6), round(c.y, 6), props["area"], props["dte"]]
    if pid in idx:   # same id in several polygons: merge the bounds
        e = idx[pid]
        entry[0] = min(e[0], entry[0]); entry[1] = min(e[1], entry[1])
        entry[2] = max(e[2], entry[2]); entry[3] = max(e[3], entry[3])
        entry[6] = round(e[6] + props["area"], 1)
    idx[pid] = entry

def block_props(rec, g):
    return {"illa": (rec.get("CODI_ILLA") or "").strip(), "dte": (rec.get("DISTRICTE") or "").strip()}

convert("0601040100_Parcel·lari_POL_v.shp", "parceles.geojsonl", parcel_props, parcel_index)
convert("0601040100_Illes_POL_v.shp", "illes.geojsonl", block_props)
dups = {k: v for k, v in refs.items() if v > 1}
print("unique parcel ids:", len(refs), "ids with >1 polygon:", len(dups), "empty ref:", sum(1 for k in refs if '-' in k))
with open(os.path.join(out, "index.json"), "w") as f:
    json.dump({"fields": ["minx", "miny", "maxx", "maxy", "cx", "cy", "area", "dte"], "parcels": idx},
              f, separators=(",", ":"))
print("index bytes:", os.path.getsize(os.path.join(out, "index.json")))
