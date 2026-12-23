// Configuració general de l'app.

export const APP_NAME = "Parcel·les BCN";

/** Centre i límits del municipi de Barcelona (lon, lat). */
export const BCN_CENTER: [number, number] = [2.1734, 41.3851];
export const BCN_MAX_BOUNDS: [[number, number], [number, number]] = [
  [1.98, 41.27],
  [2.33, 41.51],
];

/** A partir d'aquest zoom es veuen (i es poden tocar) les parcel·les. */
export const PARCEL_MIN_ZOOM = 14;

/** Carpeta de dades, relativa a on estigui publicada l'app. */
export const dataUrl = (file: string) => new URL(`data/${file}`, document.baseURI).href;
export const assetUrl = (path: string) => new URL(path, document.baseURI).href;

export interface DataFile {
  /** Nom del fitxer actual dins de la carpeta data/ (null si encara no existeix). */
  file: string | null;
  bytes: number;
  /** Reconeix versions anteriors del mateix fitxer (per fer-les servir mentre no es baixa la nova). */
  pattern: RegExp;
}

/**
 * Fitxers de dades. Quan s'actualitzen les dades, es canvia el nom (amb la data) perquè
 * el mòbil sàpiga que n'hi ha una versió nova.
 */
export const DATA_FILES = {
  parceles: {
    file: "parceles-2026-06.pmtiles",
    bytes: 9_740_924,
    pattern: /^parceles-\d{4}-\d{2}\.pmtiles$/,
  },
  index: {
    file: "parceles-index-2026-06.json",
    bytes: 3_167_252,
    pattern: /^parceles-index-\d{4}-\d{2}\.json$/,
  },
  mapaBase: {
    file: "mapa-base-20261221.pmtiles",
    bytes: 36_859_332,
    pattern: /^mapa-base-\d{8}\.pmtiles$/,
  },
} satisfies Record<string, DataFile>;

export type DataKey = keyof typeof DATA_FILES;

/** Fitxers que es descarreguen per fer servir l'app sense connexió. */
export const OFFLINE_KEYS: DataKey[] = ["parceles", "index", "mapaBase"];

/**
 * Edificis en 3D (només en línia; no es descarreguen per estalviar espai).
 * Parts d'edifici del Cadastre amb el nombre de plantes (alçada aproximada: 3 m per planta i 1 m més per a la
 * planta baixa) i, per als edificis singulars (torres, esglésies...), l'alçada mesurada d'OpenStreetMap.
 * Les parcel·les que el Cadastre encara deixa buides (obra nova) prenen els edificis d'Overture Maps.
 * Es fan amb scripts/cadastre_3d.py.
 */
export const BUILDINGS_FILE: string | null = "edificis-cadastre-2026-08.pmtiles";

/** Color per a les parcel·les amb fitxa però sense color triat. */
export const DEFAULT_NOTE_COLOR = "#64748b";

/** Colors predefinits per a les parcel·les. */
export const PALETTE = [
  "#dc2626", // vermell
  "#ea580c", // taronja
  "#d97706", // ambre
  "#ca8a04", // groc
  "#65a30d", // llima
  "#16a34a", // verd
  "#0d9488", // turquesa
  "#0284c7", // blau cel
  "#2563eb", // blau
  "#7c3aed", // violeta
  "#c026d3", // magenta
  "#db2777", // rosa
];

/**
 * Capes en línia de l'ICGC (CC BY 4.0).
 * - Ortofoto actual: teselles en memòria cau de l'ICGC (ràpides), fins a zoom 20.
 * - Ortofoto històrica: el vol americà de 1945-46. Per a tot Barcelona les fotos són de 1946
 *   (comprovat al servei WMS de l'ICGC), a 1 m per píxel.
 */
export const ICGC_ORTO_TILES =
  "https://geoserveis.icgc.cat/servei/catalunya/mapa-base/wmts/orto/MON3857NW/{z}/{x}/{y}.png";
export const ICGC_HIST_TILES =
  "https://geoserveis.icgc.cat/servei/catalunya/orto-territorial/wms?SERVICE=WMS&VERSION=1.3.0&REQUEST=GetMap&LAYERS=ortofoto_blanc_i_negre_1945-1946&STYLES=&CRS=EPSG:3857&BBOX={bbox-epsg-3857}&WIDTH=256&HEIGHT=256&FORMAT=image/jpeg";
export const HIST_YEAR = "1946";

export const CREDITS = [
  { what: "Parcel·lari i illes", who: "Ajuntament de Barcelona", license: "CC BY 4.0" },
  { what: "Mapa base", who: "© col·laboradors d'OpenStreetMap, estil Protomaps", license: "ODbL" },
  { what: "Ortofoto actual i de 1946 (vol americà)", who: "Institut Cartogràfic i Geològic de Catalunya (ICGC)", license: "CC BY 4.0" },
  {
    what: "Recreacions de Barcelona de l'any 260 al 1750",
    who: "Museu d'Història de Barcelona (MUHBA), Carta Històrica de Barcelona, 300.000 km/s. Amb els colors canviats per a aquesta app",
    license: "CC BY-NC-SA 4.0",
  },
  {
    what: "Plànols de 1492 (S. Sanpere i Miquel, 1891) i de cap a 1715 (còpia de 1890)",
    who: "Arxiu Històric de la Ciutat de Barcelona (AHCB), Col·lecció de Plànols, R. 02901 i R. 02949. Encaixats sobre els carrers d'avui per a aquesta app",
    license: "reutilització citant l'arxiu",
  },
  {
    what: "Plànols de 1806 i 1877",
    who: "Institut Cartogràfic i Geològic de Catalunya (ICGC), Cartoteca Digital. Encaixats sobre els carrers d'avui per a aquesta app",
    license: "domini públic",
  },
  {
    what: "Plànol militar de 1823-1827",
    who: "Institut Cartogràfic i Geològic de Catalunya (ICGC); original del Service historique de la Défense",
    license: "reutilització citant la font",
  },
  { what: "Quarterons de Garriga i Roca", who: "Ajuntament de Barcelona", license: "CC BY 3.0" },
  {
    what: "Plànols de 1859 i 1903",
    who: "Museu d'Història de Barcelona (MUHBA), Carta Històrica de Barcelona",
    license: "CC BY-NC-SA 4.0",
  },
  { what: "Plànol Martorell", who: "Ajuntament de Barcelona", license: "reutilització citant la font" },
  {
    what: "Edificis 3D",
    who: "Elaborat a partir de les dades INSPIRE d'edificis de la Direcció General del Cadastre (nombre de plantes; l'alçada és aproximada). Torres, esglésies i altres edificis singulars, i edificis nous que el Cadastre encara no té: Overture Maps Foundation, amb dades de © col·laboradors d'OpenStreetMap, Global ML Building Footprints de Microsoft i obra derivada de BTN 2024 de l'IGN (ign.es)",
    license: "Cadastre: llicència d'ús INSPIRE · OpenStreetMap i Microsoft: ODbL · IGN: CC BY 4.0",
  },
];
