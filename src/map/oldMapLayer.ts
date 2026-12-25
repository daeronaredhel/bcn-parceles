// Dibuixa els plànols antics com a imatges normals (<img>) en una capa sota el llenç del mapa.
//
// MapLibre no pot llegir els Quarterons ni els plànols del MUHBA: els seus servidors no envien el permís
// (CORS) que cal per passar una imatge a WebGL, però el navegador sí que les pot mostrar. A la vista
// «Plànols» les capes de fons de MapLibre estan amagades, de manera que el llenç és transparent i els
// plànols es veuen sota les parcel·les.
//
// Només serveix amb el mapa pla: mentre està girat o inclinat (en sortir del 3D), la capa s'amaga.
import { MercatorCoordinate, type Map as MLMap } from "maplibre-gl";
import { EXTRA_ZOOM, type OldMap, type OldPlan } from "./oldMaps";

const TILE = 256;

/** Les imatges d'un plànol en un nivell de zoom: es mouen i s'escalen totes juntes. */
interface Level {
  z: number;
  /** Tessel·la que fa d'origen de coordenades del nivell. */
  x0: number;
  y0: number;
  el: HTMLDivElement;
  tiles: Map<string, HTMLImageElement>;
}

/** Un plànol en pantalla. L'últim nivell és l'actual; els altres hi són mentre no acaba de carregar. */
interface Sheet {
  plan: OldPlan;
  el: HTMLDivElement;
  levels: Level[];
}

const loaded = (img: HTMLImageElement) => img.complete && img.naturalWidth > 0;

interface Point {
  x: number;
  y: number;
}

/** Cert si el polígon toca el quadrat de costat 1 que comença a (x, y): el retalla pels quatre costats i mira si en queda res. */
function touches(polygon: Point[], x: number, y: number): boolean {
  const sides = [
    (p: Point) => p.x - x,
    (p: Point) => x + 1 - p.x,
    (p: Point) => p.y - y,
    (p: Point) => y + 1 - p.y,
  ];
  let points = polygon;
  for (const side of sides) {
    points = points.flatMap((p, i) => {
      const q = points[(i + 1) % points.length];
      const [a, b] = [side(p), side(q)]; // positiu, a dins
      const cut = { x: p.x + ((q.x - p.x) * a) / (a - b), y: p.y + ((q.y - p.y) * a) / (a - b) };
      return [...(a >= 0 ? [p] : []), ...(a >= 0 !== b >= 0 ? [cut] : [])];
    });
  }
  return points.length > 0;
}

function removeTile(img: HTMLImageElement) {
  img.onload = img.onerror = null;
  img.removeAttribute("src"); // atura la descàrrega si encara no havia acabat
  img.remove();
}

function removeLevel(level: Level) {
  level.tiles.forEach(removeTile);
  level.el.remove();
}

export interface OldMapLayer {
  /** Mostra un plànol, o cap. */
  show(oldMap: OldMap | null): void;
}

