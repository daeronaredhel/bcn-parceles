// El mapa, protegit: si falla o es queda sense memòria gràfica, se'n crea un de nou sense tocar la resta de
// l'app (les fitxes obertes, els panells...). Si torna a passar de seguida, es demana a la persona.
import { useCallback, useRef, useState } from "react";
import { ErrorBoundary, Problem } from "../components/ErrorBoundary";
import { showToast } from "../lib/store";
import { MapView } from "./MapView";
import type { StyleSources } from "./style";

/** Quants mapes nous es poden crear sols en dos minuts abans de demanar-ho. */
const MAX_AUTO_RESTARTS = 2;

export function MapArea({ sources }: { sources: StyleSources }) {
  const [attempt, setAttempt] = useState(0);
  const [stuck, setStuck] = useState(false);
  const restarts = useRef<number[]>([]);

  const onBroken = useCallback(() => {
    const now = Date.now();
    restarts.current = restarts.current.filter((t) => now - t < 120_000);
    if (restarts.current.length >= MAX_AUTO_RESTARTS) {
      setStuck(true);
      return;
    }
    restarts.current.push(now);
    setAttempt((a) => a + 1);
    showToast("He tornat a carregar el mapa: el mòbil s'havia quedat sense memòria gràfica.");
  }, []);

  const retry = useCallback(() => {
    restarts.current = [];
    setStuck(false);
    setAttempt((a) => a + 1);
  }, []);

  const problem = (onAction: () => void) => (
    <div className="map">
      <Problem title="El mapa s'ha aturat" action="Torna a carregar el mapa" onAction={onAction} />
    </div>
  );

  if (stuck) return problem(retry);
  return (
    <ErrorBoundary fallback={problem}>
      <MapView key={attempt} sources={sources} onBroken={onBroken} />
    </ErrorBoundary>
  );
}
