// El mapa. Escolta l'estat de l'app (fitxes, filtre, selecció, vista) i l'aplica a l'estil.
import { useCallback, useEffect, useRef, useState } from "react";
import {
  GeolocateControl,
  Map as MLMap,
  NavigationControl,
  addProtocol,
  setWorkerUrl,
  type GeoJSONSource,
  type PointLike,
} from "maplibre-gl";
import "maplibre-gl/dist/maplibre-gl.css";
// El «worker» de MapLibre és un fitxer a part: cal dir-li on és un cop empaquetat.
import maplibreWorkerUrl from "maplibre-gl/dist/maplibre-gl-worker.mjs?url";
import { Protocol } from "pmtiles";
import { BCN_CENTER, BCN_MAX_BOUNDS, DEFAULT_NOTE_COLOR, PARCEL_MIN_ZOOM } from "../config";
import type { ParcelNote } from "../lib/db";
import { bboxCenter } from "../lib/parcelIndex";
import { filteredNotes, getState, isFilterActive, requestFlyTo, setState, showToast, useAppState } from "../lib/store";
import { createOldMapLayer, type OldMapLayer } from "./oldMapLayer";
import { OLD_MAPS } from "./oldMaps";
import {
  BASE_LAYER_IDS,
  BUILDING_COLOR,
  LABEL_LAYER_IDS,
  LAYER,
  NOTES_SOURCE,
  SELECTED_COLOR,
  TRANSPARENT,
  buildStyle,
  colorExpression,
  oldMapCreditId,
  refsFilter,
  selectedFilter,
  viewVisibility,
  type StyleSources,
} from "./style";

let protocol: Protocol | null = null;
function ensureProtocol() {
  if (protocol) return;
  setWorkerUrl(maplibreWorkerUrl);
  protocol = new Protocol();
  addProtocol("pmtiles", protocol.tile);
}

/** Fonts de dades en fitxers PMTiles (si no es poden obrir, es torna a provar quan hi ha connexió). */
const PM_SOURCES = ["protomaps", "parceles", "edificis"];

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

