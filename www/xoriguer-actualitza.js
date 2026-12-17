// Xoriguer · actualitzacions sense reinstal·lar (app d'Android). Còpia idèntica a cada app: l'original és
// Xoriguer-Eines/comu/xoriguer-actualitza.js (sincronitza.py). Fa servir el connector natiu XoriguerActualitza.
//
// A https://xoriguer.dev/versions/<app>/versio.json (o, si no respon, al mirall https://xorigu3r.github.io/versions/):
//   web, web_zip, web_sha256, web_mida  -> la darrera versió de la part web (la VERSIO del JS de l'app)
//   web_firma                           -> signatura ECDSA de munta.py (12/12/2026): les APK noves no instal·len res sense
//   apk_min                             -> versionCode mínim de l'APK que la pot fer servir
//   apk, apk_codi, versio               -> la darrera APK (per quan cal reinstal·lar)
//   millores                            -> { ca, es, fr, en }: què porta la versió nova (text o llista de frases), surt
//                                          al diàleg sota «Què hi ha de nou» (12/12/2026); si no n'hi ha, res
//
// Ús a l'app:
//   XActualitza.inicia({ app: 'pdf', versio: VERSIO });       // a l'arrencada (confirma que la versió funciona)
//   XActualitza.inicia({ app: 'xiu', versio: VERSIO, url: 'https://.../versio.json' });   // versio.json en un altre lloc
//   XActualitza.inicia({ app: 'mapes', versio: VERSIO, sola: true, ocupada: () => !!nav });   // s'actualitza sola en obrir-se (sense preguntar),
//                                                                // però mai mentre ocupada() és cert (p. ex. a mitja ruta)
//   if (await XActualitza.comprova(manual)) return;            // a «Busca actualitzacions»; false = no és l'app d'Android
(function () {
  'use strict';
  const C = window.Capacitor;
  const natiu = !!(C && C.isNativePlatform && C.isNativePlatform() && C.getPlatform && C.getPlatform() === 'android');
  // el connector natiu: amb @capacitor/core (registerPlugin) o el que exporta l'app d'Android a Capacitor.Plugins
  const P = !natiu ? null : (C.Plugins && C.Plugins.XoriguerActualitza) || (C.registerPlugin ? C.registerPlugin('XoriguerActualitza') : null);
  let APP = '', VERSIO = '0', URL_VERSIO = '', iniciat = null, mirant = false, darrera = 0, SOLA = false, OCUPADA = null;

  const TXT = {
    ca: {
      sola: 'Actualitzant a la versió {v}…',
      buscant: 'Buscant actualitzacions…', darrera: 'Ja tens la darrera versió ({v}).', error: "No s'ha pogut comprovar. Tens connexió a Internet?",
      titolWeb: 'Hi ha una actualització', web: 'Hi ha la versió {v} (tu tens la {a}). S\'aplica en uns segons, sense reinstal·lar res i sense perdre res.',
      actualitza: 'Actualitza ara', tard: 'Més tard', baixant: 'Baixant… {p}', aplicant: 'Aplicant…', errBaixa: "No s'ha pogut baixar l'actualització. Torna-ho a provar més tard.",
      titolApk: 'Cal instal·lar la versió nova', apk: "La versió {v} canvia parts de l'app que només es poden posar reinstal·lant-la. Baixa-la i instal·la-la per sobre: no es perd res.",
      baixaApk: "Baixa l'app", fet: 'Actualitzat a la versió {v}.', d: 'Tancar', nou: "Què hi ha de nou", boto: 'Busca actualitzacions',
    },
    es: {
      sola: 'Actualizando a la versión {v}…',
      buscant: 'Buscando actualizaciones…', darrera: 'Ya tienes la última versión ({v}).', error: 'No se ha podido comprobar. ¿Tienes conexión a Internet?',
      titolWeb: 'Hay una actualización', web: 'Hay la versión {v} (tú tienes la {a}). Se aplica en unos segundos, sin reinstalar nada y sin perder nada.',
      actualitza: 'Actualizar ahora', tard: 'Más tarde', baixant: 'Descargando… {p}', aplicant: 'Aplicando…', errBaixa: 'No se ha podido descargar la actualización. Vuelve a probarlo más tarde.',
      titolApk: 'Hay que instalar la versión nueva', apk: 'La versión {v} cambia partes de la app que solo se pueden poner reinstalándola. Descárgala e instálala encima: no se pierde nada.',
      baixaApk: 'Descargar la app', fet: 'Actualizado a la versión {v}.', d: 'Cerrar', nou: "Novedades", boto: 'Buscar actualizaciones',
    },
    fr: {
      sola: 'Mise à jour vers la version {v}…',
      buscant: 'Recherche de mises à jour…', darrera: 'Vous avez déjà la dernière version ({v}).', error: "Impossible de vérifier. Êtes-vous connecté à Internet ?",
      titolWeb: 'Une mise à jour est disponible', web: "La version {v} est disponible (vous avez la {a}). Elle s'applique en quelques secondes, sans rien réinstaller ni rien perdre.",
      actualitza: 'Mettre à jour', tard: 'Plus tard', baixant: 'Téléchargement… {p}', aplicant: 'Application…', errBaixa: 'Impossible de télécharger la mise à jour. Réessayez plus tard.',
      titolApk: 'Il faut installer la nouvelle version', apk: "La version {v} modifie des parties de l'app qui ne peuvent changer qu'en la réinstallant. Téléchargez-la et installez-la par-dessus : rien n'est perdu.",
      baixaApk: "Télécharger l'app", fet: 'Mis à jour vers la version {v}.', d: 'Fermer', nou: "Nouveautés", boto: 'Rechercher des mises à jour',
    },
    en: {
      sola: 'Updating to version {v}…',
      buscant: 'Checking for updates…', darrera: 'You already have the latest version ({v}).', error: "Couldn't check. Are you connected to the Internet?",
      titolWeb: 'An update is available', web: 'Version {v} is available (you have {a}). It installs in a few seconds, without reinstalling anything or losing anything.',
      actualitza: 'Update now', tard: 'Later', baixant: 'Downloading… {p}', aplicant: 'Applying…', errBaixa: "Couldn't download the update. Please try again later.",
      titolApk: 'The new version must be installed', apk: 'Version {v} changes parts of the app that can only be updated by reinstalling it. Download it and install it over the current one: nothing is lost.',
      baixaApk: 'Download the app', fet: 'Updated to version {v}.', d: 'Close', nou: "What's new", boto: 'Check for updates',
    },
  };
  function t(k, o) {
    const l = (document.documentElement.lang || 'ca').slice(0, 2).toLowerCase();
    let s = (TXT[l] || TXT.ca)[k] || TXT.ca[k];
    for (const x in o || {}) s = s.replace('{' + x + '}', o[x]);
    return s;
  }
  // les millores de la versió nova en l'idioma de l'app (si no n'hi ha, en català); sempre com a text, mai HTML
  function millores(j) {
    const m = j && j.millores;
    if (!m || typeof m !== 'object') return '';
    const l = (document.documentElement.lang || 'ca').slice(0, 2).toLowerCase();
    let v = m[l] || m.ca;
    if (Array.isArray(v)) v = v.filter((x) => typeof x === 'string' && x.trim()).map((x) => '• ' + x.trim()).join('\n');
    return typeof v === 'string' ? v.trim().slice(0, 1500) : '';
  }
  const mesNova = (a, b) => {
    const pa = String(a).replace(/^v/i, '').split(/[.\s-]/).map((x) => parseInt(x, 10) || 0);
    const pb = String(b).replace(/^v/i, '').split(/[.\s-]/).map((x) => parseInt(x, 10) || 0);
    for (let i = 0; i < Math.max(pa.length, pb.length); i++) if ((pa[i] || 0) !== (pb[i] || 0)) return (pa[i] || 0) > (pb[i] || 0);
    return false;
  };
  const ls = {
    get(k, d) { try { const v = localStorage.getItem('xact.' + APP + '.' + k); return v === null ? d : JSON.parse(v); } catch { return d; } },
    set(k, v) { try { localStorage.setItem('xact.' + APP + '.' + k, JSON.stringify(v)); } catch { /* res */ } },
  };
  const mb = (b) => (b / 1048576).toFixed(1).replace('.', ',') + ' MB';

  // ---------- diàleg propi (Blau pissarra; no depèn de l'app) ----------
  function estil() {
    if (document.getElementById('xact-estil')) return;
    const s = document.createElement('style');
    s.id = 'xact-estil';
    s.textContent = `
.xact-fons{position:fixed;inset:0;z-index:2147483000;background:rgba(15,22,32,.6);display:grid;place-items:center;padding:16px;font:16px/1.45 system-ui,-apple-system,'Segoe UI',Roboto,sans-serif}
.xact-c{background:#27354A;color:#F6EFE2;border:1px solid #41506A;border-radius:18px;max-width:420px;width:100%;padding:20px 20px 16px;box-shadow:0 18px 50px rgba(0,0,0,.35)}
.xact-c h2{margin:0 0 8px;font-size:19px}
.xact-c p{margin:0 0 14px;color:#B9B2A5}
.xact-nou{margin:-4px 0 14px;padding:10px 12px;background:#31405A;border-radius:12px;max-height:40vh;overflow:auto}
.xact-nou h3{margin:0 0 4px;font-size:15px;color:#FFA82E}
.xact-nou div{color:#F6EFE2;white-space:pre-line;font-size:15px}
.xact-b{display:flex;gap:10px;justify-content:flex-end;flex-wrap:wrap}
.xact-b button{font:inherit;border:0;border-radius:12px;padding:11px 18px;cursor:pointer;background:#31405A;color:#F6EFE2}
.xact-b button.p{background:linear-gradient(135deg,#FFA82E,#F2650F);color:#1E2A3B;font-weight:700}
.xact-barra{height:8px;border-radius:8px;background:#31405A;overflow:hidden;margin:0 0 14px}
.xact-c [hidden]{display:none!important}
.xact-sola{position:fixed;left:50%;top:calc(12px + env(safe-area-inset-top,0px));transform:translateX(-50%);z-index:2147483000;background:#27354A;color:#F6EFE2;border:1px solid #41506A;border-radius:999px;padding:8px 16px;font:15px/1.3 system-ui,-apple-system,'Segoe UI',Roboto,sans-serif;box-shadow:0 8px 24px rgba(0,0,0,.3);pointer-events:none}
.xact-barra i{display:block;height:100%;width:0;background:linear-gradient(90deg,#FFA82E,#F2650F);transition:width .2s}`;
    document.head.appendChild(s);
  }
  function dialeg(titol, text, botons, nou) {
    estil();
    return new Promise((ok) => {
      const f = document.createElement('div');
      f.className = 'xact-fons';
      f.innerHTML = '<div class="xact-c" role="dialog" aria-modal="true"><h2></h2><p></p><div class="xact-nou" hidden><h3></h3><div></div></div><div class="xact-barra" hidden><i></i></div><div class="xact-b"></div></div>';
      f.querySelector('h2').textContent = titol;
      f.querySelector('p').textContent = text;
      if (nou) {
        const n = f.querySelector('.xact-nou');
        n.querySelector('h3').textContent = t('nou');
        n.querySelector('div').textContent = nou;
        n.hidden = false;
      }
      const tanca = (v) => { f.remove(); ok(v); };
      for (const b of botons) {
        const e = document.createElement('button');
        e.type = 'button';
        e.textContent = b.text;
        if (b.primari) e.className = 'p';
        e.onclick = () => (b.fes ? b.fes(f, tanca) : tanca(b.valor));
        f.querySelector('.xact-b').appendChild(e);
      }
      document.body.appendChild(f);
    });
  }

  // Mirall (29/11/2026): durant els partits LaLiga fa bloquejar les IP de Cloudflare a Espanya i xoriguer.dev no respon.
  // Llavors es llegeix la còpia de GitHub Pages (XoriguerMirall/mirall_github.py), que porta els seus propis enllaços
  // (zip, APK) a GitHub. Si xoriguer.dev no contesta en 8 s, es prova el mirall.
  const MIRALLS = ['https://xoriguer.dev/', 'https://xorigu3r.github.io/'];
  async function baixaJson(u, ms) {
    const ac = window.AbortController ? new AbortController() : null;
    const tm = ac ? setTimeout(() => ac.abort(), ms) : 0;
    try {
      const r = await fetch(`${u}?t=${Date.now()}`, { cache: 'no-store', signal: ac ? ac.signal : undefined });
      if (!r.ok) throw new Error('HTTP ' + r.status);
      return await r.json();
    } finally { clearTimeout(tm); }
  }
  async function llegeixVersio() {
    if (URL_VERSIO) return baixaJson(URL_VERSIO, 20000);
    let err;
    for (const b of MIRALLS) {
      try { return await baixaJson(`${b}versions/${APP}/versio.json`, 8000); } catch (e) { err = e; }
    }
    throw err;
  }

  async function actualitzaWeb(j) {
    return dialeg(t('titolWeb'), t('web', { v: j.web, a: VERSIO }) + (j.web_mida ? ` (${mb(j.web_mida)})` : ''), [
      { text: t('tard'), valor: 'tard' },
      {
        text: t('actualitza'), primari: true,
        fes: async (f, tanca) => {
          const p = f.querySelector('p'), barra = f.querySelector('.xact-barra'), b = f.querySelector('.xact-b');
          b.hidden = true; barra.hidden = false;
          p.textContent = t('baixant', { p: '' });
          const esc = P.addListener('progres', (e) => {
            const tot = e.total > 0 ? e.total : j.web_mida || 0;
            p.textContent = t('baixant', { p: tot ? Math.round((e.bytes / tot) * 100) + ' %' : mb(e.bytes) });
            if (tot) barra.firstChild.style.width = Math.min(100, (e.bytes / tot) * 100) + '%';
          });
          try {
            const { cami } = await P.baixa({ url: j.web_zip, sha256: j.web_sha256 || '', versio: j.web, app: APP, firma: j.web_firma || '', apkMin: j.apk_min || 0 });
            p.textContent = t('aplicant');
            barra.firstChild.style.width = '100%';
            ls.set('acabaDActualitzar', j.web);
            await P.aplica({ cami, versio: j.web });   // la pàgina es torna a carregar sola
          } catch (e) {
            try { const h = await esc; if (h && h.remove) h.remove(); } catch { /* res */ }
            p.textContent = t('errBaixa');
            barra.hidden = true; b.hidden = false;
            b.innerHTML = '';
            const x = document.createElement('button');
            x.type = 'button'; x.textContent = t('d'); x.onclick = () => tanca('error');
            b.appendChild(x);
          }
        },
      },
    ], millores(j));
  }

  // s'actualitza sola (opció sola): baixa en segon pla i aplica, mai mentre l'app està ocupada (a mitja ruta)
  const espera = async () => { while (OCUPADA && OCUPADA()) await new Promise((r) => setTimeout(r, 30000)); };
  async function actualitzaSola(j) {
    await espera();
    estil();
    const av = document.createElement('div');
    av.className = 'xact-sola';
    av.textContent = t('sola', { v: j.web });
    document.body.appendChild(av);
    try {
      const { cami } = await P.baixa({ url: j.web_zip, sha256: j.web_sha256 || '', versio: j.web, app: APP, firma: j.web_firma || '', apkMin: j.apk_min || 0 });
      if (OCUPADA && OCUPADA()) { av.hidden = true; await espera(); av.hidden = false; }
      ls.set('acabaDActualitzar', j.web);
      ls.set('nou', millores(j));
      await P.aplica({ cami, versio: j.web });   // la pàgina es torna a carregar sola i diu què hi ha de nou
    } catch {
      av.remove();   // ho tornarà a provar la propera vegada que s'obri
    }
  }

  async function demanaApk(j) {
    const v = await dialeg(t('titolApk'), t('apk', { v: j.versio || '' }), [
      { text: t('tard'), valor: 'tard' },
      { text: t('baixaApk'), valor: 'ok', primari: true },
    ], millores(j));
    // només enllaços https de xoriguer.dev o del mirall (XoriguerActualitza.obre ho comprova)
    if (v === 'ok') P.obre({ url: j.apk }).catch(() => dialeg(t('errBaixa'), '', [{ text: 'OK', primari: true, valor: 'ok' }]));
    return v;
  }

  /** true si ho ha gestionat (app d'Android amb el connector); false perquè l'app faci el seu (web, escriptori). */
  async function comprova(manual, avisa) {
    if (!P) return false;
    await iniciat;
    // on surt el resultat: on diu l'app o, si no en té, en un diàleg (només si l'ha demanat la persona)
    const diu = (s) => { if (avisa) avisa(s); else if (manual && s && s !== t('buscant')) dialeg(s, '', [{ text: 'OK', primari: true, valor: 'ok' }]); };
    // automàtic: cada cop que s'obre l'app (i en tornar-hi si fa més d'una hora), un sol cop alhora.
    // (fins al 22/11/2026 era un cop cada 20 h i «Més tard» amagava aquella versió per sempre: no avisava en obrir l'app)
    if (!manual) {
      if (mirant || Date.now() - darrera < 3600e3) return true;
      darrera = Date.now();
    }
    mirant = true;
    try { return await comprovaAra(manual, diu); } finally { mirant = false; }
  }
  async function comprovaAra(manual, diu) {
    diu(t('buscant'));
    let info, j;
    try {
      info = await P.info();
      j = await llegeixVersio();
    } catch {
      diu(t('error'));
      return true;
    }
    // les APK que exigeixen signatura (info.firma) no ofereixen una versió sense web_firma ni sha256
    const signada = !info.firma || (j.web_firma && j.web_sha256);
    const webNova = j.web && j.web_zip && signada && mesNova(j.web, VERSIO) && (info.apkCodi || 0) >= (j.apk_min || 0) && j.web !== info.fallida;
    const apkNova = j.apk && j.apk_codi && j.apk_codi > (info.apkCodi || 0);
    // «Més tard» només val fins que es torna a obrir l'app: llavors torna a avisar
    if (webNova) {
      diu('');
      if (SOLA && !manual) await actualitzaSola(j);
      else await actualitzaWeb(j);
    } else if (apkNova && ((j.apk_min || 0) > (info.apkCodi || 0) || SOLA)) {
      // la part web nova necessita una APK nova (o l'app vol saber-ho sempre: opció sola)
      diu('');
      if (SOLA && !manual) await espera();
      await demanaApk(j);
    } else if (apkNova && manual) {
      diu('');
      await demanaApk(j);
    } else {
      diu(t('darrera', { v: VERSIO }));
    }
    return true;
  }

  async function inicia(o) {
    APP = o.app;
    VERSIO = String(o.versio);
    URL_VERSIO = o.url || '';
    SOLA = !!o.sola;
    OCUPADA = typeof o.ocupada === 'function' ? o.ocupada : null;   // opcional: un versio.json que no és a xoriguer.dev (p. ex. XIU, a GitHub Pages)
    if (!P) return;
    iniciat = (async () => {
      try {
        await P.confirma();                       // aquesta versió arrenca bé
        // a l'app no hi ha d'haver service worker (serviria fitxers vells)
        if (navigator.serviceWorker) {
          const rs = await navigator.serviceWorker.getRegistrations();
          for (const r of rs) await r.unregister();
        }
      } catch { /* res */ }
      const fet = ls.get('acabaDActualitzar', '');
      if (fet) {
        ls.set('acabaDActualitzar', '');
        const nou = ls.get('nou', '');
        ls.set('nou', '');
        if (fet === VERSIO) dialeg(t('fet', { v: VERSIO }), '', [{ text: 'OK', primari: true, valor: 'ok' }], nou);
      }
    })();
    setTimeout(() => comprova(false), 3000);
    // l'app torna del segon pla: si fa més d'una hora que no ha mirat, torna a mirar
    document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') comprova(false); });
  }

  window.XActualitza = { inicia, comprova, text: t, natiu: !!P };
})();
