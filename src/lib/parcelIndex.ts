// Índex de totes les parcel·les: referència cadastral -> requadre (per cercar i fer zoom).
import type { BBox } from "./db";

interface RawIndex {
  v: number;
  origin: [number, number];
  scale: number;
  refs: string[];
  bbox: number[];
}

let index: RawIndex | null = null;
let positions: Map<string, number> | null = null;
let loading: Promise<void> | null = null;

export function loadParcelIndex(url: string): Promise<void> {
  if (!loading) {
    loading = fetch(url)
      .then((r) => {
        if (!r.ok) throw new Error(`Índex no disponible (${r.status})`);
        return r.json() as Promise<RawIndex>;
      })
      .then((raw) => {
        index = raw;
        positions = new Map(raw.refs.map((r, i) => [r, i]));
      })
      .catch((e) => {
        loading = null; // es podrà tornar a provar més tard
        throw e;
      });
  }
  return loading;
}

export function isIndexReady() {
  return index !== null;
}

export function parcelCount() {
  return index?.refs.length ?? 0;
}

export function bboxOf(ref: string): BBox | null {
  if (!index || !positions) return null;
  const i = positions.get(ref);
  if (i === undefined) return null;
  const [x0, y0] = index.origin;
  const s = index.scale;
  const b = index.bbox;
  return [x0 + b[i * 4] / s, y0 + b[i * 4 + 1] / s, x0 + b[i * 4 + 2] / s, y0 + b[i * 4 + 3] / s];
}

/** Referències que comencen pel text donat (sense espais ni majúscules). */
export function searchRefs(query: string, limit = 20): string[] {
  if (!index) return [];
  const q = query.replace(/\s+/g, "").toUpperCase();
  if (q.length < 4) return [];
  // Les referències estan ordenades: cerca binària del primer candidat.
  const refs = index.refs;
  let lo = 0;
  let hi = refs.length;
  while (lo < hi) {
    const mid = (lo + hi) >> 1;
    if (refs[mid] < q) lo = mid + 1;
    else hi = mid;
  }
  const out: string[] = [];
  for (let i = lo; i < refs.length && out.length < limit && refs[i].startsWith(q); i++) out.push(refs[i]);
  return out;
}

export function bboxCenter(b: BBox): [number, number] {
  return [(b[0] + b[2]) / 2, (b[1] + b[3]) / 2];
}
