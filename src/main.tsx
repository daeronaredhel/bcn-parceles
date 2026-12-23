import { createRoot } from "react-dom/client";
import { App } from "./App";
import { ErrorBoundary, Problem } from "./components/ErrorBoundary";
import { setupPwa } from "./pwa";
import "./styles.css";

setupPwa();
createRoot(document.getElementById("root")!).render(
  // Si l'app falla del tot, un avís amb un botó per tornar-la a obrir en lloc d'una pantalla en blanc.
  <ErrorBoundary
    fallback={() => (
      <div className="app">
        <Problem title="L'app s'ha aturat" action="Torna a obrir l'app" onAction={() => location.reload()} />
      </div>
    )}
  >
    <App />
  </ErrorBoundary>,
);
