// Avisos: missatges breus, actualització de l'app i descàrrega del mapa.
import { useEffect, useState } from "react";
import { formatBytes } from "../lib/offline";
import { startDownload } from "../lib/offlineState";
import { setState, useAppState } from "../lib/store";
import { applyUpdate } from "../pwa";
import { Icon } from "./Icon";

export function Toast() {
  const toast = useAppState((s) => s.toast);
  const [visible, setVisible] = useState(false);
  useEffect(() => {
    if (!toast) return;
    setVisible(true);
    const t = window.setTimeout(() => setVisible(false), 3500);
    return () => window.clearTimeout(t);
  }, [toast]);
  if (!toast || !visible) return null;
  return (
    <div className="toast" role="status" onClick={() => setVisible(false)}>
      {toast.text}
    </div>
  );
}

const DISMISS_KEY = "bcn-avis-descarrega";

export function Banners() {
  const needRefresh = useAppState((s) => s.needRefresh);
  const offline = useAppState((s) => s.offline);
  const download = useAppState((s) => s.download);
  const online = useAppState((s) => s.online);
  const selected = useAppState((s) => s.selectedRef);
  const panel = useAppState((s) => s.panel);
  const [dismissed, setDismissed] = useState(() => localStorage.getItem(DISMISS_KEY) === "1");

  if (selected || panel) return null;

  if (needRefresh) {
    return (
      <div className="banner">
        <span className="grow">Hi ha una versió nova de l'app.</span>
        <button className="btn primary" onClick={applyUpdate}>
          Actualitza
        </button>
        <button className="icon-btn small" aria-label="Més tard" onClick={() => setState({ needRefresh: false })}>
          <Icon name="close" size={16} />
        </button>
      </div>
    );
  }

  if (download) {
    const pct = download.total ? Math.round((download.loaded / download.total) * 100) : 0;
    return (
      <div className="banner">
        <span className="grow">
          Descarregant el mapa… {pct}%
          <span className="progress">
            <span style={{ width: `${pct}%` }} />
          </span>
        </span>
      </div>
    );
  }

  if (offline && !offline.complete && (!dismissed || offline.outdated) && online) {
    return (
      <div className="banner">
        <span className="grow">
          {offline.outdated
            ? `Hi ha mapes nous (${formatBytes(offline.bytesMissing)}).`
            : `Vols el mapa sense connexió? Descarrega'l (${formatBytes(offline.bytesMissing)}, millor amb wifi).`}
        </span>
        <button className="btn primary" onClick={() => void startDownload()}>
          {offline.outdated ? "Actualitza" : "Descarrega"}
        </button>
        <button
          className="icon-btn small"
          aria-label="Ara no"
          onClick={() => {
            localStorage.setItem(DISMISS_KEY, "1");
            setDismissed(true);
          }}
        >
          <Icon name="close" size={16} />
        </button>
      </div>
    );
  }

  if (!online) {
    return (
      <div className="banner subtle">
        <Icon name="wifiOff" size={16} />
        <span className="grow">
          Sense connexió{offline?.complete ? ": el mapa funciona igual." : ". Només es veu el que ja s'ha carregat."}
        </span>
      </div>
    );
  }
  return null;
}
