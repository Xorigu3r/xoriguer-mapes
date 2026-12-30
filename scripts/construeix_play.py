"""Compila Xoriguer Mapes per a Google Play: XoriguerMapes-play.aab (buildType «play»).

Ús (des de l'arrel):  python -I scripts/construeix_play.py [--apk]
Cal haver fet abans scripts/construeix.py (model de Vosk i signatura). Cada pujada a Play vol un versionCode més alt.
--apk: a més, XoriguerMapes-play.apk per mirar-la (no és la que es puja).
"""
import os, shutil, subprocess, sys
from pathlib import Path

ARREL = Path(__file__).resolve().parent.parent
ANDROID, TOOLS = ARREL / 'android', Path.home() / 'android-tools'
if not (TOOLS / 'claus' / 'mapes-play.properties').exists():
    raise SystemExit('Falta la clau de pujada (android-tools/claus/mapes-play.properties)')
if not (ANDROID / 'app/src/main/assets/vosk-ca/versio').exists():
    raise SystemExit('Falta el model de Vosk: fes primer scripts/construeix.py')
env = dict(os.environ, JAVA_HOME=str(TOOLS / 'jdk'), ANDROID_HOME=str(TOOLS / 'sdk'), ANDROID_SDK_ROOT=str(TOOLS / 'sdk'))
if subprocess.run('npm run sync', cwd=ARREL, shell=True, env=env).returncode:
    raise SystemExit('Ha fallat npm run sync')
tasques = ['bundlePlay'] + (['assemblePlay'] if '--apk' in sys.argv else [])
if subprocess.run([str(ANDROID / 'gradlew.bat'), *tasques, '--no-daemon', '-q'], cwd=ANDROID, env=env, shell=True).returncode:
    raise SystemExit('Ha fallat gradlew ' + ' '.join(tasques))
S = ANDROID / 'app/build/outputs'
shutil.copy2(S / 'bundle/play/app-play.aab', ARREL / 'XoriguerMapes-play.aab')
if '--apk' in sys.argv:
    shutil.copy2(S / 'apk/play/app-play.apk', ARREL / 'XoriguerMapes-play.apk')
print('AAB:', ARREL / 'XoriguerMapes-play.aab', round((ARREL / 'XoriguerMapes-play.aab').stat().st_size / 1e6, 1), 'MB')
