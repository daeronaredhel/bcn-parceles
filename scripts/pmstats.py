import sys, collections, gzip
from pmtiles.reader import Reader, MmapSource, all_tiles
for p in sys.argv[1:]:
    with open(p, 'rb') as f:
        r = Reader(MmapSource(f))
        h = r.header(); md = r.metadata()
        stats = collections.defaultdict(lambda: [0, 0, 0])
        for (z, x, y), data in all_tiles(r.get_bytes):
            s = stats[z]; s[0] += 1; s[1] += len(data); s[2] = max(s[2], len(data))
        print(p, "tile_type", h["tile_type"], "compression", h["tile_compression"], "zooms", h["min_zoom"], h["max_zoom"])
        for z in sorted(stats):
            n, tot, mx = stats[z]
            print(f"  z{z}: {n} tiles, total {tot/1e6:.2f} MB, avg {tot/n/1e3:.1f} KB, max {mx/1e3:.1f} KB")
