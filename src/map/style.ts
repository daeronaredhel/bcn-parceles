// Estil del mapa: mapa base, ortofotos, parcel·les, edificis 3D i fitxes.
// Totes les vistes comparteixen les mateixes capes de parcel·les, de manera que els colors,
// les etiquetes i la selecció es veuen igual a totes.
import type {
  ExpressionSpecification,
  FilterSpecification,
  LayerSpecification,
  StyleSpecification,
} from "maplibre-gl";
import { layers as protomapsLayers, namedFlavor } from "@protomaps/basemaps";
import { HIST_ORTHOS, ICGC_ORTO_TILES, PARCEL_MIN_ZOOM, assetUrl, histTiles, type HistOrtho } from "../config";
import type { ViewMode } from "../lib/store";
import { OLD_MAPS, type OldMap } from "./oldMaps";
import { RECREATION_LABELS, RECREATION_LAYERS, RECREATION_SOURCE, recreationSource } from "./recreations";

export interface StyleSources {
  basemapUrl: string | null;
  parcelsUrl: string;
  buildingsUrl: string | null;
}

/** Capes del mapa base (s'amaguen a les vistes d'ortofoto). */
export const BASE_LAYER_IDS: string[] = [];
/** Rètols del mapa base (carrers, barris...). */
export const LABEL_LAYER_IDS: string[] = [];

export const LAYER = {
  orto: "orto",
  illes: "illes-line",
  fill: "parceles-fill",
  line: "parceles-line",
  notedLine: "parceles-anotades-line",
  buildings: "edificis-3d",
  selCasing: "parcela-sel-casing",
  sel: "parcela-sel",
  points: "anotacions-punts",
  titles: "anotacions-titols",
} as const;

export const NOTES_SOURCE = "anotacions";
/** Font i capa de cada ortofoto històrica. */
export const histOrthoId = (o: HistOrtho) => `orto-${o.year}`;
/** Font i capa buides de cada plànol antic: només serveixen perquè el mapa en mostri el crèdit. */
export const oldMapCreditId = (m: OldMap) => `antic-${m.year}`;
/** Color dels edificis sense fitxa. */
export const BUILDING_COLOR = "#d8d1c5";
const TRANSPARENT = "rgba(0,0,0,0)";
const SELECTED = "#facc15";

const LINE_OPACITY: ExpressionSpecification = ["interpolate", ["linear"], ["zoom"], 14, 0.35, 16, 0.85];
const ILLES_OPACITY: ExpressionSpecification = ["interpolate", ["linear"], ["zoom"], 12, 0.35, 14, 0.7, 15.5, 0.2];

/** Línies de les parcel·les i de les illes d'avui, segons què tenen a sota. */
export const PARCEL_LINES = {
  mapa: { line: "#8b929c", illes: "#7c8591", lineOpacity: LINE_OPACITY, illesOpacity: ILLES_OPACITY },
  ortofoto: { line: "#ffffff", illes: "#ffffff", lineOpacity: LINE_OPACITY, illesOpacity: ILLES_OPACITY },
  planol: { line: "#c1121f", illes: "#c1121f", lineOpacity: LINE_OPACITY, illesOpacity: ILLES_OPACITY },
  // Blaves, perquè les recreacions ja són vermelles. De lluny, més fluixes: si no, tapen els camins i les cases.
  recreacio: {
    line: "#1d4ed8",
    illes: "#1d4ed8",
    lineOpacity: ["interpolate", ["linear"], ["zoom"], 14, 0.1, 16, 0.4, 17.5, 0.8] as ExpressionSpecification,
    illesOpacity: ["interpolate", ["linear"], ["zoom"], 12, 0.15, 14, 0.3, 15.5, 0.1] as ExpressionSpecification,
  },
};

