// Color de la fitxa: els predefinits, els que ja s'han fet servir en altres fitxes i un selector amb tota la gamma.
import { useEffect, useMemo, useRef, useState, type KeyboardEvent, type PointerEvent } from "react";
import { PALETTE } from "../config";
import { hexToHsv, hsvToHex, type Hsv } from "../lib/color";
import type { ParcelNote } from "../lib/db";
import { useAppState } from "../lib/store";

/** Quants colors propis surten al costat dels predefinits. */
const MAX_OWN = 10;

/** Colors no predefinits de les altres fitxes; primer, els que s'han fet servir fa menys. */
function ownColors(notes: Map<string, ParcelNote>, except: string): string[] {
  const last = new Map<string, string>();
  for (const n of notes.values()) {
    const c = n.color?.toLowerCase();
    if (!c || n.ref === except || PALETTE.includes(c)) continue;
    if (n.updatedAt > (last.get(c) ?? "")) last.set(c, n.updatedAt);
  }
  return [...last]
    .sort((a, b) => b[1].localeCompare(a[1]))
    .slice(0, MAX_OWN)
    .map(([c]) => c);
}

export function ColorField({
  parcelRef,
  color,
  onPick,
  onDrag,
  onDragEnd,
}: {
  parcelRef: string;
  color: string | null;
  /** S'ha tocat un color ja fet (o «sense color»). */
  onPick: (color: string | null) => void;
  /** El color va canviant mentre s'arrossega el dit pel selector. */
  onDrag: (color: string) => void;
  onDragEnd: () => void;
}) {
  const notes = useAppState((s) => s.notes);
  const own = useMemo(() => ownColors(notes, parcelRef), [notes, parcelRef]);
  const [open, setOpen] = useState(false);
  /** Canvia quan es toca un color ja fet, perquè el selector s'hi posi. */
  const [picks, setPicks] = useState(0);
  const current = color?.toLowerCase() ?? null;
  const isCustom = current !== null && !PALETTE.includes(current) && !own.includes(current);

  const pick = (c: string | null) => {
    onPick(c);
    setPicks((n) => n + 1);
  };
  const swatch = (c: string) => (
    <button
      key={c}
      className={`swatch ${current === c ? "on" : ""}`}
      style={{ background: c }}
      aria-label={`Color ${c}`}
      aria-pressed={current === c}
      onClick={() => pick(c)}
    />
  );

  return (
    <div className="field">
      <span className="label">Color</span>
      <div className="swatches">
        <button
          className={`swatch none ${current === null ? "on" : ""}`}
          aria-label="Sense color"
          aria-pressed={current === null}
          onClick={() => pick(null)}
        />
        {PALETTE.map(swatch)}
        <button
          className={`swatch custom ${isCustom ? "on" : ""}`}
          aria-label="Tots els colors"
          aria-expanded={open}
          onClick={() => setOpen(!open)}
        >
          {isCustom && <span style={{ background: current }} />}
        </button>
        {own.map(swatch)}
      </div>
      {open && (
        <ColorPicker key={picks} initial={current} onDrag={onDrag} onDragEnd={onDragEnd} onClose={() => setOpen(false)} />
      )}
    </div>
  );
}

const clamp = (n: number) => Math.min(1, Math.max(0, n));

/** Un quadre per a la intensitat (horitzontal) i la claror (vertical), i una barra per al to. */
function ColorPicker({
  initial,
  onDrag,
  onDragEnd,
  onClose,
}: {
  initial: string | null;
  onDrag: (color: string) => void;
  onDragEnd: () => void;
  onClose: () => void;
}) {
  // El to es guarda a part del color desat: els grisos, el blanc i el negre no en tenen, i la barra saltaria al vermell.
  const [hsv, setHsv] = useState<Hsv>(() => (initial ? hexToHsv(initial) : { h: 210, s: 0.75, v: 0.85 }));
  /** Mentre no es toca res, una fitxa sense color continua sense color: la mostra ho ha de dir. */
  const [touched, setTouched] = useState(false);
  const box = useRef<HTMLDivElement>(null);

  // La fitxa ocupa mitja pantalla: es llisca sola perquè el selector es vegi sencer.
  // (Amb claus: als Chrome nous scrollIntoView torna una promesa, i un efecte només pot tornar una funció.)
  useEffect(() => {
    box.current?.scrollIntoView({ block: "nearest" });
  }, []);

  const change = (patch: Partial<Hsv>) => {
    const next = { ...hsv, ...patch };
    setHsv(next);
    setTouched(true);
    onDrag(hsvToHex(next));
  };
  const onPointer = (e: PointerEvent<HTMLDivElement>) => {
    if (e.type === "pointerdown") e.currentTarget.setPointerCapture(e.pointerId);
    else if (!e.currentTarget.hasPointerCapture(e.pointerId)) return;
    const r = e.currentTarget.getBoundingClientRect();
    change({ s: clamp((e.clientX - r.left) / r.width), v: 1 - clamp((e.clientY - r.top) / r.height) });
  };
  const onKey = (e: KeyboardEvent) => {
    const step = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, 1], ArrowDown: [0, -1] }[e.key];
    if (!step) return;
    e.preventDefault();
    change({ s: clamp(hsv.s + step[0] * 0.02), v: clamp(hsv.v + step[1] * 0.02) });
  };

  const hex = hsvToHex(hsv);
  return (
    <div className="picker" ref={box}>
      <div
        className="picker-area"
        style={{ backgroundColor: hsvToHex({ h: hsv.h, s: 1, v: 1 }) }}
        role="slider"
        tabIndex={0}
        aria-label="Intensitat i claror"
        aria-valuenow={Math.round(hsv.s * 100)}
        aria-valuetext={`Intensitat ${Math.round(hsv.s * 100)} %, claror ${Math.round(hsv.v * 100)} %`}
        onPointerDown={onPointer}
        onPointerMove={onPointer}
        onLostPointerCapture={onDragEnd}
        onKeyDown={onKey}
      >
        <span className="picker-knob" style={{ left: `${hsv.s * 100}%`, top: `${(1 - hsv.v) * 100}%`, background: hex }} />
      </div>
      <input
        className="picker-hue"
        type="range"
        min={0}
        max={359}
        value={Math.round(hsv.h) % 360}
        aria-label="To"
        onChange={(e) => change({ h: Number(e.target.value) })}
        onPointerUp={onDragEnd}
      />
      <div className="picker-foot">
        <span
          className={`picker-preview ${initial || touched ? "" : "none"}`}
          style={initial || touched ? { background: hex } : undefined}
        />
        <span className="muted small grow">Tria el to a la barra i afina'l al quadre.</span>
        <button className="btn" onClick={onClose}>
          Fet
        </button>
      </div>
    </div>
  );
}
