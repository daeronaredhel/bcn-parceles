// Menú: mapes sense connexió, còpia de seguretat, instal·lació i crèdits.
import { useEffect, useRef, useState } from "react";
import { APP_NAME, CREDITS, HIST_YEAR } from "../config";
import { createBackup, readBackup, restoreBackup, saveBackup, type BackupContents } from "../lib/backup";
import { getAllPhotos, getMeta } from "../lib/db";
import { formatBytes } from "../lib/offline";
import { removeDownloads, startDownload } from "../lib/offlineState";
import { setState, showToast, useAppState } from "../lib/store";
import { promptInstall } from "../pwa";
import { Icon } from "./Icon";

declare const __BUILD_DATE__: string;

export function MenuPanel() {
  const panel = useAppState((s) => s.panel);
  if (panel !== "menu") return null;
  return (
    <div className="drawer-backdrop" onClick={() => setState({ panel: null })}>
      <aside className="drawer" aria-label="Menú" onClick={(e) => e.stopPropagation()}>
        <header className="sheet-head">
          <h2>{APP_NAME}</h2>
          <button className="icon-btn" aria-label="Tanca el menú" onClick={() => setState({ panel: null })}>
            <Icon name="close" />
          </button>
        </header>
        <div className="drawer-body">
          <OfflineSection />
          <BackupSection />
          <AppSection />
          <section className="menu-section">
            <h3>D'on surten les dades</h3>
            <ul className="credits">
              {CREDITS.map((c) => (
                <li key={c.what}>
                  <strong>{c.what}:</strong> {c.who} ({c.license})
                </li>
              ))}
            </ul>
          </section>
        </div>
      </aside>
    </div>
  );
}

function OfflineSection() {
  const offline = useAppState((s) => s.offline);
  const download = useAppState((s) => s.download);
  const error = useAppState((s) => s.downloadError);
  const [confirm, setConfirm] = useState(false);
  if (!offline) return null;
  const pct = download && download.total ? Math.round((download.loaded / download.total) * 100) : 0;
  return (
    <section className="menu-section">
      <h3>Mapa sense connexió</h3>
      {download ? (
        <>
          <p>
            Descarregant… {formatBytes(download.loaded)} de {formatBytes(download.total)}
          </p>
          <div className="progress" role="progressbar" aria-valuenow={pct} aria-valuemin={0} aria-valuemax={100}>
            <span style={{ width: `${pct}%` }} />
          </div>
        </>
      ) : offline.complete ? (
        <p>
          <Icon name="check" size={16} /> El mapa i les parcel·les ja són al mòbil ({formatBytes(offline.bytesTotal)}). Funciona
          sense connexió.
        </p>
      ) : (
        <>
          <p>
            {offline.outdated
              ? `Hi ha una versió nova dels mapes (${formatBytes(offline.bytesMissing)}).`
              : `Per fer servir el mapa sense connexió, descarrega'l al mòbil (${formatBytes(offline.bytesMissing)}). Millor amb wifi.`}
          </p>
          <button className="btn primary" onClick={() => void startDownload()}>
            <Icon name="download" size={18} /> {offline.outdated ? "Actualitza els mapes" : "Descarrega el mapa"}
          </button>
        </>
      )}
      {error && <p className="error">{error}</p>}
      <p className="muted small">
        Les vistes d'ortofoto, {HIST_YEAR}, Antics i 3D necessiten connexió: no es descarreguen per estalviar espai.
      </p>
      {offline.complete &&
        !download &&
        (confirm ? (
          <div className="confirm wrap">
            <span>Esborrar els mapes descarregats? Les teves fitxes no es toquen.</span>
            <button
              className="btn danger"
              onClick={() => {
                setConfirm(false);
                void removeDownloads();
              }}
            >
              Esborra
            </button>
            <button className="btn" onClick={() => setConfirm(false)}>
              Cancel·la
            </button>
          </div>
        ) : (
          <button className="btn subtle" onClick={() => setConfirm(true)}>
            Esborra els mapes descarregats
          </button>
        ))}
    </section>
  );
}

