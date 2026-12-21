// Barra superior: menú, cercador i botó de filtre.
import { useMemo, useRef, useState } from "react";
import { DEFAULT_NOTE_COLOR } from "../config";
import { bboxOf, searchRefs } from "../lib/parcelIndex";
import { isFilterActive, norm, requestFlyTo, setState, tagCounts, useAppState } from "../lib/store";
import { Icon } from "./Icon";

type Result =
  | { kind: "note"; ref: string; title: string; color: string; tags: string[] }
  | { kind: "tag"; tag: string; count: number }
  | { kind: "ref"; ref: string };

export function TopBar() {
  const notes = useAppState((s) => s.notes);
  const filter = useAppState((s) => s.filter);
  const [query, setQuery] = useState("");
  const [focused, setFocused] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);

  const results = useMemo<Result[]>(() => {
    const q = norm(query.trim());
    if (!q) return [];
    const out: Result[] = [];
    for (const { tag, count } of tagCounts(notes)) {
      if (norm(tag).includes(q)) out.push({ kind: "tag", tag, count });
    }
    const noteHits = [...notes.values()]
      .filter(
        (n) =>
          norm(n.title).includes(q) ||
          norm(n.notes).includes(q) ||
          n.tags.some((t) => norm(t).includes(q)) ||
          norm(n.ref).startsWith(q),
      )
      .sort((a, b) => (a.title || "\uffff").localeCompare(b.title || "\uffff", "ca"))
      .slice(0, 30);
    for (const n of noteHits) {
      out.push({ kind: "note", ref: n.ref, title: n.title, color: n.color ?? DEFAULT_NOTE_COLOR, tags: n.tags });
    }
    const noted = new Set(noteHits.map((n) => n.ref));
    for (const ref of searchRefs(query, 10)) if (!noted.has(ref)) out.push({ kind: "ref", ref });
    return out;
  }, [query, notes]);

  const close = () => {
    setQuery("");
    inputRef.current?.blur();
  };

  const goToRef = (ref: string) => {
    const bbox = notes.get(ref)?.bbox ?? bboxOf(ref);
    setState({ selectedRef: ref, selectedInfo: null, panel: null });
    if (bbox) requestFlyTo(bbox);
    close();
  };

  const pickTag = (tag: string) => {
    setState({ filter: { ...filter, tags: [tag] }, panel: "filtre", selectedRef: null });
    close();
  };

  const filterCount = filter.tags.length;
  const showResults = focused && query.trim().length > 0;

  return (
    <div className="topbar">
      <div className="searchbox">
        <button className="icon-btn" aria-label="Menú" onClick={() => setState({ panel: "menu" })}>
          <Icon name="menu" />
        </button>
        <input
          ref={inputRef}
          type="search"
          enterKeyHint="search"
          placeholder="Cerca títol, etiqueta o referència"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          onFocus={() => setFocused(true)}
          onBlur={() => setTimeout(() => setFocused(false), 150)}
          onKeyDown={(e) => {
            if (e.key === "Enter" && results[0]) {
              const r = results[0];
              if (r.kind === "tag") pickTag(r.tag);
              else goToRef(r.ref);
            }
            if (e.key === "Escape") close();
          }}
          aria-label="Cerca"
        />
        {query && (
          <button className="icon-btn" aria-label="Esborra la cerca" onClick={() => setQuery("")}>
            <Icon name="close" />
          </button>
        )}
        <button
          className={`icon-btn ${isFilterActive(filter) ? "active" : ""}`}
          aria-label="Filtra per etiquetes"
          onClick={() => setState({ panel: "filtre" })}
        >
          <Icon name="filter" />
          {filterCount > 0 && <span className="badge">{filterCount}</span>}
        </button>
      </div>
      {showResults && (
        <ul className="results" role="listbox">
          {results.length === 0 && (
            <li className="empty">
              Cap resultat. Per buscar una parcel·la sense fitxa, escriu la referència cadastral (mínim 4 caràcters).
            </li>
          )}
          {results.map((r) => (
            <li key={`${r.kind}:${r.kind === "tag" ? r.tag : r.ref}`}>
              <button
                onMouseDown={(e) => e.preventDefault()}
                onClick={() => (r.kind === "tag" ? pickTag(r.tag) : goToRef(r.ref))}
              >
                {r.kind === "tag" && (
                  <>
                    <Icon name="tag" />
                    <span className="grow">
                      Etiqueta <strong>{r.tag}</strong>
                    </span>
                    <span className="muted">{r.count}</span>
                  </>
                )}
                {r.kind === "note" && (
                  <>
                    <span className="dot" style={{ background: r.color }} />
                    <span className="grow">
                      <span className="title">{r.title || "Sense títol"}</span>
                      <span className="muted small">
                        {r.ref}
                        {r.tags.length > 0 && ` · ${r.tags.join(", ")}`}
                      </span>
                    </span>
                  </>
                )}
                {r.kind === "ref" && (
                  <>
                    <Icon name="parcel" />
                    <span className="grow">
                      Parcel·la <strong>{r.ref}</strong>
                    </span>
                  </>
                )}
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
