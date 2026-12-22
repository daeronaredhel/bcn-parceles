// Selector de vista (mapa, ortofoto actual, ortofoto històrica, plànols antics, 3D), any del plànol antic
// i resum del filtre actiu.
import { HIST_YEAR } from "../config";
import { filteredNotes, isFilterActive, setState, showToast, useAppState, type ViewMode } from "../lib/store";
import { OLD_MAPS } from "../map/oldMaps";
import { Icon } from "./Icon";

const VIEWS: { id: ViewMode; label: string; online: boolean }[] = [
  { id: "mapa", label: "Mapa", online: false },
  { id: "orto", label: "Ortofoto", online: true },
  { id: "historica", label: HIST_YEAR, online: true },
  { id: "antics", label: "Antics", online: true },
  { id: "3d", label: "3D", online: true },
];

export function ViewSwitcher() {
  const view = useAppState((s) => s.view);
  const online = useAppState((s) => s.online);
  return (
    <div className="views" role="tablist" aria-label="Vista del mapa">
      {VIEWS.map((v) => (
        <button
          key={v.id}
          role="tab"
          aria-selected={view === v.id}
          className={view === v.id ? "on" : ""}
          onClick={() => {
            if (v.online && !online && v.id !== view) {
              showToast("Aquesta vista necessita connexió a internet.");
              return;
            }
            setState({ view: v.id });
          }}
          title={v.online ? "Necessita connexió" : "Funciona sense connexió"}
        >
          {v.label}
          {v.online && !online && <span className="off-dot" aria-label="sense connexió" />}
        </button>
      ))}
    </div>
  );
}

/** Any del plànol, només a la vista «Antics». */
export function YearSwitcher() {
  const view = useAppState((s) => s.view);
  const oldMap = useAppState((s) => s.oldMap);
  if (view !== "antics") return null;
  return (
    <div className="years">
      <div className="views" role="tablist" aria-label="Any del plànol">
        {OLD_MAPS.map((m) => (
          <button
            key={m.year}
            role="tab"
            aria-selected={m === oldMap}
            className={m === oldMap ? "on" : ""}
            onClick={() => setState({ oldMap: m })}
          >
            {m.year}
          </button>
        ))}
      </div>
      <p>{oldMap.title}</p>
    </div>
  );
}

export function FilterPill() {
  const notes = useAppState((s) => s.notes);
  const filter = useAppState((s) => s.filter);
  if (!isFilterActive(filter)) return null;
  const n = filteredNotes(notes, filter).length;
  return (
    <div className="filter-pill">
      <button className="grow" onClick={() => setState({ panel: "filtre" })}>
        <Icon name="tag" size={16} />
        <span>
          {filter.tags.length === 1 ? filter.tags[0] : `${filter.tags.length} etiquetes`} · {n}{" "}
          {n === 1 ? "parcel·la" : "parcel·les"}
          {filter.hide ? "" : " (les altres es veuen)"}
        </span>
      </button>
      <button
        className="icon-btn small"
        aria-label="Treu el filtre"
        onClick={() => setState({ filter: { ...filter, tags: [] } })}
      >
        <Icon name="close" size={16} />
      </button>
    </div>
  );
}