export function buildStyle(src: StyleSources): StyleSpecification {
  const sources: StyleSpecification["sources"] = {
    parceles: {
      type: "vector",
      url: `pmtiles://${src.parcelsUrl}`,
      attribution: "Parcel·lari © Ajuntament de Barcelona (CC BY 4.0)",
    },
    orto: {
      type: "raster",
      tiles: [ICGC_ORTO_TILES],
      tileSize: 256,
      minzoom: 7,
      maxzoom: 20,
      attribution: "Ortofoto © ICGC (CC BY 4.0)",
    },
    [RECREATION_SOURCE]: recreationSource,
    [NOTES_SOURCE]: { type: "geojson", data: { type: "FeatureCollection", features: [] } },
  };
  for (const o of HIST_ORTHOS) {
    sources[histOrthoId(o)] = {
      type: "raster",
      tiles: [histTiles(o)],
      tileSize: 256,
      minzoom: 10,
      maxzoom: o.maxzoom,
      attribution: `Ortofoto ${o.year} © ICGC (CC BY 4.0)`,
    };
  }

  let baseLayers: LayerSpecification[];
  let labelLayers: LayerSpecification[] = [];
  if (src.basemapUrl) {
    sources.protomaps = {
      type: "vector",
      url: `pmtiles://${src.basemapUrl}`,
      attribution: "© col·laboradors d'OpenStreetMap",
    };
    const all = protomapsLayers("protomaps", namedFlavor("light"), { lang: "ca" });
    baseLayers = all.filter((l) => l.type !== "symbol");
    labelLayers = all.filter((l) => l.type === "symbol");
    // Botigues, bars, etc. només de molt a prop: així no tapen les parcel·les.
    const pois = labelLayers.find((l) => l.id === "pois");
    if (pois) pois.minzoom = Math.max(pois.minzoom ?? 0, 17);
  } else {
    // Sense mapa base: només un fons llis.
    baseLayers = [{ id: "background", type: "background", paint: { "background-color": "#eeece6" } }];
  }
  BASE_LAYER_IDS.splice(0, BASE_LAYER_IDS.length, ...baseLayers.map((l) => l.id));
  LABEL_LAYER_IDS.splice(0, LABEL_LAYER_IDS.length, ...labelLayers.map((l) => l.id));

  const layers: LayerSpecification[] = [
    ...baseLayers,
    { id: LAYER.orto, type: "raster", source: "orto", layout: { visibility: "none" } },
    ...HIST_ORTHOS.map(
      (o): LayerSpecification => ({
        id: histOrthoId(o),
        type: "raster",
        source: histOrthoId(o),
        layout: { visibility: "none" },
        // La de 1946 és grisosa; les altres ja tenen prou contrast.
        paint: { "raster-contrast": o.year === "1946" ? 0.1 : 0 },
      }),
    ),
    ...RECREATION_LAYERS,
    {
      id: LAYER.illes,
      type: "line",
      source: "parceles",
      "source-layer": "illes",
      minzoom: 12,
      maxzoom: 15.5,
      paint: {
        "line-color": PARCEL_LINES.mapa.illes,
        "line-opacity": ILLES_OPACITY,
        "line-width": ["interpolate", ["linear"], ["zoom"], 12, 0.4, 15, 1],
      },
    },
    {
      id: LAYER.fill,
      type: "fill",
      source: "parceles",
      "source-layer": "parceles",
      minzoom: PARCEL_MIN_ZOOM,
      paint: { "fill-color": TRANSPARENT, "fill-opacity": 0.45 },
    },
    {
      id: LAYER.line,
      type: "line",
      source: "parceles",
      "source-layer": "parceles",
      minzoom: PARCEL_MIN_ZOOM,
      paint: {
        "line-color": PARCEL_LINES.mapa.line,
        "line-opacity": LINE_OPACITY,
        "line-width": ["interpolate", ["linear"], ["zoom"], 14, 0.3, 17, 0.8, 20, 1.5],
      },
    },
    {
      id: LAYER.notedLine,
      type: "line",
      source: "parceles",
      "source-layer": "parceles",
      minzoom: PARCEL_MIN_ZOOM,
      filter: ["boolean", false],
      paint: {
        "line-color": TRANSPARENT,
        "line-width": ["interpolate", ["linear"], ["zoom"], 14, 1, 17, 2, 20, 3],
      },
    },
  ];

  if (src.buildingsUrl) {
    sources.edificis = {
      type: "vector",
      url: `pmtiles://${src.buildingsUrl}`,
      attribution: "Edificis: a partir del Cadastre, Overture Maps i © col·laboradors d'OpenStreetMap",
    };
    layers.push({
      id: LAYER.buildings,
      type: "fill-extrusion",
      source: "edificis",
      "source-layer": "edificis",
      minzoom: 15,
      layout: { visibility: "none" },
      paint: {
        "fill-extrusion-color": BUILDING_COLOR,
        "fill-extrusion-height": ["coalesce", ["get", "h"], 3],
        "fill-extrusion-base": ["coalesce", ["get", "b"], 0],
        // Opacitat 1: MapLibre dibuixa els volums d'una sola passada (amb menys, en fa dues).
        "fill-extrusion-opacity": 1,
        "fill-extrusion-vertical-gradient": true,
      },
    });
  }

  layers.push(
    {
      id: LAYER.selCasing,
      type: "line",
      source: "parceles",
      "source-layer": "parceles",
      filter: ["==", ["get", "id"], ""],
      paint: { "line-color": "#ffffff", "line-width": 6, "line-opacity": 0.9 },
    },
    {
      id: LAYER.sel,
      type: "line",
      source: "parceles",
      "source-layer": "parceles",
      filter: ["==", ["get", "id"], ""],
      paint: { "line-color": "#111827", "line-width": 2.5 },
    },
    ...labelLayers,
    RECREATION_LABELS,
    {
      id: LAYER.points,
      type: "circle",
      source: NOTES_SOURCE,
      maxzoom: 15.5,
      paint: {
        "circle-color": ["get", "color"],
        "circle-radius": ["interpolate", ["linear"], ["zoom"], 10, 4, 15, 7],
        "circle-stroke-color": "#ffffff",
        "circle-stroke-width": 1.5,
        "circle-opacity": ["interpolate", ["linear"], ["zoom"], 14.5, 1, 15.5, 0],
        "circle-stroke-opacity": ["interpolate", ["linear"], ["zoom"], 14.5, 1, 15.5, 0],
      },
    },
    {
      id: LAYER.titles,
      type: "symbol",
      source: NOTES_SOURCE,
      minzoom: 16,
      filter: ["!=", ["get", "title"], ""],
      layout: {
        "text-field": ["get", "title"],
        "text-font": ["Noto Sans Medium"],
        "text-size": 12,
        "text-max-width": 8,
        "text-allow-overlap": false,
      },
      paint: {
        "text-color": "#111827",
        "text-halo-color": "#ffffff",
        "text-halo-width": 1.6,
      },
    },
  );

  // Els plànols antics no els dibuixa MapLibre (vegeu oldMapLayer.ts), però el crèdit surt igual que els altres.
  for (const m of OLD_MAPS) {
    const id = oldMapCreditId(m);
    sources[id] = { type: "geojson", data: { type: "FeatureCollection", features: [] }, attribution: m.credit };
    layers.push({ id, type: "circle", source: id, layout: { visibility: "none" } });
  }

  return {
    version: 8,
    // Les claus {fontstack} i {range} no s'han de codificar com a URL.
    glyphs: `${assetUrl("fonts/")}{fontstack}/{range}.pbf`,
    sprite: assetUrl("sprites/light"),
    sources,
    layers,
  };
}

