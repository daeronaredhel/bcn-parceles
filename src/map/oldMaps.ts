// Plànols antics de la vista «Plànols»: d'on surten, quina zona cobreixen i com se citen.
import { dataUrl } from "../config";

type LngLat = [number, number];

/** Un plànol georeferenciat, servit en imatges quadrades de 256 px. */
export interface OldPlan {
  /** Adreça de la imatge d'una tessel·la. */
  tile: (z: number, x: number, y: number) => string;
  minzoom: number;
  maxzoom: number;
  /** Contorn del plànol en un nivell de zoom de les imatges. El que queda fora no es demana ni es dibuixa. */
  outline: (z: number) => LngLat[];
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
  outline: () => outline,
});

/**
 * Escaneig d'un arxiu, encaixat sobre els carrers d'avui i servit per la mateixa app.
 * Les imatges i el contorn surten de scripts/planols_antics.py.
 */
const fitted = (year: string, outline: LngLat[]): OldPlan => ({
  tile: (z, x, y) => dataUrl(`planols/${year}/${z}/${x}/${y}.webp`),
  minzoom: 12,
  maxzoom: 17,
  outline: () => outline,
});

const quarterons: OldPlan = {
  tile: (z, x, y) => `https://darreramirada.ajuntament.barcelona.cat/maps/collageV11/${z}/${x}/${y}.png`,
  minzoom: 13,
  maxzoom: 22,
  outline: () => box(2.162, 41.373, 2.188, 41.3915),
};

const military: OldPlan = {
  tile: (z, x, y) => `https://tilemaps.icgc.cat/vt/tiles/2025bcn1827_8a22_riobilin/${z}/${x}/${y}.png`,
  minzoom: 10,
  maxzoom: 22,
  outline: () => box(2.13, 41.346, 2.213, 41.414),
};

/** Mitja amplada del món en metres (EPSG:3857). */
const HALF_WORLD = 20037508.342789244;

/** De lluny, l'escala 1:2000, que té els noms dels carrers; de prop (zoom 18 del mapa), la 1:500. */
const martorellScale = (z: number) => (z < 19 + 2 * EXTRA_ZOOM ? 2000 : 500);

/** Contorn exacte de l'escala 1:2000: just a fora, el servidor hi posa trossos d'un mapa actual. */
const MARTORELL_2000: LngLat[] = [
  [2.1861, 41.4635], [2.2098, 41.4453], [2.2142, 41.4337], [2.2368, 41.4209], [2.2111, 41.4007], [2.2002, 41.389],
  [2.1905, 41.3734], [2.1881, 41.3657], [2.1841, 41.3637], [2.177, 41.3538], [2.1737, 41.353], [2.1521, 41.3366],
  [2.1515, 41.3366], [2.1358, 41.3485], [2.1316, 41.3541], [2.1281, 41.3544], [2.12, 41.3688], [2.1137, 41.3711],
  [2.1081, 41.3775], [2.1027, 41.3783], [2.0975, 41.3819], [2.1013, 41.3844], [2.0967, 41.3944], [2.0993, 41.3987],
  [2.1136, 41.3992], [2.1148, 41.403], [2.1126, 41.4039], [2.1141, 41.4054], [2.1116, 41.408], [2.1209, 41.4149],
  [2.127, 41.415], [2.1308, 41.4178], [2.1284, 41.4206], [2.1563, 41.4417], [2.1612, 41.4432], [2.1672, 41.4499],
  [2.1817, 41.4533], [2.1815, 41.4606], [2.1854, 41.4635],
];

