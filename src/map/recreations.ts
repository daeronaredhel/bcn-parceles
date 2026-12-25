// Recreacions de la ciutat d'abans dels plànols, a la vista «Plànols».
//
// Són dades obertes de la Carta Històrica de Barcelona, del Museu d'Història (MUHBA), que scripts/recreacions.py
// converteix a GeoJSON (public/data/recreacions/). No són imatges, com els plànols: les dibuixa MapLibre, sota les
// parcel·les, i per això es veuen nítides a qualsevol zoom.
import type { FeatureCollection } from "geojson";
import type { ExpressionSpecification, FillLayerSpecification, LayerSpecification, SourceSpecification } from "maplibre-gl";
import { dataUrl } from "../config";

export interface Recreation {
  /** Any que surt al selector. */
  year: string;
  title: string;
  /** Fitxer de dades. */
  data: string;
}

const recreation = (year: string, title: string): Recreation => ({ year, title, data: `recreacions/${year}.json` });

// El museu en té 18 d'anteriors a 1806. Aquí hi ha les que canvien de debò: a cadascuna, un 19 % o més de la superfície
// edificada és diferent de l'anterior. Les altres deu són de quan encara no hi havia ciutat (150 aC i 100 aC) o s'assemblen
// en un 85 % o més a una d'aquestes (10 aC, 200, 550, 1100, 1500, 1550, 1600 i 1650).
export const RECREATIONS: Recreation[] = [
  recreation("260", "Barcino, la ciutat romana, amb el fòrum, el temple d'August i restes d'edificis."),
  recreation("1000", "La ciutat de dins de la muralla romana. A fora creix el barri del Mercadal."),
  recreation("1200", "Les viles noves creixen fora de la muralla. El Rec Comtal porta aigua als molins."),
  recreation("1250", "La ciutat creix cap al mar, amb convents nous i hospitals als camins d'entrada."),
  recreation("1300", "Es construeix una muralla nova al voltant de la ciutat."),
  recreation("1400", "La muralla s'allarga per incloure el Raval."),
  recreation("1700", "La Ribera encara és sencera. Convents al Raval, muralla de mar i baluards."),
  recreation("1750", "La Ciutadella, on hi havia part de la Ribera. També hi surten els pobles del pla."),
];

export const RECREATION_SOURCE = "recreacio";
export const NO_RECREATION: FeatureCollection = { type: "FeatureCollection", features: [] };

export const recreationSource: SourceSpecification = {
  type: "geojson",
  data: NO_RECREATION,
  attribution: "Recreació: MUHBA, Carta Històrica de Barcelona (CC BY-NC-SA 4.0)",
};

const WATER = "#5f93b4";

/** Metres que fa un píxel al zoom 0, a la latitud de Barcelona. */
const PIXEL = (40075016.686 * Math.cos((41.39 * Math.PI) / 180)) / 512;

/** Amplada d'una línia en metres sobre el terreny. De lluny, no baixa mai de «min» píxels. */
function meters(width: number, min: number): ExpressionSpecification {
  const zoom = Math.log2((min * PIXEL) / width);
  return ["interpolate", ["exponential", 2], ["zoom"], zoom, min, zoom + 10, min * 2 ** 10];
}

// Cada capa dibuixa una mena d'element: és la propietat «c» de les dades, i també el final del nom de la capa.
const fill = (kind: string, color: string, paint: FillLayerSpecification["paint"] = {}): LayerSpecification => ({
  id: `recreacio-${kind}`,
  type: "fill",
  source: RECREATION_SOURCE,
  filter: ["==", ["get", "c"], kind],
  layout: { visibility: "none" },
  paint: { "fill-color": color, ...paint },
});

const line = (kind: string, color: string, width: number, min: number): LayerSpecification => ({
  id: `recreacio-${kind}`,
  type: "line",
  source: RECREATION_SOURCE,
  filter: ["==", ["get", "c"], kind],
  layout: { visibility: "none", "line-cap": "round", "line-join": "round" },
  paint: { "line-color": color, "line-width": meters(width, min) },
});

/** De sota a sobre. Van sota les parcel·les. */
export const RECREATION_LAYERS: LayerSpecification[] = [
  {
    id: "recreacio-paper",
    type: "background",
    layout: { visibility: "none" },
    paint: { "background-color": "#faf7f0" },
  },
  fill("aiguamoll", "#8fb6bd", { "fill-opacity": 0.35 }),
  fill("sorra", "#ecdcb4", { "fill-opacity": 0.6 }),
  fill("mar", "#abc5d4"),
  fill("banc", "#c6d9e2"),
  fill("zona", "#e37063", { "fill-opacity": 0.18 }),
  line("carrer", "#e58a80", 1.6, 0.7),
  line("cami", "#d9534f", 5, 1.2),
  line("riu", WATER, 18, 1.5),
  line("torrent", WATER, 4, 1),
  line("fossat", "#6b6259", 2.5, 0.8),
  fill("illa", "#e37063", { "fill-outline-color": "#a41d21" }),
  fill("singular", "#ab1f1b", { "fill-outline-color": "#4a0808" }),
  line("sequia", "#4a43a8", 3, 1),
  line("rec", "#4a43a8", 6, 1.6),
  line("aqueducte", "#7a1712", 4, 1.2),
  line("mur", "#2b1512", 0.5, 0.5),
  fill("muralla", "#2b1512"),
];

/** Noms dels edificis. Van sobre les parcel·les. */
export const RECREATION_LABELS: LayerSpecification = {
  id: "recreacio-noms",
  type: "symbol",
  source: RECREATION_SOURCE,
  minzoom: 14.5,
  filter: ["has", "n"],
  layout: {
    visibility: "none",
    "text-field": ["get", "n"],
    "text-font": ["Noto Sans Medium"],
    "text-size": ["interpolate", ["linear"], ["zoom"], 14.5, 10.5, 18, 14],
    "text-max-width": 8,
    "text-padding": 4,
  },
  paint: { "text-color": "#3b0d0c", "text-halo-color": "#ffffff", "text-halo-width": 1.6 },
};

export const RECREATION_LAYER_IDS = [...RECREATION_LAYERS, RECREATION_LABELS].map((l) => l.id);

const loaded = new Map<string, Promise<FeatureCollection>>();

/** Baixa un fitxer de dades. Si falla per la xarxa, ho torna a provar dues vegades. */
async function download(file: string): Promise<FeatureCollection> {
  for (let attempt = 0; ; attempt++) {
    try {
      const r = await fetch(dataUrl(file));
      if (!r.ok) throw new Error(`${file}: ${r.status}`);
      return (await r.json()) as FeatureCollection;
    } catch (err) {
      // fetch() falla amb TypeError quan la petició no arriba enlloc; la resta d'errors no milloren tornant-hi.
      if (!(err instanceof TypeError) || !navigator.onLine || attempt >= 2) throw err;
      await new Promise((resolve) => window.setTimeout(resolve, attempt === 0 ? 400 : 1500));
    }
  }
}

/** Dades d'una recreació. Les que ja s'han vist queden a la memòria. */
export function loadRecreation({ data: file }: Recreation): Promise<FeatureCollection> {
  let data = loaded.get(file);
  if (!data) {
    data = download(file);
    loaded.set(file, data);
    // Si falla, s'oblida: el proper cop es torna a demanar.
    data.catch(() => loaded.delete(file));
  }
  return data;
}