function BackupSection() {
  const notes = useAppState((s) => s.notes);
  const [photoCount, setPhotoCount] = useState<number | null>(null);
  const [lastBackup, setLastBackup] = useState<string | null>(null);
  const [working, setWorking] = useState(false);
  const [pendingImport, setPendingImport] = useState<BackupContents | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    void getAllPhotos().then((p) => setPhotoCount(p.length));
    void getMeta<string>("lastBackup").then((d) => setLastBackup(d ?? null));
  }, [notes]);

  const doExport = async () => {
    setWorking(true);
    try {
      const { file } = await createBackup();
      const how = await saveBackup(file);
      setLastBackup(new Date().toISOString());
      showToast(how === "shared" ? "Còpia preparada." : `Còpia desada a Baixades (${file.name}).`);
    } catch (e) {
      if ((e as DOMException)?.name !== "AbortError") {
        console.error(e);
        showToast("No s'ha pogut fer la còpia.");
      }
    } finally {
      setWorking(false);
    }
  };

  const onFile = async (f: File | undefined) => {
    if (!f) return;
    try {
      setPendingImport(await readBackup(f));
    } catch (e) {
      showToast(e instanceof Error ? e.message : "No s'ha pogut llegir el fitxer.");
    } finally {
      if (fileRef.current) fileRef.current.value = "";
    }
  };

  const doImport = async (mode: "replace" | "merge") => {
    if (!pendingImport) return;
    setWorking(true);
    try {
      const r = await restoreBackup(pendingImport, mode);
      showToast(`Recuperades ${r.notes} fitxes i ${r.photos} fotos.`);
      setPendingImport(null);
    } catch (e) {
      console.error(e);
      showToast("No s'ha pogut recuperar la còpia.");
    } finally {
      setWorking(false);
    }
  };

  return (
    <section className="menu-section">
      <h3>Les teves fitxes</h3>
      <p>
        {notes.size} {notes.size === 1 ? "fitxa" : "fitxes"}
        {photoCount !== null && ` i ${photoCount} ${photoCount === 1 ? "foto" : "fotos"}`}, guardades només en aquest mòbil.
      </p>
      <p className="muted small">
        {lastBackup
          ? `Última còpia de seguretat: ${new Date(lastBackup).toLocaleDateString("ca")}.`
          : "Encara no has fet cap còpia de seguretat."}{" "}
        Fes-ne de tant en tant i guarda-la fora del mòbil (Drive, correu…).
      </p>
      {pendingImport ? (
        <div className="import-box">
          <p>
            La còpia té {pendingImport.notes.length} fitxes i {pendingImport.photos.length} fotos
            {pendingImport.exportedAt && ` (feta el ${new Date(pendingImport.exportedAt).toLocaleDateString("ca")})`}.
          </p>
          <button className="btn primary" disabled={working} onClick={() => void doImport("merge")}>
            Afegeix-la a les fitxes actuals
          </button>
          <button className="btn danger" disabled={working} onClick={() => void doImport("replace")}>
            Substitueix totes les fitxes actuals
          </button>
          <button className="btn" disabled={working} onClick={() => setPendingImport(null)}>
            Cancel·la
          </button>
        </div>
      ) : (
        <div className="btn-row">
          <button className="btn primary" disabled={working || notes.size === 0} onClick={() => void doExport()}>
            <Icon name="upload" size={18} /> {working ? "Preparant…" : "Fes una còpia"}
          </button>
          <button className="btn" disabled={working} onClick={() => fileRef.current?.click()}>
            <Icon name="download" size={18} /> Recupera una còpia
          </button>
          <input
            ref={fileRef}
            type="file"
            accept=".zip,application/zip"
            hidden
            onChange={(e) => void onFile(e.target.files?.[0])}
          />
        </div>
      )}
    </section>
  );
}

function AppSection() {
  const canInstall = useAppState((s) => s.canInstall);
  const [usage, setUsage] = useState<string | null>(null);
  const [persisted, setPersisted] = useState<boolean | null>(null);
  useEffect(() => {
    void navigator.storage?.estimate?.().then((e) => {
      if (e.usage !== undefined) setUsage(formatBytes(e.usage));
    });
    void navigator.storage?.persisted?.().then(setPersisted);
  }, []);
  return (
    <section className="menu-section">
      <h3>L'app</h3>
      {canInstall && (
        <button className="btn primary" onClick={() => void promptInstall()}>
          <Icon name="install" size={18} /> Instal·la l'app al mòbil
        </button>
      )}
      <p className="muted small">
        {usage && `Espai que fa servir: ${usage}. `}
        {persisted === true && "El mòbil no esborrarà aquestes dades per alliberar espai. "}
        {persisted === false && "Quan creïs la primera fitxa, l'app demanarà que el mòbil no n'esborri les dades. "}
        Versió del {__BUILD_DATE__}.
      </p>
    </section>
  );
}
