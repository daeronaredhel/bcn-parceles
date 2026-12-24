// Selector de vista (mapa, ortofoto actual, ortofotos històriques, plànols antics, 3D), anys de les ortofotos i
// dels plànols antics, i resum del filtre actiu.
import { useLayoutEffect, useRef } from "react";
import { HIST_ORTHOS } from "../config";
import { filteredNotes, isFilterActive, setState, showToast, useAppState, type ViewMode } from "../lib/store";
import { TIMELINE, isRecreation } from "../map/timeline";
import { Icon } from "./Icon";

/** La pestanya de l'ortofoto històrica porta l'any que s'ha triat. */
const VIEWS: { id: ViewMode; label: string | null; online: boolean }[] = [
  { id: "mapa", label: "Mapa", online: false },
  { id: "orto", label: "Ortofoto", online: true },
  { id: "historica", label: null, online: true },
  { id: "antics", label: "Antics", online: true },
  { id: "3d", label: "3D", online: true },
];

export function ViewSwitcher() {
  const view = useAppState((s) => s.view);
  const histOrtho = useAppState((s) => s.histOrtho);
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
          {v.label ?? histOrtho.year}
          {v.online && !online && <span className="off-dot" aria-label="sense connexió" />}
        </button>
      ))}
    </div>
  );
}

/** Anys de la vista oberta: els de les ortofotos històriques o els dels plànols i les recreacions. */
export function YearSwitcher() {
  const view = useAppState((s) => s.view);
  if (view === "historica") return <HistYears />;
  return view === "antics" ? <Timeline /> : null;
}

/** Els anys de les ortofotos històriques: són pocs i hi caben tots. */
function HistYears() {
  const histOrtho = useAppState((s) => s.histOrtho);
  return (
    <div className="years few">
      <div className="strip" role="tablist" aria-label="Any de l'ortofoto">
        {HIST_ORTHOS.map((o) => (
          <button
            key={o.year}
            role="tab"
            aria-selected={o === histOrtho}
            className={o === histOrtho ? "on" : ""}
            onClick={() => setState({ histOrtho: o })}
          >
            {o.year}
          </button>
        ))}
      </div>
      <p>{histOrtho.title}</p>
    </div>
  );
}

/** Una tira d'anys que es llisca amb el dit, amb fletxes per anar d'un en un. */
function Timeline() {
  const moment = useAppState((s) => s.moment);
  const index = TIMELINE.indexOf(moment);
  const strip = useRef<HTMLDivElement>(null);
  const opened = useRef(false);

  // L'any triat queda al mig de la tira.
  useLayoutEffect(() => {
    const el = strip.current!;
    const year = el.children[index] as HTMLElement;
    el.scrollTo({
      left: year.offsetLeft - (el.clientWidth - year.offsetWidth) / 2,
      behavior: opened.current ? "smooth" : "instant",
    });
    opened.current = true;
  }, [index]);

  const arrow = (step: number, icon: string, label: string) => (
    <button
      className="icon-btn small"
      aria-label={label}
      disabled={!TIMELINE[index + step]}
      onClick={() => setState({ moment: TIMELINE[index + step] })}
    >
      <Icon name={icon} size={18} />
    </button>
  );

  return (
    <div className="years">
      <div className="timeline">
        {arrow(-1, "chevronLeft", "Any anterior")}
        <div className="strip" ref={strip} role="tablist" aria-label="Any">
          {TIMELINE.map((m) => (
            <button
              key={m.year}
              role="tab"
              aria-selected={m === moment}
              className={m === moment ? "on" : ""}
              onClick={() => setState({ moment: m })}
            >
              {m.year}
            </button>
          ))}
        </div>
        {arrow(1, "chevronRight", "Any següent")}
      </div>
      <p>
        {isRecreation(moment) && <b>Recreació. </b>}
        {moment.title}
      </p>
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
