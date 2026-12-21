import json, sys, gzip
src, dst = sys.argv[1], sys.argv[2]
d = json.load(open(src))["parcels"]
X0, Y0, S = 2.0, 41.25, 1e5   # integer units of 1e-5 degrees (~1 m)
refs = sorted(d)
b = []
for r in refs:
    minx, miny, maxx, maxy = d[r][:4]
    b += [round((minx - X0) * S), round((miny - Y0) * S), round((maxx - X0) * S), round((maxy - Y0) * S)]
out = {"v": 1, "origin": [X0, Y0], "scale": S, "refs": refs, "bbox": b}
s = json.dumps(out, separators=(",", ":"))
open(dst, "w").write(s)
print("refs", len(refs), "raw", len(s), "gz", len(gzip.compress(s.encode())))