/** Color de cada parcel·la segons la seva fitxa (les altres, transparents). */
export function colorExpression<F extends string | ExpressionSpecification>(
  colors: Map<string, string>,
  fallback: F,
  prop = "id",
): ExpressionSpecification | F {
  const byColor = new Map<string, string[]>();
  for (const [ref, color] of colors) {
    const list = byColor.get(color);
    if (list) list.push(ref);
    else byColor.set(color, [ref]);
  }
  if (byColor.size === 0) return fallback;
  const expr: unknown[] = ["match", ["get", prop]];
  for (const [color, refs] of byColor) expr.push(refs, color);
  expr.push(fallback);
  return expr as ExpressionSpecification;
}

/** Filtre que deixa passar només les parcel·les de la llista. */
export function refsFilter(refs: Iterable<string>, prop = "id"): FilterSpecification {
  const list = [...new Set(refs)];
  if (list.length === 0) return ["boolean", false];
  return ["match", ["get", prop], list, true, false];
}

export function selectedFilter(ref: string | null): FilterSpecification {
  return ["==", ["get", "id"], ref ?? ""];
}

export { SELECTED as SELECTED_COLOR, TRANSPARENT };

/** Què es veu a cada vista. */
export function viewVisibility(view: ViewMode) {
  return {
    base: view === "mapa" || view === "3d",
    // Els noms d'avui no tenen sentit sobre la ciutat antiga, i molts plànols ja porten els seus.
    labels: view !== "antics",
    orto: view === "orto",
    ortoHist: view === "historica",
    buildings: view === "3d",
    imagery: view === "orto" || view === "historica" || view === "antics",
  };
}
