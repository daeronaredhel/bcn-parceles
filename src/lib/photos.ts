// Fotos: es redueixen abans de guardar-les perquè no omplin el mòbil.
import type { Photo } from "./db";

const MAX_SIDE = 1600;
const QUALITY = 0.82;

export function newId(): string {
  if (typeof crypto !== "undefined" && "randomUUID" in crypto) return crypto.randomUUID();
  return `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
}

/** Redueix una imatge a 1600 px pel costat llarg i la desa en JPEG. */
export async function compressImage(file: Blob): Promise<Omit<Photo, "ref">> {
  const bitmap = await createImageBitmap(file, { imageOrientation: "from-image" });
  const scale = Math.min(1, MAX_SIDE / Math.max(bitmap.width, bitmap.height));
  const width = Math.max(1, Math.round(bitmap.width * scale));
  const height = Math.max(1, Math.round(bitmap.height * scale));
  let blob: Blob;
  if (typeof OffscreenCanvas !== "undefined") {
    const canvas = new OffscreenCanvas(width, height);
    const ctx = canvas.getContext("2d");
    if (!ctx) throw new Error("No s'ha pogut processar la imatge");
    ctx.drawImage(bitmap, 0, 0, width, height);
    blob = await canvas.convertToBlob({ type: "image/jpeg", quality: QUALITY });
  } else {
    const canvas = document.createElement("canvas");
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext("2d");
    if (!ctx) throw new Error("No s'ha pogut processar la imatge");
    ctx.drawImage(bitmap, 0, 0, width, height);
    blob = await new Promise<Blob>((resolve, reject) =>
      canvas.toBlob((b) => (b ? resolve(b) : reject(new Error("No s'ha pogut processar la imatge"))), "image/jpeg", QUALITY),
    );
  }
  bitmap.close();
  return { id: newId(), blob, width, height, createdAt: new Date().toISOString() };
}
