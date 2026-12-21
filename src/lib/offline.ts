// Descàrrega dels mapes per fer servir l'app sense connexió.
// Els fitxers es guarden a la memòria cau del navegador ("Cache Storage") i el service worker
// els serveix des d'allà quan el mapa els demana.
import { DATA_FILES, OFFLINE_KEYS, dataUrl, type DataKey } from "../config";

export const PACKS_CACHE = "bcn-paquets";

export interface OfflineStatus {
  /** Tots els fitxers actuals són al mòbil. */
  complete: boolean;
  /** Hi ha alguna versió antiga al mòbil però no l'actual. */
  outdated: boolean;
  bytesTotal: number;
  bytesMissing: number;
  /** Fitxers que el mapa ha de fer servir ara (l'actual, o una versió antiga si és l'única al mòbil). */
  resolved: Record<DataKey, string | null>;
}

function fileNameOf(url: string): string {
  const path = new URL(url).pathname;
  return decodeURIComponent(path.slice(path.lastIndexOf("/") + 1));
}

async function openCache(): Promise<Cache | null> {
  if (typeof caches === "undefined") return null;
  try {
    return await caches.open(PACKS_CACHE);
  } catch {
    return null;
  }
}

/** Noms dels fitxers de dades que ja són al mòbil. */
async function cachedFiles(): Promise<string[]> {
  const cache = await openCache();
  if (!cache) return [];
  const keys = await cache.keys();
  return keys.map((r) => fileNameOf(r.url));
}

export async function getOfflineStatus(): Promise<OfflineStatus> {
  const cached = await cachedFiles();
  const resolved = {} as Record<DataKey, string | null>;
  let bytesTotal = 0;
  let bytesMissing = 0;
  let outdated = false;
  for (const key of Object.keys(DATA_FILES) as DataKey[]) {
    const def = DATA_FILES[key];
    const current: string | null = def.file;
    const olds = cached.filter((f) => f !== current && def.pattern.test(f)).sort();
    const haveCurrent = current !== null && cached.includes(current);
    if (OFFLINE_KEYS.includes(key) && current) {
      bytesTotal += def.bytes;
      if (!haveCurrent) {
        bytesMissing += def.bytes;
        if (olds.length) outdated = true;
      }
    }
    // Si no tenim l'actual però sí una d'antiga, fem servir l'antiga (funciona sense connexió).
    resolved[key] = haveCurrent ? current : olds.length ? olds[olds.length - 1] : current;
  }
  return { complete: bytesMissing === 0, outdated, bytesTotal, bytesMissing, resolved };
}

export interface Progress {
  loaded: number;
  total: number;
}

let running: Promise<void> | null = null;

/**
 * Descarrega els fitxers que falten. `onProgress` rep els bytes descarregats del total.
 * Si es crida dues vegades, la segona espera la primera.
 */
export function downloadOfflineData(onProgress: (p: Progress) => void, signal?: AbortSignal): Promise<void> {
  if (!running) {
    running = doDownload(onProgress, signal).finally(() => {
      running = null;
    });
  }
  return running;
}

export function isDownloading() {
  return running !== null;
}

async function doDownload(onProgress: (p: Progress) => void, signal?: AbortSignal) {
  const cache = await openCache();
  if (!cache) throw new Error("Aquest navegador no permet guardar mapes sense connexió.");
  const cached = await cachedFiles();
  const todo = OFFLINE_KEYS.map((k) => DATA_FILES[k]).filter(
    (d): d is typeof d & { file: string } => d.file !== null && !cached.includes(d.file),
  );
  const total = todo.reduce((s, d) => s + d.bytes, 0);
  let done = 0;
  onProgress({ loaded: 0, total });
  for (const def of todo) {
    const url = dataUrl(def.file);
    const resp = await fetch(url, { cache: "no-store", signal });
    if (!resp.ok || !resp.body) throw new Error(`No s'ha pogut baixar ${def.file} (${resp.status})`);
    let loaded = 0;
    const counter = new TransformStream<Uint8Array, Uint8Array>({
      transform(chunk, ctl) {
        loaded += chunk.byteLength;
        onProgress({ loaded: done + loaded, total });
        ctl.enqueue(chunk);
      },
    });
    const body = resp.body.pipeThrough(counter);
    // Es guarda sense ETag: així les peticions parcials (Range) servides des de la memòria
    // no topen amb les de la xarxa.
    const headers = new Headers({ "Content-Type": resp.headers.get("Content-Type") ?? "application/octet-stream" });
    await cache.put(url, new Response(body, { status: 200, headers }));
    // Comprovació: el fitxer guardat ha de tenir la mida esperada.
    if (loaded !== def.bytes) {
      await cache.delete(url);
      throw new Error(`La descàrrega de ${def.file} ha quedat incompleta. Torna-ho a provar.`);
    }
    done += def.bytes;
    onProgress({ loaded: done, total });
  }
  await removeObsoleteFiles();
}

/** Esborra les versions antigues que ja no calen. */
export async function removeObsoleteFiles() {
  const cache = await openCache();
  if (!cache) return;
  const current = new Set(Object.values(DATA_FILES).map((d) => d.file as string | null));
  for (const req of await cache.keys()) {
    if (!current.has(fileNameOf(req.url))) await cache.delete(req);
  }
}

/** Esborra tots els mapes descarregats (les fitxes no es toquen). */
export async function deleteOfflineData() {
  if (typeof caches === "undefined") return;
  await caches.delete(PACKS_CACHE);
}

export function formatBytes(n: number): string {
  if (n < 1024 * 1024) return `${Math.max(1, Math.round(n / 1024))} kB`;
  const mb = n / (1024 * 1024);
  return `${mb < 10 ? mb.toFixed(1).replace(".", ",") : Math.round(mb)} MB`;
}
