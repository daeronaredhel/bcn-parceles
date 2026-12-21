// Fitxa de la parcel·la seleccionada: títol, color, etiquetes, notes i fotos.
import { useEffect, useMemo, useRef, useState } from "react";
import { PALETTE } from "../config";
import { getPhoto, type ParcelNote } from "../lib/db";
import { addPhoto, emptyNote, noteIsEmpty, removeNote, removePhoto, updateNote } from "../lib/notes";
import { bboxOf } from "../lib/parcelIndex";
import { compressImage } from "../lib/photos";
import { getState, norm, requestFlyTo, setState, showToast, tagCounts, useAppState } from "../lib/store";
import { Icon } from "./Icon";

export const DISTRICTES: Record<string, string> = {
  "01": "Ciutat Vella",
  "02": "Eixample",
  "03": "Sants-Montjuïc",
  "04": "Les Corts",
  "05": "Sarrià-Sant Gervasi",
  "06": "Gràcia",
  "07": "Horta-Guinardó",
  "08": "Nou Barris",
  "09": "Sant Andreu",
  "10": "Sant Martí",
};

type Patch = Partial<Omit<ParcelNote, "ref" | "createdAt">>;

export function ParcelSheet() {
  const ref = useAppState((s) => s.selectedRef);
  if (!ref) return null;
  return <Sheet key={ref} parcelRef={ref} />;
}

