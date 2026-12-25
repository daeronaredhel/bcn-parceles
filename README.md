# Parcel·les BCN

App web instal·lable (PWA) per a Android per anotar les parcel·les cadastrals de Barcelona:
títol, notes, fotos, color i etiquetes per a cada parcel·la, amb filtre i cerca.
Funciona sense connexió (mapa base i parcel·les). Les fitxes es guarden només al mòbil
(IndexedDB) i es poden exportar en una còpia de seguretat (.zip).

## Vistes

| Vista | Font | Sense connexió |
|---|---|---|
| Mapa | Protomaps / OpenStreetMap (extracte de Barcelona, `public/data/mapa-base-*.pmtiles`) | Sí (cal descarregar-lo des de l'app) |
| Ortofotos (1946, 1957, 1975 i l'actual, que és la que surt primer) | ICGC. L'actual, teselles WMTS `mapa-base/wmts/orto`; les històriques, WMS `orto-territorial`: vol americà (1 m; a Barcelona, fotos de 1946), vol de 1957 (50 cm) i vol de l'àrea metropolitana de 1975 (15 cm). `ORTHOS` a `src/config.ts` | No |
| Plànols | Vuit recreacions, de l'any 260 al 1750 (MUHBA, `public/data/recreacions/`). Plànols de 1492 i 1715 (escanejos de l'Arxiu Històric de la Ciutat) i de 1806 i 1877 (escanejos de l'ICGC), a `public/data/planols/`; 1823-1827 (ICGC), 1859 (Quarterons de Garriga i Roca, de l'Ajuntament, sobre el plànol de Cerdà, del MUHBA), 1903 (MUHBA) i 1927-1935 (Martorell, de l'Ajuntament) | No |
| 3D | Cadastre (parts d'edifici amb nombre de plantes); per als edificis singulars i les parcel·les que el Cadastre encara deixa buides, Overture Maps (OpenStreetMap, Microsoft, IGN) (`public/data/edificis-*.pmtiles`) | No |

Les parcel·les (`public/data/parceles-*.pmtiles`) i l'índex de referències
(`public/data/parceles-index-*.json`) surten del parcel·lari de l'Ajuntament de Barcelona (CC BY 4.0).
Totes les vistes fan servir la referència cadastral (14 caràcters) com a clau, de manera que el color,
les etiquetes i la selecció es veuen igual a totes.

A la vista «Plànols» hi ha dues menes de mapes, que `src/map/timeline.ts` ajunta per ordre d'anys:

- **Plànols** (`src/map/oldMaps.ts`), en imatges. No els dibuixa MapLibre: els servidors dels Quarterons i del MUHBA
  no envien CORS i WebGL no en pot llegir les imatges. `src/map/oldMapLayer.ts` les posa com a `<img>` sota el llenç
  transparent del mapa, i per això només es veuen amb el mapa pla.
- **Recreacions** (`src/map/recreations.ts`), en dades vectorials. Són de la [Carta Històrica de
  Barcelona](https://www.barcelona.cat/museuhistoria/cartahistorica/), del Museu d'Història (MUHBA), i les dibuixa
  MapLibre. El museu en té 18 d'anteriors a 1806, i aquí hi ha les vuit que canvien de debò.

Per afegir-hi un mapa, cal posar-lo a `OLD_MAPS` o a `RECREATIONS` i afegir-ne el crèdit a `CREDITS` (`src/config.ts`).

Els fitxers de `public/data/recreacions/` són una adaptació de les dades del MUHBA i en mantenen la llicència,
[CC BY-NC-SA 4.0](https://creativecommons.org/licenses/by-nc-sa/4.0/deed.ca): cal citar-ne l'autor, no es poden fer
servir amb finalitat comercial i s'han de compartir amb la mateixa llicència.

## Desenvolupament

```bash
npm ci
npm run dev        # servidor de proves
npm run build      # comprova tipus i genera dist/
npm run preview    # serveix dist/ (amb service worker)
```

## Publicació

`.github/workflows/deploy.yml` publica `dist/` a GitHub Pages a cada push a `main`
(cal activar Pages amb l'origen «GitHub Actions»).

## Regenerar les dades (scripts/)

- `convert_parcels.py`: shapefile del parcel·lari (EPSG:25831) → GeoJSONL en WGS84.
- Parcel·les: `tippecanoe -Z13 -z16 -D10` amb `{"tippecanoe":{"minzoom":14}}` a cada parcel·la (les illes es veuen des de z13).
- `slim_index.py`: índex compacte referència → requadre.
- Mapa base: `go-pmtiles extract https://build.protomaps.com/AAAAMMDD.pmtiles mapa-base-AAAAMMDD.pmtiles --bbox=1.98,41.27,2.33,41.51 --maxzoom=15`.
- `cadastre_3d.py`: volums 3D. Parts d'edifici del fitxer INSPIRE d'edificis del Cadastre (`A.ES.SDGC.BU.08900.zip`) → alçada aproximada (3 m per planta + 1 m de planta baixa) i parcel·la per la referència cadastral. Per als edificis singulars (torres, esglésies, la Sagrada Família...) fa servir l'alçada mesurada d'OpenStreetMap si és clarament més alta, i les parcel·les sense cap part al Cadastre (obra nova) prenen els edificis d'Overture amb alçada o plantes conegudes (entrada: `overture_buildings.py`). També corregeix els errors evidents (una part petita amb el triple de plantes que la resta de la parcel·la), i les parts de menys de 30 m² només surten des del zoom 16, perquè de lluny el mòbil no vagi carregat. Després `tippecanoe -o edificis.pmtiles -Z15 -z16 -l edificis -x f -P edificis.geojsonl`. La llicència del Cadastre no permet redistribuir el fitxer original: no es desa al repositori.
- `overture_buildings.py` + `buildings_3d.py`: la versió anterior del 3D, només amb Overture (OSM); `overture_buildings.py` encara baixa les dades d'OpenStreetMap que fa servir `cadastre_3d.py`.
- `make_icons.py`: icones de l'app.
- `recreacions.py`: recreacions de l'any 260 al 1750. Baixa les dades obertes de la Carta Històrica i les converteix a GeoJSON:
  `python3 scripts/recreacions.py public/data/recreacions`.
- `planols_antics.py`: plànols de 1492, 1715, 1806 i 1877. Baixa l'escaneig de l'Arxiu Històric de la Ciutat o de la
  Cartoteca Digital de l'ICGC, l'encaixa sobre els carrers d'avui amb els punts de control de `scripts/planols/<any>.json` i
  en fa les imatges:
  `python3 scripts/planols_antics.py 1877 public/data/planols/1877`. Per corregir un lloc que no encaixi, cal afegir-hi
  cruïlles (a la llista `cruilles`), tornar a fer les imatges i copiar a `src/map/oldMaps.ts` el contorn que escriu al final.

Quan canvien les dades, cal canviar el nom del fitxer (data) i la mida a `src/config.ts` (`DATA_FILES`):
l'app avisa que hi ha mapes nous i els torna a descarregar.
