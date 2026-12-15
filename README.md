# Xoriguer Mapes

Navegador per al cotxe per a Android i web: rutes amb veu, girs, carrils i sortides d'autovia, radars, avisos de trànsit
i de la gent, mapes i rutes sense connexió, i veus naturals sense connexió. En català, castellà, francès, anglès, euskera i gallec.

Web i APK: https://xoriguer.dev/xoriguer-mapes/

## Llicència

Codi sota **GNU GPL v3 o posterior** (vegeu `LICENSE`). L'APK inclou espeak-ng (GPL-3.0) dins de sherpa-onnx per a les veus
naturals, i per això tot el codi de l'app es publica amb aquesta llicència.

## Crèdits

- Mapa: [OpenFreeMap](https://openfreemap.org/) i dades © [OpenStreetMap](https://www.openstreetmap.org/copyright) (ODbL).
  Satèl·lit: PNOA © IGN (CC BY 4.0) i Esri World Imagery.
- Rutes: [Valhalla](https://github.com/valhalla/valhalla) (MIT). Cerca: Photon (komoot), Nominatim, CartoCiudad (IGN).
- Mapa a la pantalla: [MapLibre GL JS](https://maplibre.org/) (BSD-3) i PMTiles (BSD-3).
- Veus naturals: [sherpa-onnx](https://github.com/k2-fsa/sherpa-onnx) (Apache-2.0) amb espeak-ng (GPL-3.0) i veus
  [Piper](https://huggingface.co/rhasspy/piper-voices): Ona (UPC, Festcat, CC BY-SA 3.0), davefx (CC0), SIWIS (CC BY 4.0),
  Cori (domini públic). Les veus es baixen dins l'app; no són en aquest repositori.
- Reconeixement de «Ei Xavi»: [Vosk](https://alphacephei.com/vosk/) (Apache-2.0).
- Radars: DGT, Servei Català de Trànsit i OpenStreetMap. Trànsit: DGT (DATEX II) i SCT. Temps: Open-Meteo (CC BY 4.0).
- Framework: [Capacitor](https://capacitorjs.com/) (MIT).

## Provar-ho

```
npm install
npm run serve        # web al port 8820
node test.mjs        # proves de la lògica i de les traduccions
```
