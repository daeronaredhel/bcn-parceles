// Estat de l'app compartit entre el mapa i els panells.
import { useSyncExternalStore } from "react";
import type { BBox, ParcelNote } from "./db";
import type { OfflineStatus, Progress } from "./offline";
import { DEFAULT_HIST_ORTHO, type HistOrtho } from "../config";
import { DEFAULT_MOMENT, type Moment } from "../map/timeline";

export type ViewMode = "mapa" | "orto" | "historica" | "antics" | "3d";
export type Panel = null | "filtre" | "menu";

export interface FilterState {
  tags: string[];
  /** "any": té alguna de les etiquetes; "all": les té totes. */
  mode: "any" | "all";
  /** Amaga del mapa les parcel·les que no compleixen el filtre. */
  hide: boolean;
}

export interface SelectedInfo {
  area: number | null;
  dte: string | null;
}

export interface AppState {
  notes: Map<string, ParcelNote>;
  notesLoaded: boolean;
  selectedRef: string | null;
  selectedInfo: SelectedInfo | null;
  view: ViewMode;
  /** Plànol o recreació que s'ha triat a la vista «Antics». */
  moment: Moment;
  /** Ortofoto que s'ha triat a la vista històrica. */
  histOrtho: HistOrtho;
  filter: FilterState;
  panel: Panel;
  /** Petició perquè el mapa s'hi apropi (el número canvia a cada petició). */
  flyTo: { seq: number; bbox: BBox } | null;
  toast: { seq: number; text: string } | null;
  online: boolean;
  /** Estat dels mapes descarregats per fer servir l'app sense connexió. */
  offline: OfflineStatus | null;
  /** Progrés de la descàrrega en curs. */
  download: Progress | null;
  downloadError: string | null;
  /** El navegador ofereix instal·lar l'app. */
  canInstall: boolean;
  /** Hi ha una versió nova de l'app a punt. */
  needRefresh: boolean;
}

let state: AppState = {
  notes: new Map(),
  notesLoaded: false,
  selectedRef: null,
  selectedInfo: null,
  view: "mapa",
  moment: DEFAULT_MOMENT,
  histOrtho: DEFAULT_HIST_ORTHO,
  filter: { tags: [], mode: "any", hide: true },
  panel: null,
  flyTo: null,
  toast: null,
  online: typeof navigator === "undefined" ? true : navigator.onLine,
  offline: null,
  download: null,
  downloadError: null,
  canInstall: false,
  needRefresh: false,
};

const listeners = new Set<() => void>();

export function getState(): AppState {
  return state;
}

export function setState(patch: Partial<AppState> | ((s: AppState) => Partial<AppState>)) {
  const p = typeof patch === "function" ? patch(state) : patch;
  state = { ...state, ...p };
  listeners.forEach((l) => l());
}

export function subscribe(l: () => void) {
  listeners.add(l);
  return () => listeners.delete(l);
}

export function useAppState<T>(selector: (s: AppState) => T): T {
  return useSyncExternalStore(subscribe, () => selector(state), () => selector(state));
}

let seq = 0;
export function showToast(text: string) {
  setState({ toast: { seq: ++seq, text } });
}

export function requestFlyTo(bbox: BBox) {
  setState({ flyTo: { seq: ++seq, bbox } });
}

/** Totes les etiquetes en ús, ordenades, amb el nombre de parcel·les de cadascuna. */
export function tagCounts(notes: Map<string, ParcelNote>): { tag: string; count: number }[] {
  const counts = new Map<string, number>();
  for (const n of notes.values()) for (const t of n.tags) counts.set(t, (counts.get(t) ?? 0) + 1);
  return [...counts.entries()]
    .map(([tag, count]) => ({ tag, count }))
    .sort((a, b) => a.tag.localeCompare(b.tag, "ca"));
}

/** Fitxes que compleixen el filtre d'etiquetes (totes si no n'hi ha cap de triada). */
export function filteredNotes(notes: Map<string, ParcelNote>, filter: FilterState): ParcelNote[] {
  const all = [...notes.values()];
  if (filter.tags.length === 0) return all;
  return all.filter((n) =>
    filter.mode === "any"
      ? filter.tags.some((t) => n.tags.includes(t))
      : filter.tags.every((t) => n.tags.includes(t)),
  );
}

export function isFilterActive(filter: FilterState) {
  return filter.tags.length > 0;
}

/** Normalitza text per cercar sense majúscules ni accents. */
export function norm(s: string): string {
  return s
    .toLocaleLowerCase("ca")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/ŀ/g, "l");
}
