// Accions sobre les fitxes: crear, editar, esborrar, fotos.
import { deleteNote, deletePhoto, getAllNotes, putNote, putPhoto, type ParcelNote, type Photo } from "./db";
import { bboxOf } from "./parcelIndex";
import { getState, setState, showToast } from "./store";

export async function loadNotes() {
  const all = await getAllNotes();
  setState({ notes: new Map(all.map((n) => [n.ref, n])), notesLoaded: true });
}

export function emptyNote(ref: string): ParcelNote {
  const now = new Date().toISOString();
  return { ref, title: "", notes: "", color: null, tags: [], photoIds: [], bbox: bboxOf(ref), createdAt: now, updatedAt: now };
}

/** Desa canvis en una fitxa (la crea si encara no existeix). */
export async function updateNote(ref: string, patch: Partial<Omit<ParcelNote, "ref" | "createdAt">>) {
  const current = getState().notes.get(ref) ?? emptyNote(ref);
  const next: ParcelNote = {
    ...current,
    ...patch,
    bbox: current.bbox ?? bboxOf(ref),
    updatedAt: new Date().toISOString(),
  };
  const notes = new Map(getState().notes);
  notes.set(ref, next);
  setState({ notes });
  try {
    await putNote(next);
  } catch (e) {
    console.error(e);
    showToast("No s'ha pogut desar la fitxa. Comprova l'espai lliure del mòbil.");
  }
  void askPersistentStorage();
}

export async function removeNote(ref: string) {
  const notes = new Map(getState().notes);
  notes.delete(ref);
  setState({ notes });
  await deleteNote(ref);
}

export async function addPhoto(ref: string, photo: Omit<Photo, "ref">) {
  await putPhoto({ ...photo, ref });
  const current = getState().notes.get(ref) ?? emptyNote(ref);
  await updateNote(ref, { photoIds: [...current.photoIds, photo.id] });
}

export async function removePhoto(ref: string, photoId: string) {
  const current = getState().notes.get(ref);
  if (current) await updateNote(ref, { photoIds: current.photoIds.filter((p) => p !== photoId) });
  await deletePhoto(photoId);
}

/** Canvia el nom d'una etiqueta a totes les fitxes (o l'esborra si newName és buit). */
export async function renameTag(oldName: string, newName: string) {
  const target = newName.trim();
  for (const n of getState().notes.values()) {
    if (!n.tags.includes(oldName)) continue;
    const tags = n.tags.filter((t) => t !== oldName);
    if (target && !tags.includes(target)) tags.push(target);
    await updateNote(n.ref, { tags });
  }
  const f = getState().filter;
  if (f.tags.includes(oldName)) {
    const tags = f.tags.filter((t) => t !== oldName);
    if (target && !tags.includes(target)) tags.push(target);
    setState({ filter: { ...f, tags } });
  }
}

let persistAsked = false;
/** Demana al navegador que no esborri mai les dades de l'app per alliberar espai. */
export async function askPersistentStorage(): Promise<boolean> {
  if (!navigator.storage?.persist) return false;
  if (await navigator.storage.persisted()) return true;
  if (persistAsked) return false;
  persistAsked = true;
  return navigator.storage.persist();
}

export function noteIsEmpty(n: ParcelNote) {
  return !n.title.trim() && !n.notes.trim() && !n.color && n.tags.length === 0 && n.photoIds.length === 0;
}