function Sheet({ parcelRef: ref }: { parcelRef: string }) {
  const note = useAppState((s) => s.notes.get(ref));
  const info = useAppState((s) => s.selectedInfo);
  const allNotes = useAppState((s) => s.notes);
  const [expanded, setExpanded] = useState(false);
  const [title, setTitle] = useState(note?.title ?? "");
  const [text, setText] = useState(note?.notes ?? "");
  const [viewing, setViewing] = useState<string | null>(null);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [busy, setBusy] = useState(false);

  // Desat automàtic dels camps de text (mig segon després de deixar d'escriure).
  const pending = useRef<Patch>({});
  const timer = useRef<number | undefined>(undefined);
  const flush = () => {
    window.clearTimeout(timer.current);
    const p = pending.current;
    pending.current = {};
    if (Object.keys(p).length) void updateNote(ref, p);
  };
  const save = (patch: Patch, delay = 600) => {
    pending.current = { ...pending.current, ...patch };
    window.clearTimeout(timer.current);
    timer.current = window.setTimeout(flush, delay);
  };

  // En tancar la fitxa: es desa el que quedi; si ha quedat buida, s'esborra.
  useEffect(
    () => () => {
      window.clearTimeout(timer.current);
      const p = pending.current;
      pending.current = {};
      const current = getState().notes.get(ref);
      const merged = { ...(current ?? emptyNote(ref)), ...p };
      if (noteIsEmpty(merged)) {
        if (current) void removeNote(ref);
      } else if (Object.keys(p).length) {
        void updateNote(ref, p);
      }
    },
    [ref],
  );

  const close = () => setState({ selectedRef: null, selectedInfo: null });

  const color = note?.color ?? null;
  const tags = note?.tags ?? [];
  const photoIds = note?.photoIds ?? [];
  const dte = info?.dte ? DISTRICTES[info.dte] ?? `Districte ${info.dte}` : null;

  const onPhotos = async (files: FileList | null) => {
    if (!files?.length) return;
    setBusy(true);
    try {
      flush();
      for (const f of Array.from(files)) {
        const photo = await compressImage(f);
        await addPhoto(ref, photo);
      }
    } catch (e) {
      console.error(e);
      showToast("No s'ha pogut afegir la foto.");
    } finally {
      setBusy(false);
    }
  };

  const copyRef = async () => {
    try {
      await navigator.clipboard.writeText(ref);
      showToast("Referència copiada.");
    } catch {
      showToast(ref);
    }
  };

  const zoomTo = () => {
    const b = note?.bbox ?? bboxOf(ref);
    if (b) requestFlyTo(b);
  };

  return (
    <section className={`sheet parcel-sheet ${expanded ? "expanded" : ""}`} aria-label="Fitxa de la parcel·la">
      <button className="sheet-handle" aria-label={expanded ? "Redueix la fitxa" : "Amplia la fitxa"} onClick={() => setExpanded(!expanded)}>
        <span />
      </button>
      <header className="sheet-head">
        <input
          className="title-input"
          value={title}
          placeholder="Sense títol"
          aria-label="Títol"
          onChange={(e) => {
            setTitle(e.target.value);
            save({ title: e.target.value });
          }}
          onFocus={() => setExpanded(true)}
          onBlur={flush}
        />
        <button className="icon-btn" aria-label="Tanca la fitxa" onClick={close}>
          <Icon name="close" />
        </button>
      </header>
      <div className="sheet-body">
        <p className="parcel-meta">
          <button className="link" onClick={copyRef} title="Copia la referència">
            Ref. {ref} <Icon name="copy" size={14} />
          </button>
          {info?.area ? <span> · {Math.round(info.area).toLocaleString("ca")} m²</span> : null}
          {dte ? <span> · {dte}</span> : null}
          <button className="link" onClick={zoomTo}>
            · Centra
          </button>
        </p>

        <div className="field">
          <span className="label">Color</span>
          <div className="swatches">
            <button
              className={`swatch none ${color === null ? "on" : ""}`}
              aria-label="Sense color"
              onClick={() => void updateNote(ref, { color: null })}
            />
            {PALETTE.map((c) => (
              <button
                key={c}
                className={`swatch ${color === c ? "on" : ""}`}
                style={{ background: c }}
                aria-label={`Color ${c}`}
                onClick={() => void updateNote(ref, { color: c })}
              />
            ))}
            <label
              className={`swatch custom ${color && !PALETTE.includes(color) ? "on" : ""}`}
              style={color && !PALETTE.includes(color) ? { background: color } : undefined}
              aria-label="Un altre color"
            >
              <input
                type="color"
                value={color ?? "#64748b"}
                onChange={(e) => save({ color: e.target.value }, 250)}
              />
            </label>
          </div>
        </div>

        <TagEditor
          tags={tags}
          allNotes={allNotes}
          onChange={(next) => {
            flush();
            void updateNote(ref, { tags: next });
          }}
        />

        <div className="field">
          <label className="label" htmlFor="notes">
            Notes
          </label>
          <textarea
            id="notes"
            value={text}
            placeholder="Escriu aquí les teves notes…"
            onChange={(e) => {
              setText(e.target.value);
              save({ notes: e.target.value });
            }}
            onFocus={() => setExpanded(true)}
            onBlur={flush}
          />
        </div>

        <div className="field">
          <span className="label">Fotos</span>
          <div className="photos">
            {photoIds.map((id) => (
              <Thumb key={id} id={id} onOpen={() => setViewing(id)} />
            ))}
            <label className={`photo-add ${busy ? "busy" : ""}`}>
              <input type="file" accept="image/*" multiple onChange={(e) => void onPhotos(e.target.files).then(() => (e.target.value = ""))} />
              <Icon name={busy ? "camera" : "plus"} />
              <span>{busy ? "Desant…" : "Afegeix"}</span>
            </label>
          </div>
        </div>

        <footer className="sheet-foot">
          {note ? (
            <span className="muted small">Desat el {new Date(note.updatedAt).toLocaleDateString("ca")}</span>
          ) : (
            <span className="muted small">Escriu o tria alguna cosa per crear la fitxa.</span>
          )}
          {note &&
            (confirmDelete ? (
              <span className="confirm">
                <span>S'esborrarà tot: notes, etiquetes i fotos.</span>
                <button
                  className="btn danger"
                  onClick={() => {
                    pending.current = {};
                    void removeNote(ref);
                    setTitle("");
                    setText("");
                    setConfirmDelete(false);
                  }}
                >
                  Esborra
                </button>
                <button className="btn" onClick={() => setConfirmDelete(false)}>
                  Cancel·la
                </button>
              </span>
            ) : (
              <button className="btn subtle" onClick={() => setConfirmDelete(true)}>
                <Icon name="trash" size={18} /> Esborra la fitxa
              </button>
            ))}
        </footer>
      </div>
      {viewing && (
        <PhotoViewer
          ids={photoIds}
          current={viewing}
          onChange={setViewing}
          onClose={() => setViewing(null)}
          onDelete={async (id) => {
            const idx = photoIds.indexOf(id);
            const rest = photoIds.filter((p) => p !== id);
            await removePhoto(ref, id);
            setViewing(rest.length ? rest[Math.min(idx, rest.length - 1)] : null);
          }}
        />
      )}
    </section>
  );
}