/** onFail s'avisa un sol cop per plànol, si no se n'ha pogut carregar cap imatge. */
export function createOldMapLayer(map: MLMap, onFail: (oldMap: OldMap) => void): OldMapLayer {
  const root = document.createElement("div");
  root.className = "old-map";
  let current: OldMap | null = null;
  let sheets: Sheet[] = [];
  let failed = false;
  let timer = 0;

  /** Col·loca cada nivell on toca segons la posició i el zoom del mapa. */
  function place() {
    root.hidden = map.getPitch() > 0.01 || Math.abs(map.getBearing()) > 0.01;
    if (root.hidden) return;
    const world = 512 * 2 ** map.getZoom();
    for (const { levels } of sheets) {
      for (const { z, x0, y0, el } of levels) {
        const n = 2 ** z;
        const p = map.project(new MercatorCoordinate(x0 / n, y0 / n).toLngLat());
        el.style.transform = `translate(${p.x}px, ${p.y}px) scale(${world / (TILE * n)})`;
      }
    }
  }

  /** Quan el nivell actual ha acabat de carregar, treu els que hi havia a sota. */
  function settle() {
    for (const sheet of sheets) {
      const tiles = [...(sheet.levels.at(-1)?.tiles.values() ?? [])];
      if (sheet.levels.length > 1 && tiles.every((t) => t.complete) && tiles.some(loaded)) {
        sheet.levels.splice(0, sheet.levels.length - 1).forEach(removeLevel);
      }
    }
    const all = sheets.flatMap((s) => s.levels.flatMap((l) => [...l.tiles.values()]));
    if (!failed && current && all.length > 0 && all.every((t) => t.complete && !loaded(t))) {
      failed = true;
      onFail(current);
    }
  }

  function levelFor(sheet: Sheet, z: number, x0: number, y0: number, outline: MercatorCoordinate[]): Level {
    const { levels } = sheet;
    const last = levels.at(-1);
    if (last?.z === z) return last;
    let level = levels.find((l) => l.z === z);
    if (!level) {
      const el = document.createElement("div");
      const n = 2 ** z;
      const points = outline.map((c) => `${(c.x * n - x0) * TILE}px ${(c.y * n - y0) * TILE}px`);
      el.style.clipPath = `polygon(${points.join(",")})`;
      level = { z, x0, y0, el, tiles: new Map() };
    }
    // Els altres nivells es queden a sota fins que aquest acaba de carregar, si ja tenen alguna cosa per ensenyar.
    const keep = levels.filter((l) => l !== level && [...l.tiles.values()].some(loaded));
    levels.filter((l) => l !== level && !keep.includes(l)).forEach(removeLevel);
    sheet.levels = [...keep, level];
    sheet.el.append(level.el);
    return level;
  }

  /** Demana les imatges que es veuen i treu les que ja han quedat lluny. */
  function load() {
    place();
    if (root.hidden) return;
    const bounds = map.getBounds();
    const nw = MercatorCoordinate.fromLngLat(bounds.getNorthWest());
    const se = MercatorCoordinate.fromLngLat(bounds.getSouthEast());
    for (const sheet of sheets) {
      const { plan } = sheet;
      const z = Math.min(plan.maxzoom, Math.max(plan.minzoom, Math.round(map.getZoom() + 1 + EXTRA_ZOOM)));
      const n = 2 ** z;
      const outline = plan.outline(z).map((p) => MercatorCoordinate.fromLngLat(p));
      const xs = outline.map((c) => c.x);
      const ys = outline.map((c) => c.y);
      const x0 = Math.floor(Math.max(nw.x, Math.min(...xs)) * n);
      const x1 = Math.floor(Math.min(se.x, Math.max(...xs)) * n);
      const y0 = Math.floor(Math.max(nw.y, Math.min(...ys)) * n);
      const y1 = Math.floor(Math.min(se.y, Math.max(...ys)) * n);
      const level = levelFor(sheet, z, x0, y0, outline);
      const area = outline.map((c) => ({ x: c.x * n, y: c.y * n }));
      for (const [key, img] of level.tiles) {
        const [x, y] = key.split("/").map(Number);
        if (x < x0 - 1 || x > x1 + 1 || y < y0 - 1 || y > y1 + 1) {
          removeTile(img);
          level.tiles.delete(key);
        }
      }
      for (let x = x0; x <= x1; x++) {
        for (let y = y0; y <= y1; y++) {
          const key = `${x}/${y}`;
          // Els fulls estan girats: a les cantonades hi ha imatges que no toquen el plànol i que potser ni existeixen.
          if (level.tiles.has(key) || !touches(area, x, y)) continue;
          const img = document.createElement("img");
          img.alt = "";
          // Les imatges fan un píxel de més (vegeu styles.css) perquè no es vegin ratlles entre l'una i l'altra.
          img.style.left = `${(x - level.x0) * TILE - 0.5}px`;
          img.style.top = `${(y - level.y0) * TILE - 0.5}px`;
          img.onload = () => {
            img.classList.add("ok");
            settle();
          };
          img.onerror = settle;
          img.src = plan.tile(z, x, y);
          level.el.append(img);
          level.tiles.set(key, img);
        }
      }
    }
    place();
    settle();
  }

  const onMove = () => {
    place();
    // Mentre el mapa es mou, les imatges noves es demanen com a molt cada 150 ms.
    timer ||= window.setTimeout(() => {
      timer = 0;
      load();
    }, 150);
  };

  return {
    show(oldMap) {
      if (oldMap === current) return;
      sheets.forEach((s) => s.levels.forEach(removeLevel));
      map.off("move", onMove);
      window.clearTimeout(timer);
      timer = 0;
      failed = false;
      current = oldMap;
      sheets = (oldMap?.plans ?? []).map((plan) => ({
        plan,
        el: document.createElement("div"),
        levels: [],
      }));
      root.replaceChildren(...sheets.map((s) => s.el));
      if (!oldMap) {
        root.remove();
        return;
      }
      root.style.background = oldMap.paper;
      map.getCanvasContainer().prepend(root);
      map.on("move", onMove);
      load();
    },
  };
}
