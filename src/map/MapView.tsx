// El mapa. Escolta l'estat de l'app (fitxes, filtre, selecció, vista) i l'aplica a l'estil.
import type { FeatureCollection } from "geojson";
import { useCallback, useEffect, useRef, useState } from "react";
import {
  GeolocateControl,
  Map as MLMap,
  NavigationControl,
  type GeoJSONSource,
  type PointLike,
  type RasterTileSource,
  type VectorTileSource,
} from "maplibre-gl";
import "maplibre-gl/dist/maplibre-gl.css";
import { BCN_CENTER, BCN_MAX_BOUNDS, DEFAULT_NOTE_COLOR, HIST_ORTHOS, PARCEL_MIN_ZOOM } from "../config";
import type { ParcelNote } from "../lib/db";
import { bboxCenter } from "../lib/parcelIndex";
import {
  filteredNotes,
  getState,
  isFilterActive,
  requestFlyTo,
  setState,
  showToast,
  useAppState,
  type FilterState,
  type ViewMode,
} from "../lib/store";
import { createOldMapLayer, type OldMapLayer } from "./oldMapLayer";
import { OLD_MAPS } from "./oldMaps";
import { ensurePmtilesProtocol, registerPmtiles } from "./pmtiles";
import { NO_RECREATION, RECREATION_LAYER_IDS, RECREATION_SOURCE, loadRecreation } from "./recreations";
import {
  BASE_LAYER_IDS,
  BUILDING_COLOR,
  LABEL_LAYER_IDS,
  LAYER,
  NOTES_SOURCE,
  PARCEL_LINES,
  SELECTED_COLOR,
  TRANSPARENT,
  buildStyle,
  colorExpression,
  histOrthoId,
  oldMapCreditId,
  refsFilter,
  selectedFilter,
  viewVisibility,
  type StyleSources,
} from "./style";
import { isRecreation } from "./timeline";

/** Espera abans de cada nou intent de llegir el que ha fallat (després del quart, sempre la darrera). */
const RETRY_DELAYS = [1500, 4000, 10_000, 30_000];

/** Teselles o fitxers d'una font del mapa que no han arribat i s'han de tornar a demanar. */
interface Retry {
  timer: number;
  attempts: number;
  lastError: number;
  tiles: Map<string, { x: number; y: number; z: number }>;
}

/** Temps que es dona al mòbil per tornar la memòria gràfica al mapa abans de crear-ne un de nou. */
const RESTORE_WAIT = 6000;

/**
 * Píxels del mapa per cada punt de pantalla. Molts mòbils en tenen 3; amb 2 el mapa es veu igual de net
 * i va més lleuger, i al 3D, amb 1,5, els volums no esgoten la memòria gràfica del mòbil.
 */
const pixelRatioFor = (view: ViewMode) => Math.min(window.devicePixelRatio || 1, view === "3d" ? 1.5 : 2);

/**
 * Aplica canvis a l'estil del mapa sense que un error pugui tombar l'app. MapLibre en llença si l'estil
 * no hi és (el mòbil ha tret la memòria gràfica al mapa) o encara s'està carregant; quan torna a estar
 * a punt, «style.load» fa augmentar styleRev i els canvis es tornen a aplicar.
 */
function safely(what: string, fn: () => void) {
  try {
    fn();
  } catch (err) {
    console.warn(`Mapa (${what}):`, err);
  }
}

const CAMERA_KEY = "bcn-camera";

function savedCamera(): { center: [number, number]; zoom: number } | null {
  try {
    const c = JSON.parse(localStorage.getItem(CAMERA_KEY) ?? "null");
    if (c && Array.isArray(c.center) && typeof c.zoom === "number") return c;
  } catch {
    /* res */
  }
  return null;
}

/** Referència al mapa per a altres components (p. ex. per saber on mira). */
export const mapHandle: { current: MLMap | null } = { current: null };

