// Connecta la descàrrega de mapes amb l'estat de l'app (per al bàner i el menú).
import { deleteOfflineData, downloadOfflineData, getOfflineStatus } from "./offline";
import { askPersistentStorage } from "./notes";
import { getState, setState, showToast } from "./store";

export async function refreshOfflineStatus() {
  try {
    setState({ offline: await getOfflineStatus() });
  } catch (e) {
    console.warn(e);
  }
}

export async function startDownload() {
  if (getState().download) return;
  setState({ download: { loaded: 0, total: getState().offline?.bytesMissing ?? 0 }, downloadError: null });
  void askPersistentStorage();
  try {
    await downloadOfflineData((p) => setState({ download: p }));
    const before = getState().offline?.resolved;
    await refreshOfflineStatus();
    const after = getState().offline?.resolved;
    setState({ download: null });
    if (before && after && JSON.stringify(before) !== JSON.stringify(after)) {
      // Els fitxers han canviat de versió: cal tornar a obrir el mapa.
      showToast("Mapes actualitzats. Es torna a carregar l'app…");
      setTimeout(() => location.reload(), 1200);
    } else {
      showToast("Mapes descarregats. Ja pots fer servir l'app sense connexió.");
    }
  } catch (e) {
    const msg = e instanceof Error ? e.message : String(e);
    setState({
      download: null,
      downloadError: navigator.onLine ? msg : "Sense connexió. Torna-ho a provar quan en tinguis.",
    });
    await refreshOfflineStatus();
  }
}

export async function removeDownloads() {
  await deleteOfflineData();
  await refreshOfflineStatus();
  showToast("S'han esborrat els mapes descarregats.");
}
