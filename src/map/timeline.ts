// La línia del temps de la vista «Plànols»: els plànols i les recreacions, per ordre d'anys.
import { OLD_MAPS, type OldMap } from "./oldMaps";
import { RECREATIONS, type Recreation } from "./recreations";

export type Moment = OldMap | Recreation;

export const isRecreation = (m: Moment): m is Recreation => "data" in m;

export const TIMELINE: Moment[] = [...RECREATIONS, ...OLD_MAPS].sort((a, b) => Number(a.year) - Number(b.year));

/** El que surt el primer cop que s'obre la vista: els Quarterons. */
export const DEFAULT_MOMENT = TIMELINE.find((m) => m.year === "1859") ?? TIMELINE[0];
