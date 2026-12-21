// Còpia de seguretat: totes les fitxes i fotos en un sol fitxer .zip.
import { strToU8, strFromU8, unzip, zip, type Zippable } from "fflate";
import { getAllNotes, getAllPhotos, importData, setMeta, type ParcelNote, type Photo } from "./db";
import { loadNotes } from "./notes";

const FORMAT = "bcn-parceles";

interface PhotoMeta {
  id: string;
  ref: string;
  width: number;
  height: number;
  createdAt: string;
  type: string;
  file: string;
}

function zipAsync(files: Zippable): Promise<Uint8Array> {
  return new Promise((resolve, reject) => zip(files, { level: 0 }, (err, data) => (err ? reject(err) : resolve(data))));
}

function unzipAsync(data: Uint8Array): Promise<Record<string, Uint8Array>> {
  return new Promise((resolve, reject) => unzip(data, (err, files) => (err ? reject(err) : resolve(files))));
}

function today() {
  const d = new Date();
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

export async function createBackup(): Promise<{ file: File; notes: number; photos: number }> {
  const [notes, photos] = await Promise.all([getAllNotes(), getAllPhotos()]);
  const files: Zippable = {};
  const meta: PhotoMeta[] = [];
  for (const p of photos) {
    const ext = p.blob.type === "image/png" ? "png" : "jpg";
    const name = `fotos/${p.id}.${ext}`;
    files[name] = new Uint8Array(await p.blob.arrayBuffer());
    meta.push({ id: p.id, ref: p.ref, width: p.width, height: p.height, createdAt: p.createdAt, type: p.blob.type || "image/jpeg", file: name });
  }
  files["fitxes.json"] = strToU8(
    JSON.stringify({ format: FORMAT, version: 1, exportedAt: new Date().toISOString(), notes, photos: meta }, null, 1),
  );
  const data = await zipAsync(files);
  const file = new File([data as BlobPart], `parceles-bcn-copia-${today()}.zip`, { type: "application/zip" });
  return { file, notes: notes.length, photos: photos.length };
}

/** Comparteix la còpia (Android obre el menú per desar-la a Drive, enviar-la, etc.) o la descarrega. */
export async function saveBackup(file: File): Promise<"shared" | "downloaded"> {
  const shareData = { files: [file], title: file.name };
  if (navigator.canShare?.(shareData)) {
    try {
      await navigator.share(shareData);
      await setMeta("lastBackup", new Date().toISOString());
      return "shared";
    } catch (e) {
      if ((e as DOMException)?.name === "AbortError") throw e;
      // Si compartir falla, es descarrega.
    }
  }
  const url = URL.createObjectURL(file);
  const a = document.createElement("a");
  a.href = url;
  a.download = file.name;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 60_000);
  await setMeta("lastBackup", new Date().toISOString());
  return "downloaded";
}

export interface BackupContents {
  notes: ParcelNote[];
  photos: Photo[];
  exportedAt: string | null;
}

export async function readBackup(file: Blob): Promise<BackupContents> {
  const files = await unzipAsync(new Uint8Array(await file.arrayBuffer()));
  const json = files["fitxes.json"];
  if (!json) throw new Error("Aquest fitxer no és una còpia de seguretat de l'app.");
  const data = JSON.parse(strFromU8(json)) as {
    format?: string;
    exportedAt?: string;
    notes?: ParcelNote[];
    photos?: PhotoMeta[];
  };
  if (data.format !== FORMAT || !Array.isArray(data.notes)) {
    throw new Error("Aquest fitxer no és una còpia de seguretat de l'app.");
  }
  const photos: Photo[] = [];
  for (const m of data.photos ?? []) {
    const bytes = files[m.file];
    if (!bytes) continue;
    photos.push({
      id: m.id,
      ref: m.ref,
      width: m.width,
      height: m.height,
      createdAt: m.createdAt,
      blob: new Blob([bytes as BlobPart], { type: m.type || "image/jpeg" }),
    });
  }
  const notes = data.notes.filter((n) => typeof n?.ref === "string").map(sanitizeNote);
  return { notes, photos, exportedAt: data.exportedAt ?? null };
}

function sanitizeNote(n: ParcelNote): ParcelNote {
  const now = new Date().toISOString();
  return {
    ref: n.ref,
    title: typeof n.title === "string" ? n.title : "",
    notes: typeof n.notes === "string" ? n.notes : "",
    color: typeof n.color === "string" && /^#[0-9a-f]{6}$/i.test(n.color) ? n.color : null,
    tags: Array.isArray(n.tags) ? n.tags.filter((t) => typeof t === "string" && t.trim()) : [],
    photoIds: Array.isArray(n.photoIds) ? n.photoIds.filter((p) => typeof p === "string") : [],
    bbox: Array.isArray(n.bbox) && n.bbox.length === 4 ? n.bbox : null,
    createdAt: typeof n.createdAt === "string" ? n.createdAt : now,
    updatedAt: typeof n.updatedAt === "string" ? n.updatedAt : now,
  };
}

export async function restoreBackup(contents: BackupContents, mode: "replace" | "merge") {
  const result = await importData(contents.notes, contents.photos, mode);
  await loadNotes();
  return result;
}
