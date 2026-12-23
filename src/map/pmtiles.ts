// Lectura dels fitxers PMTiles (mapa base, parcel·les i edificis) amb tolerància a errors de xarxa.
//
// La biblioteca pmtiles, tal com ve, es queda amb les peticions que fallen: si la primera lectura d'un
// fitxer falla (un tall de xarxa d'un segon, el mòbil que canvia de wifi a dades...), aquell fitxer
// queda inservible fins que es tanca l'app. Aquí cada fitxer es llegeix amb:
//  - una memòria cau que oblida les lectures fallides, perquè la següent es torni a provar, i
//  - una font que torna a provar dues vegades les lectures que fallen per la xarxa.
import { addProtocol, setWorkerUrl } from "maplibre-gl";
// El «worker» de MapLibre és un fitxer a part: cal dir-li on és un cop empaquetat.
import maplibreWorkerUrl from "maplibre-gl/dist/maplibre-gl-worker.mjs?url";
import {
  FetchSource,
  PMTiles,
  Protocol,
  SharedPromiseCache,
  type Entry,
  type Header,
  type RangeResponse,
  type Source,
} from "pmtiles";

/** Memòria cau de capçaleres i directoris que no guarda les lectures que han fallat. */
class ForgivingCache extends SharedPromiseCache {
  /** Oblida una lectura que ha fallat (però no una de nova que hagi començat mentrestant). */
  private forget(key: string) {
    const entry = this.cache.get(key);
    entry?.data.catch(() => {
      if (this.cache.get(key) !== entry) return;
      this.cache.delete(key);
      this.pendingFetches.delete(key);
    });
  }

  override async getHeader(source: Source): Promise<Header> {
    try {
      return await super.getHeader(source);
    } catch (err) {
      this.forget(source.getKey());
      throw err;
    }
  }

  override async getDirectory(
    source: Source,
    offset: number,
    length: number,
    header: Header,
    signal?: AbortSignal,
  ): Promise<Entry[]> {
    try {
      return await super.getDirectory(source, offset, length, header, signal);
    } catch (err) {
      // Mateixa clau que fa servir SharedPromiseCache per als directoris.
      this.forget(`${source.getKey()}|${header.etag || ""}|${offset}|${length}`);
      throw err;
    }
  }
}

const wait = (ms: number, signal?: AbortSignal) =>
  new Promise<void>((resolve, reject) => {
    const timer = window.setTimeout(resolve, ms);
    signal?.addEventListener(
      "abort",
      () => {
        window.clearTimeout(timer);
        reject(signal.reason);
      },
      { once: true },
    );
  });

/** Torna a provar les lectures que fallen per la xarxa (no les cancel·lades ni les respostes d'error). */
class RetryingFetchSource extends FetchSource {
  override async getBytes(offset: number, length: number, signal?: AbortSignal, etag?: string): Promise<RangeResponse> {
    for (let attempt = 0; ; attempt++) {
      try {
        return await super.getBytes(offset, length, signal, etag);
      } catch (err) {
        // fetch() falla amb TypeError quan la petició no arriba enlloc; la resta d'errors no milloren tornant-hi,
        // i sense connexió tampoc no cal esperar.
        if (!(err instanceof TypeError) || signal?.aborted || !navigator.onLine || attempt >= 2) throw err;
        await wait(attempt === 0 ? 400 : 1500, signal);
      }
    }
  }
}

let protocol: Protocol | null = null;

/** Prepara MapLibre per llegir fitxers pmtiles:// (una sola vegada). */
export function ensurePmtilesProtocol(): Protocol {
  if (!protocol) {
    setWorkerUrl(maplibreWorkerUrl);
    protocol = new Protocol();
    addProtocol("pmtiles", protocol.tile);
  }
  return protocol;
}

/** Fa que l'adreça d'un fitxer PMTiles es llegeixi amb la font i la memòria cau tolerants. */
export function registerPmtiles(url: string | null | undefined) {
  if (!url) return;
  const p = ensurePmtilesProtocol();
  if (p.get(url)) return;
  p.add(new PMTiles(new RetryingFetchSource(url), new ForgivingCache()));
}
