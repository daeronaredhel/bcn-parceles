# Descarrega edificis i parts d'edifici d'Overture (dades d'OpenStreetMap i altres) per a Barcelona.
import json, sys, time
import pyarrow as pa
import shapely
from overturemaps.core import record_batch_reader

RELEASE = "2026-12-16.0"
BBOX = (2.05, 41.31, 2.23, 41.47)
typ = sys.argv[1]  # building | building_part
out = sys.argv[2]
t0 = time.time()
reader = record_batch_reader(typ, bbox=BBOX, release=RELEASE, stac=False)
cols_keep = ["id", "height", "num_floors", "min_height", "min_floor", "building_id", "class", "subtype", "has_parts", "is_underground", "num_floors_underground"]
n = 0
with open(out, "w") as f:
    for batch in reader:
        tbl = pa.Table.from_batches([batch])
        names = tbl.column_names
        geoms = shapely.from_wkb(tbl.column("geometry").to_pylist())
        data = {c: tbl.column(c).to_pylist() for c in cols_keep if c in names}
        srcs = tbl.column("sources").to_pylist() if "sources" in names else [None] * len(geoms)
        for i, g in enumerate(geoms):
            props = {c: data[c][i] for c in data if data[c][i] is not None}
            if srcs[i]:
                props["src"] = sorted({s.get("dataset") for s in srcs[i] if s and s.get("dataset")})
            f.write(json.dumps({"type": "Feature", "properties": props, "geometry": shapely.geometry.mapping(g)}, separators=(",", ":")) + "\n")
            n += 1
        print(f"{typ}: {n} features, {time.time()-t0:.0f}s", flush=True)
print("done", typ, n, f"{time.time()-t0:.0f}s")
