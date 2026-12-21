// Emmagatzematge local (IndexedDB): les fitxes de parcel·la i les fotos.
// Res d'això surt del mòbil, excepte quan l'usuari exporta una còpia de seguretat.
import { openDB, type DBSchema, type IDBPDatabase } from "idb";

export type BBox = [number, number, number, number];

export interface ParcelNote {
  /** Referència cadastral (14 caràcters); és la clau que enllaça la fitxa amb el mapa. */
  ref: string;
  title: string;
  notes: string;
  /** Color triat (#rrggbb) o null si no n'hi ha. */
  color: string | null;
  tags: string[];
  photoIds: string[];
  bbox: BBox | null;
  createdAt: string;
  updatedAt: string;
}

export interface Photo {
  id: string;
  ref: string;
  blob: Blob;
  width: number;
  height: number;
  createdAt: string;
}

interface Schema extends DBSchema {
  parcels: { key: string; value: ParcelNote; indexes: { "by-updated": string } };
  photos: { key: string; value: Photo; indexes: { "by-ref": string } };
  meta: { key: string; value: unknown };
}

let dbPromise: Promise<IDBPDatabase<Schema>> | null = null;

function db() {
  if (!dbPromise) {
    dbPromise = openDB<Schema>("bcn-parceles", 1, {
      upgrade(d) {
        const parcels = d.createObjectStore("parcels", { keyPath: "ref" });
        parcels.createIndex("by-updated", "updatedAt");
        const photos = d.createObjectStore("photos", { keyPath: "id" });
        photos.createIndex("by-ref", "ref");
        d.createObjectStore("meta");
      },
    });
  }
  return dbPromise;
}

export async function getAllNotes(): Promise<ParcelNote[]> {
  return (await db()).getAll("parcels");
}

export async function putNote(note: ParcelNote): Promise<void> {
  await (await db()).put("parcels", note);
}

/** Esborra la fitxa i totes les seves fotos. */
export async function deleteNote(ref: string): Promise<void> {
  const d = await db();
  const tx = d.transaction(["parcels", "photos"], "readwrite");
  const photoKeys = await tx.objectStore("photos").index("by-ref").getAllKeys(ref);
  await Promise.all([
    tx.objectStore("parcels").delete(ref),
    ...photoKeys.map((k) => tx.objectStore("photos").delete(k)),
  ]);
  await tx.done;
}

export async function putPhoto(photo: Photo): Promise<void> {
  await (await db()).put("photos", photo);
}

export async function getPhoto(id: string): Promise<Photo | undefined> {
  return (await db()).get("photos", id);
}

export async function deletePhoto(id: string): Promise<void> {
  await (await db()).delete("photos", id);
}

export async function getAllPhotos(): Promise<Photo[]> {
  return (await db()).getAll("photos");
}

/** Substitueix o combina dades importades d'una còpia de seguretat. */
export async function importData(
  notes: ParcelNote[],
  photos: Photo[],
  mode: "replace" | "merge",
): Promise<{ notes: number; photos: number }> {
  const d = await db();
  const tx = d.transaction(["parcels", "photos"], "readwrite");
  const parcelsStore = tx.objectStore("parcels");
  const photosStore = tx.objectStore("photos");
  if (mode === "replace") {
    await parcelsStore.clear();
    await photosStore.clear();
  }
  let nNotes = 0;
  const keptRefs = new Set<string>();
  for (const n of notes) {
    if (mode === "merge") {
      const existing = await parcelsStore.get(n.ref);
      if (existing && existing.updatedAt > n.updatedAt) {
        // La fitxa del mòbil és més nova: hi afegim només les fotos que falten.
        const photoIds = Array.from(new Set([...existing.photoIds, ...n.photoIds]));
        await parcelsStore.put({ ...existing, photoIds });
        keptRefs.add(n.ref);
        nNotes++;
        continue;
      }
    }
    await parcelsStore.put(n);
    keptRefs.add(n.ref);
    nNotes++;
  }
  let nPhotos = 0;
  for (const p of photos) {
    if (!keptRefs.has(p.ref) && mode === "replace") continue;
    await photosStore.put(p);
    nPhotos++;
  }
  await tx.done;
  return { notes: nNotes, photos: nPhotos };
}

export async function getMeta<T>(key: string): Promise<T | undefined> {
  return (await (await db()).get("meta", key)) as T | undefined;
}

export async function setMeta(key: string, value: unknown): Promise<void> {
  await (await db()).put("meta", value, key);
}
