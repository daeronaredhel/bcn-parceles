// Filtre per etiquetes i llista de parcel·les que el compleixen.
import { useMemo, useState } from "react";
import { DEFAULT_NOTE_COLOR } from "../config";
import { renameTag } from "../lib/notes";
import { bboxOf } from "../lib/parcelIndex";
import { filteredNotes, isFilterActive, norm, requestFlyTo, setState, tagCounts, useAppState } from "../lib/store";
import { Icon } from "./Icon";

export function FilterSheet() {
  const panel = useAppState((s) => s.panel);
  const notes = useAppState((s) => s.notes);
  const filter = useAppState((s) => s.filter);
  const [editing, setEditing] = useState<string | null>(null);
  const [tagQuery, setTagQuery] = useState("");

  const counts = useMemo(() => tagCounts(notes), [notes]);
  const list = useMemo(
    () =>
      filteredNotes(notes, filter).sort((a, b) =>
        (a.title || "\uffff").localeCompare(b.title || "\uffff", "ca") || a.ref.localeCompare(b.ref),
      ),
    [notes, filter],
  );
  if (panel !== "filtre") return null;

  const active = isFilterActive(filter);
  const visibleTags = tagQuery.trim() ? counts.filter((c) => norm(c.tag).includes(norm(tagQuery.trim()))) : counts;

  const toggle = (tag: string) => {
    const tags = filter.tags.includes(tag) ? filter.tags.filter((t) => t !== tag) : [...filter.tags, tag];
    setState({ filter: { ...filter, tags } });
  };

  const open = (ref: string) => {
    const b = notes.get(ref)?.bbox ?? bboxOf(ref);
    setState({ selectedRef: ref, selectedInfo: null, panel: null });
    if (b) requestFlyTo(b);
  };

  return (
    <section className="sheet panel-sheet" aria-label="Filtre per etiquetes">
      <header className="sheet-head">
        <h2>Etiquetes</h2>
        <button className="icon-btn" aria-label="Tanca" onClick={() => setState({ panel: null })}>
          <Icon name="close" />
        </button>
      </header>
      <div className="sheet-body">
        {counts.length === 0 ? (
          <p className="muted">
            Encara no has posat cap etiqueta. Toca una parcel·la del mapa, escriu-hi una etiqueta i la podràs fer servir per
            filtrar.
          </p>
        ) : (
          <>
            {counts.length > 8 && (
              <input
                className="text-input"
                type="search"
                placeholder="Busca una etiqueta"
                value={tagQuery}
                onChange={(e) => setTagQuery(e.target.value)}
              />
            )}
            <ul className="tag-list">
              {visibleTags.map(({ tag, count }) => (
                <li key={tag}>
                  {editing === tag ? (
                    <TagRename tag={tag} onDone={() => setEditing(null)} />
                  ) : (
                    <>
                      <label className="check">
                        <input type="checkbox" checked={filter.tags.includes(tag)} onChange={() => toggle(tag)} />
                        <span className="grow">{tag}</span>
                        <span className="muted">{count}</span>
                      </label>
                      <button className="icon-btn small" aria-label={`Canvia el nom de ${tag}`} onClick={() => setEditing(tag)}>
                        <Icon name="edit" size={16} />
                      </button>
                    </>
                  )}
                </li>
              ))}
            </ul>

            {filter.tags.length > 1 && (
              <div className="segmented" role="radiogroup" aria-label="Com combinar les etiquetes">
                <button
                  role="radio"
                  aria-checked={filter.mode === "any"}
                  className={filter.mode === "any" ? "on" : ""}
                  onClick={() => setState({ filter: { ...filter, mode: "any" } })}
                >
                  Alguna d'aquestes
                </button>
                <button
                  role="radio"
                  aria-checked={filter.mode === "all"}
                  className={filter.mode === "all" ? "on" : ""}
                  onClick={() => setState({ filter: { ...filter, mode: "all" } })}
                >
                  Totes alhora
                </button>
              </div>
            )}

            <label className="switch">
              <input
                type="checkbox"
                checked={filter.hide}
                onChange={(e) => setState({ filter: { ...filter, hide: e.target.checked } })}
              />
              <span className="grow">Amaga del mapa les parcel·les que no tenen les etiquetes triades</span>
            </label>

            {active && (
              <button className="btn" onClick={() => setState({ filter: { ...filter, tags: [] } })}>
                Treu el filtre
              </button>
            )}
          </>
        )}

        <h3 className="list-title">
          {active ? "Parcel·les amb aquestes etiquetes" : "Totes les teves fitxes"} ({list.length})
        </h3>
        {list.length === 0 && <p className="muted">Cap parcel·la.</p>}
        <ul className="note-list">
          {list.map((n) => (
            <li key={n.ref}>
              <button onClick={() => open(n.ref)}>
                <span className="dot" style={{ background: n.color ?? DEFAULT_NOTE_COLOR }} />
                <span className="grow">
                  <span className="title">{n.title || "Sense títol"}</span>
                  <span className="muted small">
                    {n.ref}
                    {n.tags.length > 0 && ` · ${n.tags.join(", ")}`}
                  </span>
                </span>
                <Icon name="chevronRight" size={18} />
              </button>
            </li>
          ))}
        </ul>
      </div>
    </section>
  );
}

function TagRename({ tag, onDone }: { tag: string; onDone: () => void }) {
  const [value, setValue] = useState(tag);
  const [confirmDelete, setConfirmDelete] = useState(false);
  if (confirmDelete) {
    return (
      <div className="confirm wrap">
        <span>Es traurà l'etiqueta «{tag}» de totes les fitxes.</span>
        <button
          className="btn danger"
          onClick={() => {
            void renameTag(tag, "");
            onDone();
          }}
        >
          Treu-la
        </button>
        <button className="btn" onClick={() => setConfirmDelete(false)}>
          Cancel·la
        </button>
      </div>
    );
  }
  return (
    <div className="rename">
      <input className="text-input" value={value} autoFocus onChange={(e) => setValue(e.target.value)} aria-label="Nou nom" />
      <button
        className="btn primary"
        onClick={() => {
          if (value.trim() && value.trim() !== tag) void renameTag(tag, value);
          onDone();
        }}
      >
        Desa
      </button>
      <button className="icon-btn small" aria-label="Treu l'etiqueta de totes les fitxes" onClick={() => setConfirmDelete(true)}>
        <Icon name="trash" size={16} />
      </button>
      <button className="icon-btn small" aria-label="Cancel·la" onClick={onDone}>
        <Icon name="close" size={16} />
      </button>
    </div>
  );
}