function TagEditor({
  tags,
  allNotes,
  onChange,
}: {
  tags: string[];
  allNotes: Map<string, ParcelNote>;
  onChange: (tags: string[]) => void;
}) {
  const [input, setInput] = useState("");
  const known = useMemo(() => tagCounts(allNotes).map((t) => t.tag), [allNotes]);
  const suggestions = useMemo(() => {
    const q = norm(input.trim());
    return known.filter((t) => !tags.includes(t) && (!q || norm(t).includes(q))).slice(0, 12);
  }, [known, tags, input]);

  const add = (raw: string) => {
    const clean = raw.replace(/\s+/g, " ").trim().replace(/,+$/, "");
    if (!clean) return;
    // Si ja existeix una etiqueta igual (sense comptar majúscules ni accents), es fa servir aquella.
    const existing = known.find((t) => norm(t) === norm(clean)) ?? clean;
    if (!tags.includes(existing)) onChange([...tags, existing]);
    setInput("");
  };

  return (
    <div className="field">
      <span className="label">Etiquetes</span>
      <div className="chips">
        {tags.map((t) => (
          <span key={t} className="chip">
            <button className="chip-text" onClick={() => setState({ filter: { ...getState().filter, tags: [t] }, panel: "filtre" })}>
              {t}
            </button>
            <button className="chip-x" aria-label={`Treu l'etiqueta ${t}`} onClick={() => onChange(tags.filter((x) => x !== t))}>
              <Icon name="close" size={14} />
            </button>
          </span>
        ))}
        <span className="tag-input">
          <input
            value={input}
            placeholder={tags.length ? "Afegeix…" : "Afegeix una etiqueta…"}
            enterKeyHint="done"
            aria-label="Nova etiqueta"
            onChange={(e) => {
              const v = e.target.value;
              if (v.endsWith(",")) add(v);
              else setInput(v);
            }}
            onKeyDown={(e) => {
              if (e.key === "Enter") {
                e.preventDefault();
                add(input);
              }
            }}
          />
          {input.trim() && (
            <button className="icon-btn small" aria-label="Afegeix l'etiqueta" onClick={() => add(input)}>
              <Icon name="plus" size={16} />
            </button>
          )}
        </span>
      </div>
      {suggestions.length > 0 && (
        <div className="chips suggestions">
          {suggestions.map((t) => (
            <button key={t} className="chip ghost" onClick={() => add(t)}>
              + {t}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

function usePhotoUrl(id: string) {
  const [url, setUrl] = useState<string | null>(null);
  useEffect(() => {
    let alive = true;
    let u: string | null = null;
    void getPhoto(id).then((p) => {
      if (p && alive) {
        u = URL.createObjectURL(p.blob);
        setUrl(u);
      }
    });
    return () => {
      alive = false;
      if (u) URL.revokeObjectURL(u);
    };
  }, [id]);
  return url;
}

function Thumb({ id, onOpen }: { id: string; onOpen: () => void }) {
  const url = usePhotoUrl(id);
  return (
    <button className="thumb" onClick={onOpen} aria-label="Mostra la foto">
      {url && <img src={url} alt="" />}
    </button>
  );
}

function PhotoViewer({
  ids,
  current,
  onChange,
  onClose,
  onDelete,
}: {
  ids: string[];
  current: string;
  onChange: (id: string) => void;
  onClose: () => void;
  onDelete: (id: string) => Promise<void>;
}) {
  const url = usePhotoUrl(current);
  const [confirm, setConfirm] = useState(false);
  const i = ids.indexOf(current);
  useEffect(() => setConfirm(false), [current]);
  return (
    <div className="viewer" role="dialog" aria-label="Foto">
      <div className="viewer-bar">
        <span>
          {i + 1} / {ids.length}
        </span>
        {confirm ? (
          <span className="confirm">
            <button className="btn danger" onClick={() => void onDelete(current)}>
              Esborra la foto
            </button>
            <button className="btn" onClick={() => setConfirm(false)}>
              Cancel·la
            </button>
          </span>
        ) : (
          <button className="icon-btn light" aria-label="Esborra la foto" onClick={() => setConfirm(true)}>
            <Icon name="trash" />
          </button>
        )}
        <button className="icon-btn light" aria-label="Tanca" onClick={onClose}>
          <Icon name="close" />
        </button>
      </div>
      <div className="viewer-img" onClick={onClose}>
        {url && <img src={url} alt="" onClick={(e) => e.stopPropagation()} />}
      </div>
      {ids.length > 1 && (
        <>
          <button
            className="viewer-nav prev icon-btn light"
            aria-label="Anterior"
            onClick={() => onChange(ids[(i - 1 + ids.length) % ids.length])}
          >
            <Icon name="chevronLeft" size={28} />
          </button>
          <button
            className="viewer-nav next icon-btn light"
            aria-label="Següent"
            onClick={() => onChange(ids[(i + 1) % ids.length])}
          >
            <Icon name="chevronRight" size={28} />
          </button>
        </>
      )}
    </div>
  );
}
