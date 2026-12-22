// Pantalla principal: el mapa amb els panells a sobre.
import { useEffect, useRef, useState } from "react";
import { BUILDINGS_FILE, DATA_FILES, dataUrl } from "./config";
import { Banners, Toast } from "./components/Banners";
import { FilterSheet } from "./components/FilterSheet";
import { MenuPanel } from "./components/MenuPanel";
import { ParcelSheet } from "./components/ParcelSheet";
import { TopBar } from "./components/TopBar";
import { FilterPill, ViewSwitcher, YearSwitcher } from "./components/ViewSwitcher";
import { loadNotes } from "./lib/notes";
import { refreshOfflineStatus } from "./lib/offlineState";
import { isIndexReady, loadParcelIndex } from "./lib/parcelIndex";
import { getState, setState, showToast, useAppState } from "./lib/store";
import { MapView } from "./map/MapView";
import type { StyleSources } from "./map/style";

export function App() {
  const [sources, setSources] = useState<StyleSources | null>(null);
  const indexUrl = useRef<string | null>(null);
  const selectedRef = useAppState((s) => s.selectedRef);
  const panel = useAppState((s) => s.panel);

  // Arrencada: quins fitxers de mapa fem servir, índex de parcel·les i fitxes guardades.
  useEffect(() => {
    void (async () => {
      await refreshOfflineStatus();
      const r = getState().offline?.resolved;
      const parcels = r?.parceles ?? DATA_FILES.parceles.file;
      const index = r?.index ?? DATA_FILES.index.file;
      const basemap = r?.mapaBase ?? DATA_FILES.mapaBase.file;
      setSources({
        parcelsUrl: dataUrl(parcels),
        basemapUrl: basemap ? dataUrl(basemap) : null,
        buildingsUrl: BUILDINGS_FILE ? dataUrl(BUILDINGS_FILE) : null,
      });
      indexUrl.current = dataUrl(index);
      loadParcelIndex(indexUrl.current).catch((e) => {
        console.warn(e);
        showToast("No s'ha pogut carregar l'índex de parcel·les. La cerca per referència no funcionarà.");
      });
      try {
        await loadNotes();
      } catch (e) {
        console.error(e);
        showToast("No s'han pogut llegir les fitxes guardades.");
      }
    })();
  }, []);

  // Connexió a internet.
  useEffect(() => {
    const on = () => {
      setState({ online: true });
      // Si l'índex no s'havia pogut carregar sense connexió, es torna a provar.
      if (!isIndexReady() && indexUrl.current) loadParcelIndex(indexUrl.current).catch((e) => console.warn(e));
    };
    const off = () => {
      // Les vistes en línia no es poden veure sense connexió: es torna al mapa.
      if (getState().view !== "mapa") {
        setState({ online: false, view: "mapa" });
        showToast("Sense connexió: es mostra el mapa.");
      } else {
        setState({ online: false });
      }
    };
    window.addEventListener("online", on);
    window.addEventListener("offline", off);
    return () => {
      window.removeEventListener("online", on);
      window.removeEventListener("offline", off);
    };
  }, []);

  // Botó «enrere» d'Android: tanca la fitxa o el panell en lloc de sortir de l'app.
  useEffect(() => {
    const open = !!(selectedRef || panel);
    const ours = (history.state as { ui?: boolean } | null)?.ui === true;
    if (open && !ours) history.pushState({ ui: true }, "");
    if (!open && ours) history.back();
  }, [selectedRef, panel]);
  useEffect(() => {
    const onPop = () => {
      const s = getState();
      if (s.panel) setState({ panel: null });
      else if (s.selectedRef) setState({ selectedRef: null, selectedInfo: null });
    };
    window.addEventListener("popstate", onPop);
    return () => window.removeEventListener("popstate", onPop);
  }, []);

  return (
    <div className="app">
      {sources ? <MapView sources={sources} /> : <div className="map loading">Carregant el mapa…</div>}
      <div className="overlay-top">
        <TopBar />
        <ViewSwitcher />
        <YearSwitcher />
        <FilterPill />
      </div>
      <Banners />
      <ParcelSheet />
      <FilterSheet />
      <MenuPanel />
      <Toast />
    </div>
  );
}