const martorell: OldPlan = {
  tile: (z, x, y) => {
    const size = (2 * HALF_WORLD) / 2 ** z;
    const west = x * size - HALF_WORLD;
    const north = HALF_WORLD - y * size;
    return (
      "https://geo.bcn.cat/mapproxy/service?SERVICE=WMS&VERSION=1.3.0&REQUEST=GetMap" +
      `&LAYERS=Martorell${martorellScale(z)}&STYLES=&CRS=EPSG:3857&WIDTH=256&HEIGHT=256&FORMAT=image/jpeg` +
      `&BBOX=${west},${north - size},${west + size},${north}`
    );
  },
  minzoom: 11,
  maxzoom: 20,
  outline: (z) => (martorellScale(z) === 2000 ? MARTORELL_2000 : box(2.08, 41.32, 2.25, 41.48)),
};

export const OLD_MAPS: OldMap[] = [
  {
    year: "1492",
    title: "Recreació de Salvador Sanpere i Miquel, dibuixada el 1891, amb noms de carrer.",
    credit: "Plànol de 1492: Arxiu Històric de la Ciutat de Barcelona, R. 02901",
    paper: PAPER,
    plans: [
      fitted("1492", [
        [2.156, 41.37964], [2.16203, 41.38675], [2.16716, 41.39259], [2.17123, 41.39732], [2.19081, 41.38798], [2.18632, 41.38265],
        [2.18141, 41.37664], [2.17597, 41.37019], [2.17135, 41.37242], [2.16256, 41.37652],
      ]),
    ],
  },
  {
    year: "1715",
    title: "Plànol militar de cap a 1715, abans de la Ciutadella. És una còpia de 1890.",
    credit: "Plànol de cap a 1715: Arxiu Històric de la Ciutat de Barcelona, R. 02949",
    paper: PAPER,
    plans: [
      fitted("1715", [
        [2.126, 41.36994], [2.14184, 41.38399], [2.15744, 41.39809], [2.16528, 41.4051], [2.17717, 41.39766], [2.18141, 41.40141],
        [2.1909, 41.39535], [2.19722, 41.39137], [2.19318, 41.38781], [2.19584, 41.38488], [2.19836, 41.38193], [2.18531, 41.37024],
        [2.17215, 41.35865], [2.15471, 41.34314], [2.12952, 41.35912], [2.13519, 41.36413],
      ]),
    ],
  },
  {
    year: "1806",
    title: "Plànol de Laborde: la ciutat emmurallada, la Ciutadella i Montjuïc.",
    credit: "Plànol de 1806: ICGC",
    paper: PAPER,
    plans: [
      fitted("1806", [
        [2.14219, 41.37342], [2.15568, 41.38379], [2.16691, 41.39234], [2.17922, 41.40195], [2.18979, 41.39377], [2.20396, 41.38292],
        [2.19901, 41.37911], [2.19526, 41.37628], [2.18396, 41.36806], [2.17761, 41.3634], [2.17379, 41.36054], [2.16621, 41.35476],
        [2.15436, 41.36412],
      ]),
    ],
  },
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
    year: "1877",
    title: "Plànol d'Eudald Puig. En groc, l'Eixample projectat.",
    credit: "Plànol de 1877: ICGC",
    paper: PAPER,
    plans: [
      fitted("1877", [
        [2.08919, 41.38892], [2.10166, 41.39862], [2.1079, 41.4034], [2.11414, 41.40806], [2.12991, 41.41945], [2.13951, 41.42656],
        [2.14911, 41.43382], [2.16823, 41.44847], [2.1746, 41.45329], [2.18412, 41.46038], [2.19726, 41.45045], [2.20163, 41.44708],
        [2.20597, 41.44365], [2.21241, 41.4384], [2.22509, 41.42782], [2.22939, 41.42438], [2.23375, 41.42103], [2.24909, 41.40949],
        [2.23037, 41.39602], [2.22408, 41.39145], [2.21147, 41.3821], [2.19869, 41.37267], [2.19236, 41.36787], [2.18291, 41.36058],
        [2.16747, 41.34842], [2.15496, 41.33865], [2.14624, 41.3454], [2.13963, 41.35043], [2.1352, 41.35374], [2.12409, 41.36188],
        [2.11971, 41.3652], [2.1066, 41.37537],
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
