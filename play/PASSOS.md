# Mapes a Google Play: prova interna

La prova interna no passa cap revisió de Google (tampoc la d'Android Auto) i no cal tenir la fitxa acabada.
Fonts: support.google.com/googleplay/android-developer/answer/9845334 i developer.android.com/training/cars/distribute (llegides el 27/12/2026).

Paquet preparat el 29/12/2026: Mapes 0.9.4 (versionCode 58). Textos de la fitxa: `play/FITXA.md`.

## 1. Compte (ho has de fer tu)
1. Entra a https://play.google.com/console amb el teu compte de Google i tria compte **personal**.
2. Paga els 25 $ (un sol cop) i verifica la identitat si t'ho demana. Google pot trigar a validar-ho.

## 2. Crear l'app
1. **Crea una aplicació**: nom «Mapes», idioma català, tipus aplicació, gratuïta. Accepta les declaracions.
2. **Prova i publica → Configuració avançada → Factors de forma → Afegeix → Android Auto**. Si diu que primer cal una versió, fes el punt 3 i torna-hi.

## 3. Pujar la versió
1. **Prova i publica → Proves → Prova interna → Crea una versió**.
2. Signatura: deixa la que proposa Google.
3. Puja `XoriguerMapes-play.aab`.
4. **Verificadors**: crea una llista i posa-hi el correu del compte de Google que tens al mòbil (fins a 100 persones).
5. Desa i publica a la prova interna. Copia l'**enllaç per als verificadors**.

## 4. Al mòbil
La versió de Google Play porta una altra signatura: no es pot instal·lar per sobre de la d'ara.
1. A Mapes: Ajustos → Còpia de seguretat → **Desa una còpia**. Comprova que el fitxer és a Descàrregues.
2. Desinstal·la Mapes.
3. Obre l'enllaç dels verificadors, accepta i instal·la Mapes **des de Google Play**.
4. Ajustos → **Recupera una còpia**. Torna a baixar els mapes sense connexió (2,4 GB, amb WiFi) i la veu.
5. Connecta el mòbil al cotxe. Si no surt: Android Auto → Personalitza el menú d'aplicacions → marca Mapes.

## Què canvia a la versió de Google Play
- Les actualitzacions les fa Google Play; no hi ha «Busca actualitzacions».
- «Avisa en Joan que arribo tard» obre l'app de missatges amb el text escrit i l'has d'enviar tu (Google restringeix l'enviament d'SMS).
- La resta és igual. La de xoriguer.dev no canvia.

## Més endavant (només per fer-la pública)
Prova tancada amb 12 persones durant 14 dies, revisió d'Android Auto, política de privacitat publicada (`privacitat.html`),
seguretat de les dades, i declarar els serveis d'ubicació i micròfon amb un vídeo.

## Fer una versió nova
Puja `versionCode` a `android/app/build.gradle` i fes `python -I scripts/construeix.py` i `python -I scripts/construeix_play.py`.
La clau de pujada és a `android-tools/claus` (mai a cap repo). Si es perd, Google la pot canviar.