export function MapView({
  sources,
  onBroken,
}: {
  sources: StyleSources;
  /** S'avisa quan el mapa ha perdut la memòria gràfica i no l'ha recuperada: cal crear-ne un de nou. */
  onBroken?: () => void;
}) {
  const containerRef = useRef<HTMLDivElement>(null);
  const compassRef = useRef<NavigationControl | null>(null);
  const oldMapLayer = useRef<OldMapLayer | null>(null);
  const onBrokenRef = useRef(onBroken);
  useEffect(() => {
    onBrokenRef.current = onBroken;
  });
  /** Fonts del mapa amb lectures fallides, per tornar-les a provar. */
  const retries = useRef(new Map<string, Retry>());
  const [map, setMap] = useState<MLMap | null>(null);
  /** Augmenta quan es torna a carregar l'estil, per tornar-hi a aplicar colors, filtres i vista. */
  const [styleRev, setStyleRev] = useState(0);

  /**
   * Torna a llegir el que ha fallat d'una font, sense tocar la resta del mapa: si el fitxer no s'havia
   * pogut obrir, es torna a obrir; si només han fallat algunes teselles, es tornen a demanar aquestes.
   */
  const recoverSource = useCallback((m: MLMap, id: string) => {
    if (!m.style) return;
    const src = m.getSource<VectorTileSource | RasterTileSource>(id);
    if (!src || (src.type !== "vector" && src.type !== "raster")) return;
    const r = retries.current.get(id);
    if (!src.tiles?.length) {
      if (src.url) src.setUrl(src.url);
    } else if (r?.tiles.size) {
      m.refreshTiles(id, [...r.tiles.values()]);
    }
    r?.tiles.clear();
  }, []);

  /** Programa un nou intent per a una font que ha fallat, cada cop més espaiat. */
  const scheduleRecovery = useCallback(
    (m: MLMap, id: string, tile?: { x: number; y: number; z: number }) => {
      const r: Retry = retries.current.get(id) ?? { timer: 0, attempts: 0, lastError: 0, tiles: new Map() };
      retries.current.set(id, r);
      if (tile) r.tiles.set(`${tile.z}/${tile.x}/${tile.y}`, { x: tile.x, y: tile.y, z: tile.z });
      const now = Date.now();
      if (now - r.lastError > 60_000) r.attempts = 0; // feia estona que anava bé
      r.lastError = now;
      // Sense connexió no cal insistir: es torna a provar quan torna (esdeveniment «online»).
      if (r.timer || !navigator.onLine) return;
      r.timer = window.setTimeout(
        () => {
          r.timer = 0;
          r.attempts++;
          safely(`recuperar ${id}`, () => recoverSource(m, id));
        },
        RETRY_DELAYS[Math.min(r.attempts, RETRY_DELAYS.length - 1)],
      );
    },
    [recoverSource],
  );

  const notes = useAppState((s) => s.notes);
  const filter = useAppState((s) => s.filter);
  const selectedRef = useAppState((s) => s.selectedRef);
  const view = useAppState((s) => s.view);
  const moment = useAppState((s) => s.moment);
  const histOrtho = useAppState((s) => s.histOrtho);
  const flyTo = useAppState((s) => s.flyTo);
  // Què hi ha sota les parcel·les a la vista «Antics»: un plànol o una recreació.
  const plan = view === "antics" && !isRecreation(moment) ? moment : null;
  const recreation = view === "antics" && isRecreation(moment) ? moment : null;
  /** Augmenta quan torna la connexió, si hi havia una recreació que no s'havia pogut baixar. */
  const [recreationTry, setRecreationTry] = useState(0);
  const parcelLines = PARCEL_LINES[recreation ? "recreacio" : plan ? "planol" : viewVisibility(view).imagery ? "ortofoto" : "mapa"];

  // Crear el mapa (una sola vegada).
  useEffect(() => {
    ensurePmtilesProtocol();
    for (const url of [sources.basemapUrl, sources.parcelsUrl, sources.buildingsUrl]) registerPmtiles(url);
    const cam = savedCamera();
    const m = new MLMap({
      container: containerRef.current!,
      style: buildStyle(sources),
      center: cam?.center ?? BCN_CENTER,
      zoom: cam?.zoom ?? 14,
      minZoom: 11,
      maxZoom: 20,
      maxBounds: BCN_MAX_BOUNDS,
      maxPitch: 60,
      pixelRatio: pixelRatioFor(getState().view),
      attributionControl: { compact: true },
      dragRotate: false,
      pitchWithRotate: false,
      fadeDuration: 150,
    });
    m.touchZoomRotate.disableRotation();
    m.touchPitch.disable();
    m.keyboard.disableRotation();
    m.addControl(
      new GeolocateControl({
        positionOptions: { enableHighAccuracy: true },
        trackUserLocation: true,
        fitBoundsOptions: { maxZoom: 17 },
      }),
      "bottom-right",
    );

    m.on("moveend", () => {
      const c = m.getCenter();
      localStorage.setItem(CAMERA_KEY, JSON.stringify({ center: [c.lng, c.lat], zoom: m.getZoom() }));
    });

    m.on("click", (e) => {
      if (!m.style) return; // el mapa s'està recuperant
      const zoom = m.getZoom();
      const pad = 12;
      const box: [PointLike, PointLike] = [
        [e.point.x - pad, e.point.y - pad],
        [e.point.x + pad, e.point.y + pad],
      ];
      // Punts de les fitxes (quan el mapa està allunyat).
      if (zoom < 15.5) {
        const pts = m.queryRenderedFeatures(box, { layers: [LAYER.points] });
        const ref = pts[0]?.properties?.ref as string | undefined;
        if (ref) {
          const note = getState().notes.get(ref);
          setState({ selectedRef: ref, selectedInfo: null });
          if (note?.bbox) requestFlyTo(note.bbox);
          return;
        }
      }
      if (zoom < PARCEL_MIN_ZOOM) {
        m.easeTo({ center: e.lngLat, zoom: 16, duration: 700 });
        return;
      }
      const layers: string[] = [LAYER.fill];
      if (getState().view === "3d" && m.getLayer(LAYER.buildings)) layers.unshift(LAYER.buildings);
      const feats = m.queryRenderedFeatures(e.point, { layers });
      const f = feats[0];
      if (!f) {
        setState({ selectedRef: null, selectedInfo: null });
        return;
      }
      if (f.layer.id === LAYER.buildings) {
        const ref = f.properties?.ref as string | undefined;
        const parcel = feats.find((x) => x.layer.id === LAYER.fill && x.properties?.id === ref);
        if (ref) {
          setState({
            selectedRef: ref,
            selectedInfo: parcel
              ? { area: Number(parcel.properties.area) || null, dte: (parcel.properties.dte as string) ?? null }
              : null,
          });
        }
        return;
      }
      setState({
        selectedRef: f.properties.id as string,
        selectedInfo: { area: Number(f.properties.area) || null, dte: (f.properties.dte as string) ?? null },
      });
    });

    m.on("error", (e) => {
      // Una tesel·la o un fitxer que no arriba (p. ex. un tall de xarxa) no és greu: es torna a provar.
      const { sourceId, tile } = e as {
        sourceId?: string;
        tile?: { tileID?: { canonical?: { x: number; y: number; z: number } } };
      };
      if (sourceId) scheduleRecovery(m, sourceId, tile?.tileID?.canonical);
      console.warn("Mapa:", e.error?.message ?? e);
    });

    // Quan torna la connexió, es tornen a llegir de seguida les fonts que havien fallat.
    const onOnline = () => {
      for (const [id, r] of retries.current) {
        if (!r.lastError) continue;
        window.clearTimeout(r.timer);
        r.timer = 0;
        r.attempts = 0;
        safely(`recuperar ${id}`, () => recoverSource(m, id));
      }
    };
    window.addEventListener("online", onOnline);

    // Cada cop que l'estil acaba de carregar (també després de recuperar la memòria gràfica), es tornen a
    // aplicar els colors, els filtres i la vista.
    m.on("style.load", () => setStyleRev((r) => r + 1));

    // Si el mòbil es queda sense memòria gràfica (sobretot al 3D), el mapa en perd el contingut. MapLibre el
    // recupera quan el sistema li torna la memòria; si no passa aviat, es crea un mapa nou (sense tocar les
    // fitxes obertes). Es torna al mapa pla perquè el 3D no ho torni a provocar.
    let contextLost = false;
    let restoreTimer = 0;
    const waitForRestore = () => {
      window.clearTimeout(restoreTimer);
      // Amb l'app en segon pla, el mòbil sol tornar la memòria quan es torna a obrir: s'espera fins llavors.
      if (document.visibilityState !== "visible") return;
      restoreTimer = window.setTimeout(() => {
        if (contextLost && document.visibilityState === "visible") onBrokenRef.current?.();
      }, RESTORE_WAIT);
    };
    m.on("webglcontextlost", () => {
      contextLost = true;
      // MapLibre també ho anuncia quan reinicia els seus «workers», i ho resol a l'instant: es mira si dura.
      window.setTimeout(() => {
        if (!contextLost) return;
        if (getState().view === "3d") {
          setState({ view: "mapa" });
          showToast("El 3D ha esgotat la memòria gràfica del mòbil. Torno al mapa pla.");
        } else {
          showToast("El mòbil s'ha quedat sense memòria gràfica. Torno a dibuixar el mapa…");
        }
        waitForRestore();
      }, 0);
    });
    m.on("webglcontextrestored", () => {
      contextLost = false;
      window.clearTimeout(restoreTimer);
    });
    const onVisibility = () => {
      if (contextLost) waitForRestore();
    };
    document.addEventListener("visibilitychange", onVisibility);

    oldMapLayer.current = createOldMapLayer(m, (failed) =>
      showToast(`No s'ha pogut carregar el plànol de ${failed.year}. Torna-ho a provar més tard.`),
    );

    m.on("load", () => setMap(m));
    mapHandle.current = m;
    // Accés per a proves des de la consola del navegador.
    (window as unknown as { __mapa?: MLMap }).__mapa = m;
    return () => {
      window.removeEventListener("online", onOnline);
      document.removeEventListener("visibilitychange", onVisibility);
      window.clearTimeout(restoreTimer);
      for (const r of retries.current.values()) window.clearTimeout(r.timer);
      retries.current.clear();
      safely("tancar el plànol antic", () => oldMapLayer.current?.show(null));
      oldMapLayer.current = null;
      if (mapHandle.current === m) mapHandle.current = null;
      // Un mapa que ha perdut la memòria gràfica pot fallar en tancar-se: no ha d'impedir crear-ne un de nou.
      safely("tancar el mapa", () => m.remove());
    };
    // L'estil només es construeix en crear el mapa.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Colors, filtre i punts de les fitxes.
  useEffect(() => {
    if (!map) return;
    safely("colors", () => applyNotes(map, notes, filter, selectedRef));
  }, [map, notes, filter, selectedRef, styleRev]);

  // Parcel·la seleccionada.
  useEffect(() => {
    if (!map) return;
    safely("selecció", () => {
      map.setFilter(LAYER.sel, selectedFilter(selectedRef));
      map.setFilter(LAYER.selCasing, selectedFilter(selectedRef));
    });
    if (!selectedRef || getState().selectedInfo) return;
    // Si s'ha triat des d'una llista, busquem l'àrea i el districte quan el mapa hi arribi.
    const fill = () => {
      if (!map.style) return;
      const f = map.querySourceFeatures("parceles", {
        sourceLayer: "parceles",
        filter: ["==", ["get", "id"], selectedRef],
      })[0];
      if (f && getState().selectedRef === selectedRef && !getState().selectedInfo) {
        setState({ selectedInfo: { area: Number(f.properties.area) || null, dte: (f.properties.dte as string) ?? null } });
      }
    };
    safely("dades de la parcel·la", fill);
    map.once("idle", fill);
    return () => {
      map.off("idle", fill);
    };
  }, [map, selectedRef, styleRev]);

  // Vista: mapa, ortofoto actual, ortofoto històrica, plànols antics o 3D.
  useEffect(() => {
    if (!map) return;
    const v = viewVisibility(view);
    let hasBuildings = false;
    safely("vista", () => {
      const vis = (id: string, on: boolean) => {
        if (map.getLayer(id)) map.setLayoutProperty(id, "visibility", on ? "visible" : "none");
      };
      hasBuildings = !!map.getLayer(LAYER.buildings);
      for (const id of BASE_LAYER_IDS) vis(id, v.base && !(id === "buildings" && v.buildings && hasBuildings));
      vis(LAYER.orto, v.orto);
      for (const o of HIST_ORTHOS) vis(histOrthoId(o), v.ortoHist && o === histOrtho);
      vis(LAYER.buildings, v.buildings);
      for (const id of LABEL_LAYER_IDS) vis(id, v.labels);
      // Les icones de botigues i serveis només a la vista de mapa.
      vis("pois", view === "mapa");
      map.setPaintProperty(LAYER.line, "line-color", parcelLines.line);
      map.setPaintProperty(LAYER.line, "line-opacity", parcelLines.lineOpacity);
      map.setPaintProperty(LAYER.illes, "line-color", parcelLines.illes);
      map.setPaintProperty(LAYER.illes, "line-opacity", parcelLines.illesOpacity);
      map.setPaintProperty(LAYER.fill, "fill-opacity", v.imagery ? 0.35 : 0.45);
    });
    safely("resolució", () => {
      const ratio = pixelRatioFor(view);
      if (map.getPixelRatio() !== ratio) map.setPixelRatio(ratio);
    });
    // Si els edificis havien fallat (p. ex. l'app es va obrir sense connexió), es tornen a provar en entrar al 3D.
    if (view === "3d" && retries.current.has("edificis")) {
      safely("recuperar edificis", () => recoverSource(map, "edificis"));
    }

    // La brúixola només té sentit a la vista 3D (on el mapa es pot girar i inclinar).
    if (view === "3d" && !compassRef.current) {
      compassRef.current = new NavigationControl({ showZoom: false, visualizePitch: true });
      map.addControl(compassRef.current, "bottom-right");
    } else if (view !== "3d" && compassRef.current) {
      map.removeControl(compassRef.current);
      compassRef.current = null;
    }

    if (view === "3d") {
      map.dragRotate.enable();
      map.touchZoomRotate.enableRotation();
      map.touchPitch.enable();
      if (map.getPitch() < 30) map.easeTo({ pitch: 50, zoom: Math.max(map.getZoom(), 16), duration: 900 });
      if (!hasBuildings && map.style) showToast("Els volums 3D encara no estan disponibles.");
      return;
    }

    map.dragRotate.disable();
    map.touchZoomRotate.disableRotation();
    map.touchPitch.disable();
    const flatten = () => {
      if (map.getPitch() > 0 || map.getBearing() !== 0) map.easeTo({ pitch: 0, bearing: 0, duration: 600 });
    };
    flatten();
    // Si es toca el mapa mentre s'aplana, l'animació s'atura: s'acaba quan el mapa torna a quedar quiet.
    map.on("idle", flatten);
    return () => {
      map.off("idle", flatten);
    };
  }, [map, view, histOrtho, parcelLines, styleRev, recoverSource]);

  // Plànol antic que es veu sota les parcel·les.
  useEffect(() => {
    if (!map) return;
    oldMapLayer.current?.show(plan);
    safely("crèdits dels plànols", () => {
      for (const m of OLD_MAPS) {
        map.setLayoutProperty(oldMapCreditId(m), "visibility", m === plan ? "visible" : "none");
      }
    });
  }, [map, plan, styleRev]);

  // Recreació que es veu sota les parcel·les. En passar d'una a l'altra, la vella es queda fins que arriba la nova.
  useEffect(() => {
    if (!map) return;
    const setData = (data: FeatureCollection) =>
      safely("recreació", () => map.getSource<GeoJSONSource>(RECREATION_SOURCE)?.setData(data));
    safely("recreació", () => {
      for (const id of RECREATION_LAYER_IDS) map.setLayoutProperty(id, "visibility", recreation ? "visible" : "none");
    });
    if (!recreation) {
      setData(NO_RECREATION);
      return;
    }
    let current = true;
    const retry = () => setRecreationTry((n) => n + 1);
    loadRecreation(recreation).then(
      (data) => {
        if (current) setData(data);
      },
      () => {
        if (!current) return;
        setData(NO_RECREATION);
        showToast(`No s'ha pogut carregar la recreació de ${recreation.year}. Torna-ho a provar més tard.`);
        window.addEventListener("online", retry, { once: true });
      },
    );
    return () => {
      current = false;
      window.removeEventListener("online", retry);
    };
  }, [map, recreation, recreationTry, styleRev]);

  // Anar a una parcel·la.
  useEffect(() => {
    if (!map || !flyTo) return;
    const [w, s, e, n] = flyTo.bbox;
    const h = map.getContainer().clientHeight;
    safely("anar a la parcel·la", () =>
      map.fitBounds(
        [
          [w, s],
          [e, n],
        ],
        {
          padding: { top: Math.round(Math.min(150, h * 0.2)), bottom: Math.round(h * 0.5), left: 40, right: 40 },
          maxZoom: 18,
          duration: 900,
        },
      ),
    );
  }, [map, flyTo]);

  return <div ref={containerRef} className="map" aria-label="Mapa de parcel·les" />;
}

/** Colors i filtre de les fitxes a les parcel·les i als edificis, i els punts de les fitxes. */
function applyNotes(map: MLMap, notes: Map<string, ParcelNote>, filter: FilterState, selectedRef: string | null) {
  const active = isFilterActive(filter);
  const matching = active ? filteredNotes(notes, filter) : [...notes.values()];
  const matchingRefs = new Set(matching.map((n) => n.ref));
  const colors = new Map<string, string>();
  for (const n of notes.values()) {
    if (!active || matchingRefs.has(n.ref)) colors.set(n.ref, n.color ?? DEFAULT_NOTE_COLOR);
  }

  map.setPaintProperty(LAYER.fill, "fill-color", colorExpression(colors, TRANSPARENT));
  map.setPaintProperty(LAYER.notedLine, "line-color", colorExpression(colors, TRANSPARENT));
  map.setFilter(LAYER.notedLine, refsFilter(colors.keys()));

  const hide = active && filter.hide;
  const visibleFilter = hide ? refsFilter(matchingRefs) : null;
  map.setFilter(LAYER.fill, visibleFilter);
  map.setFilter(LAYER.line, visibleFilter);
  if (map.getLayer(LAYER.buildings)) {
    map.setFilter(LAYER.buildings, hide ? refsFilter(matchingRefs, "ref") : null);
    const byNote = colorExpression(colors, BUILDING_COLOR, "ref");
    map.setPaintProperty(
      LAYER.buildings,
      "fill-extrusion-color",
      selectedRef ? ["case", ["==", ["get", "ref"], selectedRef], SELECTED_COLOR, byNote] : byNote,
    );
  }

  const shown: ParcelNote[] = active ? matching : [...notes.values()];
  const features = shown
    .filter((n) => n.bbox)
    .map((n) => ({
      type: "Feature" as const,
      properties: { ref: n.ref, color: n.color ?? DEFAULT_NOTE_COLOR, title: n.title.trim() },
      geometry: { type: "Point" as const, coordinates: bboxCenter(n.bbox!) },
    }));
  (map.getSource(NOTES_SOURCE) as GeoJSONSource | undefined)?.setData({ type: "FeatureCollection", features });
}
