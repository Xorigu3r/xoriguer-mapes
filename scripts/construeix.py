"""Compila l'APK de Xoriguer Mapes (release, no debuggable, signada amb la clau de sempre).

Ús (des de l'arrel):  python -I scripts/construeix.py
Fa: npm run sync (copia capacitor.js + cap sync), llancament.prepara (signatura i còpia xifrada), assembleRelease
i deixa XoriguerMapes.apk a l'arrel (no es versiona; munta.py l'agafa d'aquí).
"""
import os
import shutil
import subprocess
import sys
from pathlib import Path

ARREL = Path(__file__).resolve().parent.parent
ANDROID = ARREL / 'android'
TOOLS = Path.home() / 'android-tools'
sys.path.insert(0, 'D:/Projectes Xoriguer/XoriguerAPKs/plantilla')
import llancament  # noqa: E402

env = dict(os.environ, JAVA_HOME=str(TOOLS / 'jdk'), ANDROID_HOME=str(TOOLS / 'sdk'), ANDROID_SDK_ROOT=str(TOOLS / 'sdk'))
(ANDROID / 'local.properties').write_text('sdk.dir=' + str(TOOLS / 'sdk').replace('\\', '\\\\').replace(':', '\\:') + '\n', encoding='ascii')
r = subprocess.run('npm run sync', cwd=ARREL, shell=True, env=env)
if r.returncode:
    raise SystemExit('Ha fallat npm run sync')
# Model de Vosk per a «Ei Xoriguer» (vosk-model-small-ca-0.4 sense align_lexicon, ~73 MB; fora del repo)
VOSK = TOOLS / 'vosk' / 'ca'
DEST = ANDROID / 'app' / 'src' / 'main' / 'assets' / 'vosk-ca'
if not (VOSK / 'am' / 'final.mdl').exists():
    raise SystemExit('Falta el model de Vosk a ' + str(VOSK) + ' (vosk-model-small-ca-0.4 de alphacephei.com, sense graph/phones/align_lexicon.*)')
if not (DEST / 'versio').exists() or (DEST / 'versio').read_text() != (VOSK / 'versio').read_text():
    shutil.rmtree(DEST, ignore_errors=True)
    shutil.copytree(VOSK, DEST)
llancament.prepara(ANDROID)
apk = llancament.compila(ANDROID, env)
shutil.copy2(apk, ARREL / 'XoriguerMapes.apk')
print('APK:', ARREL / 'XoriguerMapes.apk', round((ARREL / 'XoriguerMapes.apk').stat().st_size / 1e6, 1), 'MB')