export function MapView({ sources }: { sources: StyleSources }) {
  const containerRef = useRef<HTMLDivElement>(null);
  const compassRef = useRef<NavigationControl | null>(null);
  const oldMapLayer = useRef<OldMapLayer | null>(null);
  const failedSources = useRef(new Set<string>());
  const lastRecovery = useRef(0);
  const [map, setMap] = useState<MLMap | null>(null);
  /** Augmenta quan es torna a carregar l'estil, per tornar-hi a aplicar colors, filtres i vista. */
  const [styleRev, setStyleRev] = useState(0);

  /**
   * Si algun fitxer de mapa no s'ha pogut obrir (p. ex. l'app es va obrir sense connexió i sense
   * mapes descarregats), es torna a carregar l'estil quan torna la connexió.
   */
  const recoverFailedSources = useCallback(
    (m: MLMap) => {
      const failed = PM_SOURCES.some((id) => failedSources.current.has(id));
      if (!failed || !navigator.onLine || Date.now() - lastRecovery.current < 10_000) return;
      lastRecovery.current = Date.now();
      failedSources.current.clear();
      for (const url of [sources.parcelsUrl, sources.basemapUrl, sources.buildingsUrl]) {
        if (url) protocol?.tiles.delete(url);
      }
      m.once("style.load", () => setStyleRev((r) => r + 1));
      m.setStyle(buildStyle(sources), { diff: false });
    },
    [sources],
  );

  const notes = useAppState((s) => s.notes);
  const filter = useAppState((s) => s.filter);
  const selectedRef = useAppState((s) => s.selectedRef);
  const view = useAppState((s) => s.view);
  const oldMap = useAppState((s) => s.oldMap);
  const flyTo = useAppState((s) => s.flyTo);

  // Crear el mapa (una sola vegada).
  useEffect(() => {
    ensureProtocol();
    const cam = savedCamera();
    const m = new MLMap({
      container: containerRef.current!,
      style: buildStyle(sources),
      center: cam?.center ?? BCN_CENTER,
      zoom: cam?.zoom ?? 14,
      minZoom: 11,
      maxZoom: 20,
      maxBounds: BCN_MAX_BOUNDS,
      maxPitch: 70,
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
      // Les teselles que no arriben (p. ex. sense connexió) no són greus: només es registren.
      const sourceId = (e as { sourceId?: string }).sourceId;
      if (sourceId) failedSources.current.add(sourceId);
      console.warn("Mapa:", e.error?.message ?? e);
    });

    const onOnline = () => recoverFailedSources(m);
    window.addEventListener("online", onOnline);

    oldMapLayer.current = createOldMapLayer(m, (failed) =>
      showToast(`No s'ha pogut carregar el plànol de ${failed.year}. Torna-ho a provar més tard.`),
    );

    m.on("load", () => setMap(m));
    mapHandle.current = m;
    // Accés per a proves des de la consola del navegador.
    (window as unknown as { __mapa?: MLMap }).__mapa = m;
    return () => {
      window.removeEventListener("online", onOnline);
      oldMapLayer.current?.show(null);
      mapHandle.current = null;
      m.remove();
    };
    // L'estil només es construeix en crear el mapa.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Colors, filtre i punts de les fitxes.
  useEffect(() => {
    if (!map) return;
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
  }, [map, notes, filter, selectedRef, styleRev]);

  // Parcel·la seleccionada.
  useEffect(() => {
    if (!map) return;
    map.setFilter(LAYER.sel, selectedFilter(selectedRef));
    map.setFilter(LAYER.selCasing, selectedFilter(selectedRef));
    if (!selectedRef || getState().selectedInfo) return;
    // Si s'ha triat des d'una llista, busquem l'àrea i el districte quan el mapa hi arribi.
    const fill = () => {
      const f = map.querySourceFeatures("parceles", {
        sourceLayer: "parceles",
        filter: ["==", ["get", "id"], selectedRef],
      })[0];
      if (f && getState().selectedRef === selectedRef && !getState().selectedInfo) {
        setState({ selectedInfo: { area: Number(f.properties.area) || null, dte: (f.properties.dte as string) ?? null } });
      }
    };
    fill();
    map.once("idle", fill);
    return () => {
      map.off("idle", fill);
    };
  }, [map, selectedRef, styleRev]);

  // Vista: mapa, ortofoto actual, ortofoto històrica, plànols antics o 3D.
  useEffect(() => {
    if (!map) return;
    const v = viewVisibility(view);
    const vis = (id: string, on: boolean) => {
      if (map.getLayer(id)) map.setLayoutProperty(id, "visibility", on ? "visible" : "none");
    };
    // Si els edificis no s'havien pogut carregar (p. ex. l'app es va obrir sense connexió), es torna a provar.
    if (view === "3d") recoverFailedSources(map);
    const hasBuildings = !!map.getLayer(LAYER.buildings);
    for (const id of BASE_LAYER_IDS) vis(id, v.base && !(id === "buildings" && v.buildings && hasBuildings));
    vis(LAYER.orto, v.orto);
    vis(LAYER.ortoHist, v.ortoHist);
    vis(LAYER.buildings, v.buildings);
    for (const id of LABEL_LAYER_IDS) vis(id, v.labels);
    // Les icones de botigues i serveis només a la vista de mapa.
    vis("pois", view === "mapa");
    // Sobre les ortofotos, línies blanques; sobre el paper dels plànols antics, vermelles.
    const overImagery = view === "antics" ? "#c1121f" : "#ffffff";
    map.setPaintProperty(LAYER.line, "line-color", v.imagery ? overImagery : "#8b929c");
    map.setPaintProperty(LAYER.illes, "line-color", v.imagery ? overImagery : "#7c8591");
    map.setPaintProperty(LAYER.fill, "fill-opacity", v.imagery ? 0.35 : 0.45);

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
      if (map.getPitch() < 30) map.easeTo({ pitch: 60, zoom: Math.max(map.getZoom(), 16), duration: 900 });
      if (!hasBuildings) showToast("Els volums 3D encara no estan disponibles.");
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
  }, [map, view, styleRev, recoverFailedSources]);

  // Plànol antic que es veu sota les parcel·les.
  useEffect(() => {
    if (!map) return;
    const shown = view === "antics" ? oldMap : null;
    oldMapLayer.current?.show(shown);
    for (const m of OLD_MAPS) {
      map.setLayoutProperty(oldMapCreditId(m), "visibility", m === shown ? "visible" : "none");
    }
  }, [map, view, oldMap, styleRev]);

  // Anar a una parcel·la.
  useEffect(() => {
    if (!map || !flyTo) return;
    const [w, s, e, n] = flyTo.bbox;
    const h = map.getContainer().clientHeight;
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
    );
  }, [map, flyTo]);

  return <div ref={containerRef} className="map" aria-label="Mapa de parcel·les" />;
}
