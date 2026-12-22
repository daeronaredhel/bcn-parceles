// Plànols antics de la vista «Antics»: d'on surten, quina zona cobreixen i com se citen.

type LngLat = [number, number];

/** Un plànol georeferenciat, servit en imatges quadrades de 256 px. */
export interface OldPlan {
  /** Adreça de la imatge d'una tessel·la. */
  tile: (z: number, x: number, y: number) => string;
  minzoom: number;
  maxzoom: number;
  /** Contorn del plànol. El que queda fora no es demana ni es dibuixa. */
  outline: LngLat[];
}

export interface OldMap {
  /** Any que surt al selector. */
  year: string;
  title: string;
  /** Crèdit que surt al mapa. */
  credit: string;
  /** Color dels llocs on el plànol no arriba. */
  paper: string;
  /** De sota a sobre. */
  plans: OldPlan[];
}

/** Les pantalles de molta resolució (els mòbils) demanen imatges amb una mica més de detall. */
export const EXTRA_ZOOM = window.devicePixelRatio >= 2 ? 0.5 : 0;

const PAPER = "#e9e4d6";

const box = (west: number, south: number, east: number, north: number): LngLat[] => [
  [west, north],
  [east, north],
  [east, south],
  [west, south],
];

/** Carta Històrica de Barcelona, del MUHBA. Fora del full, les imatges són negres: per això cal el contorn exacte. */
const muhba = (id: string, outline: LngLat[]): OldPlan => ({
  tile: (z, x, y) => `https://www.barcelona.cat/museuhistoria/cartahistorica/tileserver/${id}/${z}/${x}/${y}.png`,
  minzoom: 11,
  maxzoom: 17,
  outline,
});

const quarterons: OldPlan = {
  tile: (z, x, y) => `https://darreramirada.ajuntament.barcelona.cat/maps/collageV11/${z}/${x}/${y}.png`,
  minzoom: 13,
  maxzoom: 22,
  outline: box(2.162, 41.373, 2.188, 41.3915),
};

const military: OldPlan = {
  tile: (z, x, y) => `https://tilemaps.icgc.cat/vt/tiles/2025bcn1827_8a22_riobilin/${z}/${x}/${y}.png`,
  minzoom: 10,
  maxzoom: 22,
  outline: box(2.13, 41.346, 2.213, 41.414),
};

/** Mitja amplada del món en metres (EPSG:3857). */
const HALF_WORLD = 20037508.342789244;

/** De lluny, l'escala 1:2000, que té els noms dels carrers; de prop (zoom 18 del mapa), la 1:500. */
const martorell: OldPlan = {
  tile: (z, x, y) => {
    const layer = z < 19 + 2 * EXTRA_ZOOM ? "Martorell2000" : "Martorell500";
    const size = (2 * HALF_WORLD) / 2 ** z;
    const west = x * size - HALF_WORLD;
    const north = HALF_WORLD - y * size;
    return (
      "https://geo.bcn.cat/mapproxy/service?SERVICE=WMS&VERSION=1.3.0&REQUEST=GetMap" +
      `&LAYERS=${layer}&STYLES=&CRS=EPSG:3857&BBOX=${west},${north - size},${west + size},${north}` +
      "&WIDTH=256&HEIGHT=256&FORMAT=image/jpeg"
    );
  },
  minzoom: 11,
  maxzoom: 20,
  outline: box(2.08, 41.32, 2.25, 41.48),
};

export const OLD_MAPS: OldMap[] = [
  {
    year: "1823",
    title: "Plànol militar francès, 1823-1827. Només una part de fora muralles.",
    credit: "Plànol de 1823-1827: ICGC, original del Service historique de la Défense",
    paper: PAPER,
    plans: [military],
  },
  {
    year: "1859",
    title: "Quarterons de Garriga i Roca. Fora muralles, plànol de Cerdà.",
    credit: "Quarterons: Ajuntament de Barcelona (CC BY 3.0). Plànol de 1859: MUHBA (CC BY-NC-SA 4.0)",
    paper: PAPER,
    plans: [
      muhba("o1859_v2", [
        [2.1857, 41.4606],
        [2.1902, 41.4609],
        [2.2506, 41.4149],
        [2.2506, 41.4117],
        [2.1583, 41.3412],
        [2.1553, 41.3413],
        [2.0934, 41.3862],
        [2.0929, 41.3893],
      ]),
      quarterons,
    ],
  },
  {
    year: "1890",
    title: "Plànol de Pere García Faria.",
    credit: "Plànol de 1890: MUHBA (CC BY-NC-SA 4.0)",
    paper: PAPER,
    plans: [
      muhba("o1890_v2", [
        [2.1864, 41.5096],
        [2.306, 41.4487],
        [2.1834, 41.3223],
        [2.0615, 41.3912],
      ]),
    ],
  },
  {
    year: "1903",
    title: "Plànol de l'Ajuntament.",
    credit: "Plànol de 1903: MUHBA (CC BY-NC-SA 4.0)",
    paper: PAPER,
    plans: [
      muhba("o1903_v2", [
        [2.0527, 41.4036],
        [2.1311, 41.4583],
        [2.1784, 41.4945],
        [2.2073, 41.4734],
        [2.188, 41.4586],
        [2.2409, 41.423],
        [2.2451, 41.4196],
        [2.252, 41.4146],
        [2.1481, 41.3359],
      ]),
    ],
  },
  {
    year: "1933",
    title: "Plànol de Vicenç Martorell, 1927-1935.",
    credit: "Plànol Martorell: Ajuntament de Barcelona",
    paper: "#ffffff",
    plans: [martorell],
  },
];
