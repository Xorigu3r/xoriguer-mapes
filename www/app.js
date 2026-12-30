// Xoriguer Mapes — app: mapa, cerca, ruta, navegació amb veu, radars i simulació.
import * as maplibregl from './vendor/maplibre-gl.mjs';
import { estil, posaEscuts, RUTA } from './estil.js';

const VERSIO = '0.9.6';
const NAV = window.NAV, I18N = window.I18N;
const T_ = (s, v) => I18N.t(s, v);
const $ = (s) => document.querySelector(s);
const VALHALLA = 'https://valhalla1.openstreetmap.de';
/* ---------- Rutes i cerca sense connexió: Valhalla dins el mòbil (RutesPlugin) amb el paquet de la zona ---------- */
const RUTES_URL = localStorage.getItem('xm.rutesProves') || 'https://xoriguer.dev/xoriguer-mapes/rutes.json';
const instalRutes = () => { try { return JSON.parse(localStorage.getItem('xm.rutes') || '[]'); } catch { return []; } };
const dinsBB = (b, [lon, lat]) => lon >= b[0] && lon <= b[2] && lat >= b[1] && lat <= b[3];
const paquetRutes = (punts) => (NATIU ? instalRutes().find((p) => punts.every((x) => dinsBB(p.bounds, x))) : null);
async function valhallaLocal(p, accio, c) {
  let r;
  try { r = await NP.rutes.ruta({ fitxer: p.tar, accio, json: JSON.stringify(c) }); }
  catch (e) { const m = String(e?.message || e); throw Object.assign(new Error(m), { cos: m, local: true }); }
  return JSON.parse(r.text);
}
/** Petició a Valhalla: al servidor i, si no hi ha connexió o no respon, al mòbil (si hi ha el paquet de la zona). */
async function valhalla(accio, c, punts, ms = 25000) {
  const p = paquetRutes(punts);
  if (p && !navigator.onLine) return valhallaLocal(p, accio, c);
  if (p && accio === 'route') ms = 7000;   // amb el paquet al mòbil no cal esperar 25 s quan la cobertura és dolenta
  try { return await json(`${VALHALLA}/${accio}`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(c) }, ms); }
  catch (e) {
    const st = +((/HTTP (\d+)/.exec(e?.message || '') || [])[1] || 0);
    if (p && (!e.cos || st === 429 || st >= 500)) return valhallaLocal(p, accio, c);
    throw e;
  }
}
async function cercaLocal(q, c) {
  // El paquet que cobreix on ets i, d'aquests, el més gran (amb Catalunya i Espanya, Salamanca només és a Espanya)
  const area = (b) => (b[2] - b[0]) * (b[3] - b[1]);
  const p = instalRutes().filter((x) => x.cerca).sort((a, b) => ((dinsBB(b.bounds, [c.lng, c.lat]) ? 1 : 0) - (dinsBB(a.bounds, [c.lng, c.lat]) ? 1 : 0))
    || area(b.bounds) - area(a.bounds))[0];
  if (!p || !NP?.rutes) throw new Error('sense paquet');
  const r = await NP.rutes.cerca({ fitxer: p.cerca, q, lon: c.lng, lat: c.lat, n: 8 });
  return (r.llocs || []).map((l) => ({ nom: l.nom, lloc: l.lloc, lon: l.lon, lat: l.lat }));
}
const teCercaLocal = () => NATIU && instalRutes().some((x) => x.cerca);
const LOC = () => ({ ca: 'ca-ES', es: 'es-ES', fr: 'fr-FR', en: 'en-GB', eu: 'eu-ES', gl: 'gl-ES' }[I18N.llengua] || 'ca-ES');

/* ---------------------------------------- Ajustos ---------------------------------------- */
const AJ_DEF = { silenci: false, parla: 'girs', veu: '', sortida: 'auto', ritme: 1, volum: 1, peatges: true, radars: true, aparca: true, mode: 'auto', idioma: '',
  vehicle: 'cotxe', etiqueta: '', combustible: 'g95', asfalt: true, ferris: false, obres: true, gent: true, principals: true, estalvi: 'auto', avisVel: 'no', margeVel: 5, paraula: true, obreCotxe: false, whatsapp: false, waRespon: true, waAudios: true, consum: 6.5, consumKwh: 17, autonomia: 400, bateria: 80, alcada: '', pes: '', llarg: '',
  passos: true, descans: true, aparcaDesti: true, habitual: true, meteo: true, humor: true };
let AJ = { ...AJ_DEF };
try { AJ = { ...AJ_DEF, ...JSON.parse(localStorage.getItem('xm.ajustos') || '{}') }; } catch {}
// 0.8.19: «com una trucada» tallava la música, mostrava la trucada al cotxe i arribava tard: passa a automàtic (un sol cop)
// 0.9.4 (28/12/2026): Mapes ja no s'obre sola amb el Bluetooth del cotxe (ho va demanar l'usuari). Un sol cop: es pot tornar a activar
if (!AJ.obreV2) { AJ.obreCotxe = false; AJ.obreV2 = true; try { localStorage.setItem('xm.ajustos', JSON.stringify(AJ)); } catch {} }
// La marca es posa sempre: si no, qui triava «com una trucada» per primer cop la perdia en tornar a obrir l'app (0.9.2)
if (!AJ.sortidaV2) { if (AJ.sortida === 'trucada') AJ.sortida = 'auto'; AJ.sortidaV2 = true; try { localStorage.setItem('xm.ajustos', JSON.stringify(AJ)); } catch {} }
// 0.8.31 (18/12/2026): a la prova al cotxe, massa avisos. Per defecte només els girs i els radars, i sense xiulets d'excés de
// velocitat (cada 30 s). Un sol cop: després es pot tornar a triar «Tot» als Ajustos.
if (!AJ.necessariV1) {
  if (AJ.parla === 'tot' || AJ.parla === 'tranquil') AJ.parla = 'girs';
  if (AJ.avisVel === 'so') AJ.avisVel = 'no';
  AJ.necessariV1 = true;
  try { localStorage.setItem('xm.ajustos', JSON.stringify(AJ)); } catch {}
}
const desaAj = () => localStorage.setItem('xm.ajustos', JSON.stringify(AJ));
I18N.posa(AJ.idioma || localStorage.getItem('idioma') || '');
document.documentElement.lang = I18N.llengua;
I18N.tradueix(document.body);

/* ---------------------------------------- Utilitats ---------------------------------------- */
let toastT;
/* Resposta a una ordre de veu: cartell gran amb el que has dit i la resposta, 10 s (o fins que el toques) */
let respT, ordreDita = '';
function resposta(t, ms = 10000) {
  const el = $('#resposta'); if (!el) { toast(t, 5000); return; }
  $('#resp-dit').textContent = ordreDita ? '«' + ordreDita + '»' : '';
  $('#resp-text').textContent = t; el.hidden = false;
  clearTimeout(respT); respT = setTimeout(() => { el.hidden = true; ordreDita = ''; }, ms);
}
const mostraToast = (t, ms) => toast(t, ms);
function toast(t, ms = 3000) { const el = $('#toast'); el.textContent = t; el.hidden = false; clearTimeout(toastT); toastT = setTimeout(() => { el.hidden = true; }, ms); }
/** El mateix, amb un botó («Desfés», «Treu-lo»). */
function toastBoto(t, boto, fes, ms = 7000) {
  toast(t, ms);
  const b = document.createElement('button'); b.className = 'toast-b'; b.textContent = boto;
  b.addEventListener('click', (e) => { e.stopPropagation(); $('#toast').hidden = true; fes(); });
  $('#toast').append(b);
}
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
async function json(url, op = {}, ms = 15000) {
  const ac = new AbortController(), t = setTimeout(() => ac.abort(), ms);
  try { const r = await fetch(url, { ...op, signal: ac.signal }); if (!r.ok) throw Object.assign(new Error('HTTP ' + r.status), { cos: await r.text().catch(() => '') }); return await r.json(); }
  finally { clearTimeout(t); }
}
/** Text d'una web que no envia CORS (DGT, Servei Català de Trànsit): a l'APK, amb el client HTTP natiu de Capacitor; al
 *  navegador, directament i, si no es pot, pel pont del servidor de proves (scripts/serve.mjs). */
const respCotxe = new Map();
window.__xmResp = (id, ok, t) => { const f = respCotxe.get(id); respCotxe.delete(id); if (f) f(ok, t); };
async function text(url, ms = 30000) {
  if (COTXE) {
    const id = 'r' + Math.random().toString(36).slice(2);
    return await new Promise((res, rej) => {
      const t = setTimeout(() => { respCotxe.delete(id); rej(new Error('temps')); }, ms + 5000);
      respCotxe.set(id, (ok, txt) => { clearTimeout(t); ok ? res(txt) : rej(new Error(txt || 'error')); });
      window.XMCotxe.baixa(url, id, ms);
    });
  }
  const H = window.Capacitor && window.Capacitor.Plugins && window.Capacitor.Plugins.CapacitorHttp;
  if (window.Capacitor?.isNativePlatform?.() && H) {
    const r = await Promise.race([H.request({ url, method: 'GET', responseType: 'text', connectTimeout: ms, readTimeout: ms }),
      new Promise((_, ko) => setTimeout(() => ko(new Error('temps')), ms + 3000))]);
    if (r.status >= 400) throw new Error('HTTP ' + r.status);
    return typeof r.data === 'string' ? r.data : JSON.stringify(r.data);
  }
  for (const u of [url, '/__pont?u=' + encodeURIComponent(url)]) {
    const ac = new AbortController(), t = setTimeout(() => ac.abort(), ms);
    try { const r = await fetch(u, { signal: ac.signal }); if (r.ok) return await r.text(); } catch {} finally { clearTimeout(t); }
  }
  throw new Error('No es pot baixar ' + url);
}
const hora = (d) => d.toLocaleTimeString(LOC(), { hour: '2-digit', minute: '2-digit' });
function durada(s) {
  const m = Math.round(s / 60);
  return m < 60 ? T_('{m} min', { m }) : T_('{h} h {m} min', { h: Math.floor(m / 60), m: m % 60 });
}

/* Elevació del sol (graus) per decidir dia o nit. */
function sol(lat, lon, d = new Date()) {
  const rad = Math.PI / 180, dia = (Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate()) - Date.UTC(d.getUTCFullYear(), 0, 0)) / 864e5;
  const decl = -23.44 * Math.cos(rad * (360 / 365) * (dia + 10));
  const h = (d.getUTCHours() + d.getUTCMinutes() / 60 + lon / 15 - 12) * 15;
  return Math.asin(Math.sin(lat * rad) * Math.sin(decl * rad) + Math.cos(lat * rad) * Math.cos(decl * rad) * Math.cos(h * rad)) / rad;
}

/* ---------------------------------------- Fletxes ---------------------------------------- */
const ANGLE = { straight: 0, 'slight right': 45, right: 90, 'sharp right': 135, 'slight left': -45, left: -90, 'sharp left': -135, uturn: 180 };
function fletxa(mod, tipus, color = '#F6EFE2', gruix = 5) {
  const st = `fill="none" stroke="${color}" stroke-width="${gruix}" stroke-linecap="round" stroke-linejoin="round"`;
  const cap = (x, y, a) => {   // punta de fletxa a (x,y) mirant cap a l'angle a (graus, 0 = amunt)
    const r = a * Math.PI / 180, dx = Math.sin(r), dy = -Math.cos(r), px = -dy, py = dx;
    return `<path d="M${x + dx * 7} ${y + dy * 7} L${x + px * 7} ${y + py * 7} L${x - px * 7} ${y - py * 7}Z" fill="${color}"/>`;
  };
  if (tipus === 'arrive') return `<svg viewBox="0 0 48 48"><path d="M24 44s-12-13-12-22a12 12 0 0 1 24 0c0 9-12 22-12 22z" fill="${color}"/><circle cx="24" cy="22" r="5" fill="#27354A"/></svg>`;
  const a = ANGLE[mod] ?? 0;
  if (tipus === 'roundabout' || tipus === 'rotary') return rotondaApple(a, color);
  return fletxaApple(a, color);
}
/* Rotonda com Apple Maps: anella apagada, el tros que es recorre (de l'entrada a la sortida, en el sentit de la
   circulació, antihorari) en traç ple, i la sortida amb la punta ampla. viewBox 48×52, centre (24,24), radi 10. */
function rotondaApple(a, color) {
  const f = (v) => v.toFixed(1), R = 8.5, cx = 24, cy = 27;
  const pt = (g, r = R) => [cx + r * Math.sin(g * Math.PI / 180), cy - r * Math.cos(g * Math.PI / 180)];
  const st = `fill="none" stroke="${color}" stroke-width="5.5" stroke-linecap="butt" stroke-linejoin="round"`;
  // de baix (180°) girant en sentit antihorari fins a l'angle de sortida (a: 0 recte, 90 dreta, -90 esquerra...)
  const fi = ((a % 360) + 360) % 360, recorregut = (180 - fi + 360) % 360 || 360;
  const [x0, y0] = pt(180), [x1, y1] = pt(fi), [x2, y2] = pt(fi, R + 6);
  const gran = recorregut > 180 ? 1 : 0;
  const dx = Math.sin(fi * Math.PI / 180), dy = -Math.cos(fi * Math.PI / 180), px = -dy, py = dx;
  const punta = `<path d="M${f(x2 + dx * 9.5)} ${f(y2 + dy * 9.5)} L${f(x2 + px * 8.5)} ${f(y2 + py * 8.5)} L${f(x2 - px * 8.5)} ${f(y2 - py * 8.5)}Z" fill="${color}" stroke="${color}" stroke-width="2" stroke-linejoin="round"/>`;
  return `<svg viewBox="0 0 48 52"><circle cx="${cx}" cy="${cy}" r="${R}" fill="none" stroke="${color}" stroke-opacity=".35" stroke-width="4.5"/>`
    + `<path d="M${cx} 51 V${f(y0)} A${R} ${R} 0 ${gran} 0 ${f(x1)} ${f(y1)} L${f(x2)} ${f(y2)}" ${st}/>${punta}</svg>`;
}
/* Fletxa amb el dibuix d'Apple Maps: tija gruixuda, punta triangular ampla i corba suau als girs (viewBox 48×52).
   a: angle en graus (0 recte, ±45 lleuger, ±90 gir, ±135 tancat, 180 mitja volta). */
function fletxaApple(a, color) {
  const st = `fill="none" stroke="${color}" stroke-width="6.5" stroke-linejoin="round"`;
  const punta = (x, y, dx, dy, llarg = 13, ample = 11.5) => {   // base centrada a (x,y), mirant cap a (dx,dy)
    const px = -dy, py = dx, f = (v) => v.toFixed(1);
    return `<path d="M${f(x + dx * llarg)} ${f(y + dy * llarg)} L${f(x + px * ample)} ${f(y + py * ample)} L${f(x - px * ample)} ${f(y - py * ample)}Z" fill="${color}" stroke="${color}" stroke-width="2" stroke-linejoin="round"/>`;
  };
  const svg = (dins) => `<svg viewBox="0 0 48 52">${dins}</svg>`;
  if (a === 180) return svg(`<path d="M31 51 V22 A7 7 0 0 0 17 22 V30" ${st}/>${punta(17, 29, 0, 1)}`);
  const s = Math.sign(a), b = Math.abs(a), k = Math.SQRT1_2;
  if (b === 0) return svg(`<path d="M24 51 V19" ${st}/>${punta(24, 20, 0, -1, 15, 12)}`);
  if (b === 45) { const x0 = 24 - s * 7; return svg(`<path d="M${x0} 51 V36 Q${x0} 28 ${x0 + s * 11} 17" ${st}/>${punta(x0 + s * 10.3, 17.7, s * k, -k)}`); }
  if (b === 90) { const x0 = 24 - s * 10; return svg(`<path d="M${x0} 51 V32 Q${x0} 20 ${x0 + s * 12} 20" ${st}/>${punta(x0 + s * 11, 20, s, 0)}`); }
  const x0 = 24 - s * 9;   // 135: tancat, torna enrere
  return svg(`<path d="M${x0} 51 V18 Q${x0} 12 ${x0 + s * 12} 24" ${st}/>${punta(x0 + s * 11.3, 23.3, s * k, k)}`);
}
/** Fletxa d'un carril amb totes les direccions que permet: la que cal fer servir en clar i la resta apagades. */
const DIR_CARRIL = { none: 'straight', 'slight_right': 'slight right', 'slight_left': 'slight left', 'sharp_right': 'sharp right', 'sharp_left': 'sharp left' };
function carrilSvg(l) {
  const dirs = (l.dir.length ? l.dir : ['straight']).map((d) => DIR_CARRIL[d] || d);
  const usa = l.bo ? (DIR_CARRIL[l.usa] || l.usa || dirs[0]) : '';
  // Amb més d'una direcció, totes surten de la mateixa tija (al mig), com Apple: si no, quedaven una al costat de l'altra.
  const junt = dirs.length > 1;
  const tija = (a) => { const b = Math.abs(a), s = Math.sign(a); return b === 180 ? 31 : b === 45 ? 24 - s * 7 : b === 90 ? 24 - s * 10 : b === 135 ? 24 - s * 9 : 24; };
  const dins = (d, color) => {
    const a = ANGLE[d] ?? 0, cos = fletxaApple(a, color).replace(/^<svg[^>]*>|<\/svg>$/g, '');
    return junt ? `<g transform="translate(${24 - tija(a)} 0)">${cos}</g>` : cos;
  };
  const apagat = '#7C8387';
  return `<svg viewBox="${junt ? '-3 0 54 52' : '0 0 48 52'}">${dirs.filter((d) => d !== usa).map((d) => dins(d, apagat)).join('')}${usa ? dins(usa, BLAU_FLETXA) : ''}</svg>`;
}
/** Les fletxes de les indicacions, en blau (es veuen més que en blanc). */
const BLAU_FLETXA = '#6CC0FF';   // més clar (27/12/2026): #2F9BFF gairebé no contrastava amb els carrils que no serveixen
const iconaPas = (p, color) => fletxa(p.tipus === 'off ramp' || p.tipus === 'fork' ? (p.mod || 'slight right') : p.mod, p.tipus, color);

/* ---------------------------------------- Mapa ---------------------------------------- */
let modeMapa = 'dia';
function modeAra(c) {
  if (AJ.mode !== 'auto') return AJ.mode;
  return sol(c.lat, c.lng) < -3 ? 'nit' : 'dia';
}
/* ------------------------- Mapes sense connexió i lletres desades -------------------------
   Les tessel·les passen pel protocol xt://: primer els paquets .pmtiles baixats al mòbil (els mateixos de Xoriguer Radars:
   esquema OpenMapTiles, com OpenFreeMap) i, si no n'hi ha, internet. Les lletres del mapa (xc://) es desen el primer cop. */
const TJ_URL = 'https://tiles.openfreemap.org/planet';
let plantP = null, paquets = [];
function plantillaTesseles() {
  plantP ||= json(TJ_URL, {}, 4000).then((tj) => { localStorage.setItem('xm.tesseles', tj.tiles[0]); return tj.tiles[0]; })
    .catch((e) => { const v = localStorage.getItem('xm.tesseles'); if (v) return v; plantP = null; throw e; });
  return plantP;
}
async function tessellaPaquet(z, x, y) {
  if (!paquets.length) return null;
  const n = 2 ** z, lon = ((x + 0.5) / n) * 360 - 180, lat = Math.atan(Math.sinh(Math.PI * (1 - (2 * (y + 0.5)) / n))) * 180 / Math.PI;
  for (const p of paquets) {
    const [w, s, e, nn] = p.bounds;
    if (lon < w || lon > e || lat < s || lat > nn) continue;
    try { const r = await p.pm.getZxy(z, x, y); if (r && r.data) return r.data; } catch (err) { console.warn('Paquet', p.id, err); }
  }
  return null;
}
maplibregl.addProtocol('xt', async (params, ac) => {
  const [z, x, y] = params.url.slice('xt://'.length).split('/').map(Number);
  const dePaquet = await tessellaPaquet(z, x, y);
  if (dePaquet) return { data: dePaquet };
  // Precarregada al llarg de la ruta: sempre d'aquí primer (és d'aquest viatge). Amb cobertura dolenta, el mòbil diu que hi ha
  // connexió, la petició no acaba mai i el mapa quedava en blanc tot i tenir la peça.
  { const d = await tessellaRuta(z, x, y); if (d) return { data: d }; }
  let t;
  try { t = await plantillaTesseles(); } catch (e) { const d = await tessellaRuta(z, x, y); if (d) return { data: d }; throw e; }
  let r;
  try { r = await fetch(t.replace('{z}', z).replace('{x}', x).replace('{y}', y), { signal: ac.signal }); }
  catch (e) { const d = await tessellaRuta(z, x, y); if (d) return { data: d }; throw e; }
  if (r.status === 204 || r.status === 404) return { data: new ArrayBuffer(0) };   // mar
  if (!r.ok) throw new Error('Tessel·la ' + r.status);
  return { data: await r.arrayBuffer() };
});
/* -------------------- Mapa precarregat al llarg de la ruta --------------------
   En començar una ruta es baixen, a poc a poc, les peces del mapa per on passarà (zoom 14, el més detallat, i 12 i 10 per a
   la vista de lluny). Si a mig camí no hi ha cobertura, el mapa no queda en blanc. Només es guarda la ruta d'ara. */
const CAU_RUTA = 'xm-ruta';
const cauRuta = () => caches.open(CAU_RUTA).catch(() => null);
const urlRuta = (z, x, y) => `https://xm-ruta.local/${z}/${x}/${y}`;
async function tessellaRuta(z, x, y) {
  const c = await cauRuta(); const r = c && (await c.match(urlRuta(z, x, y)));
  return r ? r.arrayBuffer() : null;
}
let precN = 0;
function tessellesRuta(rt) {
  const out = new Map(), afegeix = (z, x, y) => out.set(`${z}/${x}/${y}`, [z, x, y]);
  const tile = (z, lon, lat) => { const n = 2 ** z, r = lat * Math.PI / 180;
    return [(lon + 180) / 360 * n, (1 - Math.log(Math.tan(r) + 1 / Math.cos(r)) / Math.PI) / 2 * n]; };
  for (let al = 0; al <= rt.m; al += 150) {
    const [lon, lat] = NAV.puntA(rt, al).pt;
    // zoom 14: la peça on passa i, si la ruta va a prop de la vora (menys d'un quart), també la del costat
    const [fx, fy] = tile(14, lon, lat), x = Math.floor(fx), y = Math.floor(fy);
    afegeix(14, x, y);
    const dx = fx - x, dy = fy - y;
    if (dx < 0.25) afegeix(14, x - 1, y); if (dx > 0.75) afegeix(14, x + 1, y);
    if (dy < 0.25) afegeix(14, x, y - 1); if (dy > 0.75) afegeix(14, x, y + 1);
    for (const z of [12, 10]) { const [gx, gy] = tile(z, lon, lat); afegeix(z, Math.floor(gx), Math.floor(gy)); }
  }
  return [...out.values()];
}
async function precarregaRuta(rt, mante = false) {   // mante: ruta recalculada, només les peces que falten
  const n = ++precN;
  if (!rt || navigator.connection?.saveData) return;
  if (!mante) try { await caches.delete(CAU_RUTA); } catch {}
  let t; try { t = await plantillaTesseles(); } catch { return; }
  const c = await cauRuta(); if (!c) return;
  // Si hi ha mapes baixats que ja cobreixen el tros, no cal. Com a molt 1.500 peces (uns 1.000 km de ruta) amb Wi-Fi i
  // 400 amb dades mòbils (uns 250 km, uns 20 MB): el mapa les hauria de baixar igualment en passar-hi
  const max = navigator.connection?.type === 'cellular' ? 400 : 1500, llista = [];
  for (const [z, x, y] of tessellesRuta(rt)) { if (!(await tessellaPaquet(z, x, y)) && !(mante && (await c.match(urlRuta(z, x, y))))) llista.push([z, x, y]); if (llista.length >= max) break; }
  let i = 0;
  const feina = async () => {
    while (i < llista.length && n === precN && nav) {
      const [z, x, y] = llista[i++];
      try {
        const r = await fetch(t.replace('{z}', z).replace('{x}', x).replace('{y}', y));
        if (r.ok && r.status !== 204) await c.put(urlRuta(z, x, y), new Response(await r.arrayBuffer()));
      } catch { if (!navigator.onLine) return; }
    }
  };
  await Promise.all([feina(), feina(), feina()]);   // 3 a la vegada: no treu velocitat al mapa que es veu
}
maplibregl.addProtocol('xc', async (params, ac) => {
  const url = 'https://' + params.url.slice('xc://'.length);
  const c = await caches.open('xm-lletres').catch(() => null);
  const desat = c && (await c.match(url));
  if (desat) return { data: await desat.arrayBuffer() };
  const r = await fetch(url, { signal: ac.signal });
  if (!r.ok) throw new Error('Lletra ' + r.status);
  const buf = await r.arrayBuffer();
  c?.put(url, new Response(buf.slice(0))).catch(() => {});
  return { data: buf };
});
function estilX(m, ll) {
  const e = estil(m, ll), o = e.sources.omt;
  e.sources.omt = { type: 'vector', tiles: ['xt://{z}/{x}/{y}'], minzoom: 0, maxzoom: 14, attribution: o.attribution };
  if (e.glyphs) e.glyphs = e.glyphs.replace('https://', 'xc://');
  return e;
}

const centreInicial = (() => { try { return JSON.parse(localStorage.getItem('xm.centre')) || [2.17, 41.39]; } catch { return [2.17, 41.39]; } })();
modeMapa = modeAra({ lng: centreInicial[0], lat: centreInicial[1] });
const pintaNit = () => document.body.classList.toggle('nit', modeMapa === 'nit');   // de nit, també els panells
pintaNit();
const map = new maplibregl.Map({
  container: 'mapa', style: estilX(modeMapa, I18N.llengua), center: centreInicial, zoom: 12,
  attributionControl: { compact: true }, fadeDuration: 0, pitchWithRotate: true, maxPitch: 65,
});
map.on('styleimagemissing', () => posaEscuts(map));
map.on('style.load', () => { posaEscuts(map); capes(); capaSatelit(); if (nav) llocsMapa(false); });
let centreT = 0;   // el moveend salta a cada fotograma mentre la càmera segueix el cotxe: es desa com a molt cada 10 s
map.on('moveend', () => { if (Date.now() - centreT < 10000) return; centreT = Date.now(); const c = map.getCenter(); localStorage.setItem('xm.centre', JSON.stringify([+c.lng.toFixed(5), +c.lat.toFixed(5)])); });
setInterval(() => { const m = modeAra(map.getCenter()); if (m !== modeMapa) { modeMapa = m; pintaNit(); map.setStyle(estilX(m, I18N.llengua)); } }, 60000);

const buit = { type: 'FeatureCollection', features: [] };
let geoCap = buit;
let geoPassos = buit, passosAl = -1;
/** Semàfors que ha afegit l'usuari: [[lon, lat]...], a sobre del carrer. Només en aquest mòbil. */
let SEMS = [];
try { SEMS = (JSON.parse(localStorage.getItem('xm.semafors') || '[]') || []).filter((s) => Array.isArray(s) && isFinite(s[0]) && isFinite(s[1])); } catch {}
let geoSemafors = buit, rutaPintada = null, semaforsAl = -1;
let geoRuta = buit, geoRadars = buit, geoAlt = buit, geoAvisos = buit, geoTransit = buit;
/* Satèl·lit (com «Satèl·lit» d'Apple Maps): ortofoto del PNOA (IGN, CC BY 4.0) a Espanya i Esri a la resta, sota les
   carreteres i els noms; i edificis en relleu quan el mapa està inclinat (navegant). */
let satelit = localStorage.getItem('xm.satelit') === '1';
function capaSatelit() {
  if (!map.getSource('sat-mon')) map.addSource('sat-mon', { type: 'raster', tileSize: 256, maxzoom: 19, attribution: 'Imatges © Esri',
    tiles: ['https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}'] });
  if (!map.getSource('sat-es')) map.addSource('sat-es', { type: 'raster', tileSize: 256, maxzoom: 19, bounds: [-9.5, 35.8, 4.5, 43.9], attribution: 'PNOA © IGN',
    tiles: ['https://www.ign.es/wmts/pnoa-ma?layer=OI.OrthoimageCoverage&style=default&tilematrixset=GoogleMapsCompatible&Service=WMTS&Request=GetTile&Version=1.0.0&Format=image/jpeg&TileMatrix={z}&TileCol={x}&TileRow={y}'] });
  const primera = map.getStyle().layers.find((l) => l.type === 'line' || l.type === 'symbol')?.id;
  for (const id of ['sat-mon', 'sat-es']) if (!map.getLayer(id)) map.addLayer({ id, type: 'raster', source: id, layout: { visibility: 'none' } }, primera);
  for (const id of ['sat-mon', 'sat-es']) map.setLayoutProperty(id, 'visibility', satelit ? 'visible' : 'none');
  if (map.getLayer('edifici')) map.setLayoutProperty('edifici', 'visibility', satelit ? 'none' : 'visible');
  $('#b-capa').classList.toggle('on', satelit);
  // Edificis en relleu: a partir del zoom 15, i només inclinat (de dalt estant no es noten i gasten)
  const fosc = modeMapa === 'nit';
  if (!map.getLayer('edificis-3d') && map.getSource('omt')) map.addLayer({ id: 'edificis-3d', type: 'fill-extrusion', source: 'omt', 'source-layer': 'building', minzoom: 15,
    paint: { 'fill-extrusion-color': fosc ? '#3B4352' : '#D9D5CE', 'fill-extrusion-opacity': 0.85,
      'fill-extrusion-height': ['coalesce', ['get', 'render_height'], 8], 'fill-extrusion-base': ['coalesce', ['get', 'render_min_height'], 0] } }, primera3d());
  if (map.getLayer('edificis-3d')) map.setLayoutProperty('edificis-3d', 'visibility', vol3d() ? 'visible' : 'none');
}
/* Edificis 3D: si el mòbil no arriba a moure el mapa amb prou fluïdesa (menys de 18 imatges per segon durant uns
   segons seguits), s'apaguen fins que es torna a obrir l'app. Es nota més un mapa que va a salts que els edificis. */
let lent3d = false;
const vol3d = () => AJ.edificis3d !== false && !lent3d && !satelit && !estalvi() && map.getPitch() > 20;
const mesura3d = { t0: 0, n: 0, lents: 0 };
function mira3d(dt) {
  if (lent3d || !map.getLayer('edificis-3d') || map.getLayoutProperty('edificis-3d', 'visibility') !== 'visible' || document.hidden) { mesura3d.n = 0; return; }
  if (dt > 0.12) return;   // una pausa (canvi de pantalla, GPS): no és lentitud del mapa
  mesura3d.n++; mesura3d.lents += dt > 1 / 18 ? 1 : 0;
  if (mesura3d.n < 150) return;   // uns 5 s
  if (mesura3d.lents / mesura3d.n > 0.6) {
    lent3d = true; map.setLayoutProperty('edificis-3d', 'visibility', 'none');
    console.info('Edificis 3D apagats: el mapa anava lent');
  }
  mesura3d.n = 0; mesura3d.lents = 0;
}
const primera3d = () => map.getLayer('ruta-vora') ? 'ruta-vora' : map.getStyle().layers.find((l) => l.type === 'symbol')?.id;
map.on('pitchend', () => { if (map.getLayer('edificis-3d')) map.setLayoutProperty('edificis-3d', 'visibility', vol3d() ? 'visible' : 'none'); });
$('#b-capa').addEventListener('click', () => {
  satelit = !satelit; localStorage.setItem('xm.satelit', satelit ? '1' : '0'); capaSatelit();
  toast(satelit ? T_('Satèl·lit') : T_('Mapa'), 1500);
});
/* -------------------- «Evita aquest carrer»: mantenir premuda la línia de la ruta (navegant o a la previsió) -------------------- */
let premRt = null, premRtPt = null;
const tocaRuta = (pt) => map.queryRenderedFeatures([[pt.x - 14, pt.y - 14], [pt.x + 14, pt.y + 14]], { layers: ['ruta', 'ruta-vora', 'ruta-cap'].filter((l) => map.getLayer(l)) }).length > 0;
function premutRuta(pt) {
  const rt = nav?.rt || prev?.rt;
  if (!rt) return;
  const f = map.queryRenderedFeatures([[pt.x - 14, pt.y - 14], [pt.x + 14, pt.y + 14]], { layers: ['ruta', 'ruta-vora', 'ruta-cap'].filter((l) => map.getLayer(l)) });
  if (!f.length) return;
  const ll = map.unproject(pt), pr = NAV.progres(rt, [ll.lng, ll.lat]);
  const ps = rt.passos[NAV.pasActual(rt, pr.al)], via = ((ps?.nom || '').split(';')[0] || (ps?.ref || '').split(';')[0] || '').trim();
  const q = NAV.puntA(rt, pr.al).pt;
  proposta({ titol: T_('Vols evitar aquest carrer?'), nom: via || T_('Aquest tros de la ruta'), det: T_('Buscaré un camí que no hi passi.'), si: T_('Evita\'l'), ms: 15000,
    fer: async () => {
      const x = { id: 'evita' + Date.now(), lat: q[1], lon: q[0] };
      if (nav) { nav.exclou.push(x); await recalcula(posActual(), true, () => via ? T_('Busco un camí sense passar per {v}.', { v: via }) : T_('Busco un altre camí.')); if (nav?.rt.senseEvitar) toast(T_('No hi ha cap altre camí: no es pot evitar.'), 5000); }
      else if (prev) { prev.exclou.push(x); prev.triat = false; await recalculaPrev(); }
    } });
}
const canvas = map.getCanvasContainer();
canvas.addEventListener('touchstart', (e) => {
  clearTimeout(premRt);
  if (e.touches.length !== 1 || !(nav || prev)) return;
  const r = canvas.getBoundingClientRect(), t = e.touches[0];
  premRtPt = { x: t.clientX - r.left, y: t.clientY - r.top };
  premRt = setTimeout(() => premutRuta(premRtPt), 650);
}, { passive: true });
canvas.addEventListener('touchmove', (e) => { const r = canvas.getBoundingClientRect(), t = e.touches[0]; if (premRtPt && Math.hypot(t.clientX - r.left - premRtPt.x, t.clientY - r.top - premRtPt.y) > 12) clearTimeout(premRt); }, { passive: true });
canvas.addEventListener('touchend', () => clearTimeout(premRt), { passive: true });
map.on('contextmenu', (e) => { if (nav || prev) premutRuta(e.point); });   // ratolí: botó dret

/* -------------------- Mode estalvi de bateria -------------------- */
let bateria = null;   // { nivell 0-1, carrega }
navigator.getBattery?.().then((b) => {
  const f = () => { const abans = estalvi(); bateria = { nivell: b.level, carrega: b.charging }; if (abans !== estalvi()) { if (map.isStyleLoaded()) capaSatelit(); if (nav && estalvi()) toast(T_('Bateria baixa: mode estalvi.'), 4000); } };
  f(); b.addEventListener('levelchange', f); b.addEventListener('chargingchange', f);
}).catch(() => {});
function estalvi() {
  if (AJ.estalvi === 'sempre') return true;
  if (AJ.estalvi === 'mai') return false;
  return !!bateria && !bateria.carrega && bateria.nivell <= 0.2;
}
function capes() {
  if (!map.getSource('ruta')) map.addSource('ruta', { type: 'geojson', data: geoRuta });
  if (!map.getSource('radars')) map.addSource('radars', { type: 'geojson', data: geoRadars });
  if (!map.getSource('rutes-alt')) map.addSource('rutes-alt', { type: 'geojson', data: geoAlt });
  if (!map.getSource('avisos')) map.addSource('avisos', { type: 'geojson', data: geoAvisos });
  const abans = map.getLayer('nom-aigua') ? 'nom-aigua' : undefined;
  // Rutes alternatives (com Apple Maps: blau clar, i es poden tocar per triar-les)
  if (!map.getLayer('alt-vora')) map.addLayer({ id: 'alt-vora', type: 'line', source: 'rutes-alt', layout: { 'line-cap': 'round', 'line-join': 'round' },
    paint: { 'line-color': RUTA.altVora, 'line-width': ['interpolate', ['linear'], ['zoom'], 6, 5, 12, 9, 18, 22, 20, 42, 22, 66] } }, abans);
  if (!map.getLayer('alt')) map.addLayer({ id: 'alt', type: 'line', source: 'rutes-alt', layout: { 'line-cap': 'round', 'line-join': 'round' },
    paint: { 'line-color': RUTA.alternativa, 'line-width': ['interpolate', ['linear'], ['zoom'], 6, 3.5, 12, 6.5, 18, 17, 20, 34, 22, 54] } }, abans);
  if (!map.getLayer('ruta-vora')) map.addLayer({ id: 'ruta-vora', type: 'line', source: 'ruta', layout: { 'line-cap': 'round', 'line-join': 'round' },
    paint: { 'line-color': RUTA.vora, 'line-width': ['interpolate', ['linear'], ['zoom'], 6, 5, 12, 9, 18, 22, 20, 42, 22, 66] } }, abans);
  if (!map.getLayer('ruta')) map.addLayer({ id: 'ruta', type: 'line', source: 'ruta', layout: { 'line-cap': 'round', 'line-join': 'round' },
    paint: { 'line-color': RUTA.color, 'line-width': ['interpolate', ['linear'], ['zoom'], 6, 3.5, 12, 6.5, 18, 17, 20, 34, 22, 54] } }, abans);
  // Els 2 km de davant del cotxe van en una font a part i petita: es retallen a cada moment sense tornar a enviar tota la ruta
  if (!map.getSource('ruta-cap')) map.addSource('ruta-cap', { type: 'geojson', data: geoCap });
  if (!map.getLayer('ruta-cap-vora')) map.addLayer({ id: 'ruta-cap-vora', type: 'line', source: 'ruta-cap', layout: { 'line-cap': 'round', 'line-join': 'round' },
    paint: { 'line-color': RUTA.vora, 'line-width': ['interpolate', ['linear'], ['zoom'], 6, 5, 12, 9, 18, 22, 20, 42, 22, 66] } }, 'ruta');
  if (!map.getLayer('ruta-cap')) map.addLayer({ id: 'ruta-cap', type: 'line', source: 'ruta-cap', layout: { 'line-cap': 'round', 'line-join': 'round' },
    paint: { 'line-color': RUTA.color, 'line-width': ['interpolate', ['linear'], ['zoom'], 6, 3.5, 12, 6.5, 18, 17, 20, 34, 22, 54] } }, abans);
  // Retencions sobre la ruta (com Apple Maps: taronja = lent, vermell = retencions, granat = aturat)
  if (!map.getSource('transit')) map.addSource('transit', { type: 'geojson', data: geoTransit });
  if (!map.getLayer('transit')) map.addLayer({ id: 'transit', type: 'line', source: 'transit', layout: { 'line-cap': 'round', 'line-join': 'round' },
    paint: { 'line-color': ['match', ['get', 'nivell'], 4, '#B3001B', 3, '#FF3B30', '#FF9F0A'], 'line-width': ['interpolate', ['linear'], ['zoom'], 6, 3.5, 12, 6.5, 18, 17, 20, 34, 22, 54] } }, abans);
  if (!map.hasImage('radar-ic')) map.addImage('radar-ic', iconaRadarMapa(), { pixelRatio: 2 });
  if (!map.getLayer('radars')) map.addLayer({ id: 'radars', type: 'symbol', source: 'radars', minzoom: 11,
    layout: { 'icon-image': 'radar-ic', 'icon-size': ['interpolate', ['linear'], ['zoom'], 11, 0.8, 15, 1.3], 'icon-allow-overlap': true, 'icon-ignore-placement': true } });
  // Semàfors de la ruta, com Apple Maps: un semàfor petit a cada cruïlla que en té (a ciutat ajuda a saber on giraràs:
  // «al segon semàfor, gira a la dreta»). Només quan el mapa és prou a prop, i els que ja s'han passat desapareixen.
  if (!map.getSource('semafors')) map.addSource('semafors', { type: 'geojson', data: geoSemafors });
  if (!map.hasImage('semafor-ic')) map.addImage('semafor-ic', iconaSemaforMapa(), { pixelRatio: 2 });
  if (!map.getLayer('semafors')) map.addLayer({ id: 'semafors', type: 'symbol', source: 'semafors', minzoom: 14,
    layout: { 'icon-image': 'semafor-ic', 'icon-anchor': 'bottom', 'icon-size': ['interpolate', ['linear'], ['zoom'], 14, 0.6, 16, 0.85, 18, 1.1],
      'icon-allow-overlap': true, 'icon-ignore-placement': true, 'icon-pitch-alignment': 'viewport' } });
  // El que ha desat l'usuari: els seus semàfors i els punts d'interès
  if (!map.getSource('meus')) map.addSource('meus', { type: 'geojson', data: buit });
  for (const k of CATS_MAPA) if (!map.hasImage('poi-' + k)) map.addImage('poi-' + k, iconaPoiMapa(CATS_DESA[k]), { pixelRatio: 2 });
  if (!map.getLayer('meus-poi')) map.addLayer({ id: 'meus-poi', type: 'symbol', source: 'meus', minzoom: 10, filter: ['==', ['get', 't'], 'poi'],
    layout: { 'icon-image': ['get', 'ic'], 'icon-size': ['interpolate', ['linear'], ['zoom'], 10, 0.6, 15, 1], 'icon-allow-overlap': true, 'icon-ignore-placement': true, 'icon-pitch-alignment': 'viewport' } });
  if (!map.getLayer('meus-sem')) map.addLayer({ id: 'meus-sem', type: 'symbol', source: 'meus', minzoom: 14, filter: ['==', ['get', 't'], 'sem'],
    layout: { 'icon-image': 'semafor-ic', 'icon-anchor': 'bottom', 'icon-size': ['interpolate', ['linear'], ['zoom'], 14, 0.6, 16, 0.85, 18, 1.1],
      'icon-allow-overlap': true, 'icon-ignore-placement': true, 'icon-pitch-alignment': 'viewport' } });
  pintaMeus();
  // Passos a nivell i ressalts de la ruta, amb el senyal de trànsit (els ressalts, només de prop: a ciutat n'hi ha molts)
  if (!map.getSource('passos')) map.addSource('passos', { type: 'geojson', data: geoPassos });
  if (!map.hasImage('pas-t')) map.addImage('pas-t', iconaPasMapa('t'), { pixelRatio: 2 });
  if (!map.hasImage('pas-r')) map.addImage('pas-r', iconaPasMapa('r'), { pixelRatio: 2 });
  for (const [t, zmin, k] of [['r', 15, 0.8], ['t', 12, 1]]) if (!map.getLayer('passos-' + t)) map.addLayer({ id: 'passos-' + t, type: 'symbol', source: 'passos', minzoom: zmin,
    filter: filtrePassos(t, passosAl), layout: { 'icon-image': 'pas-' + t, 'icon-anchor': 'bottom', 'icon-size': ['interpolate', ['linear'], ['zoom'], 12, 0.6 * k, 16, 0.95 * k, 18, 1.2 * k],
      'icon-allow-overlap': true, 'icon-ignore-placement': true, 'icon-pitch-alignment': 'viewport' } });
  if (!map.hasImage('avis-ic')) map.addImage('avis-ic', iconaAvisMapa('#FF9F0A'), { pixelRatio: 2 });
  if (!map.hasImage('tall-ic')) map.addImage('tall-ic', iconaAvisMapa('#FF3B30'), { pixelRatio: 2 });
  if (!map.getLayer('avisos')) map.addLayer({ id: 'avisos', type: 'symbol', source: 'avisos', minzoom: 8,
    layout: { 'icon-image': ['case', ['get', 'tall'], 'tall-ic', 'avis-ic'], 'icon-size': ['interpolate', ['linear'], ['zoom'], 8, 0.7, 15, 1.2], 'icon-allow-overlap': true } });
}
/* Avís de trànsit al mapa: triangle (taronja per a obres i incidències, vermell per a talls) amb el signe d'exclamació. */
const AVIS_SVG = (c) => `<svg viewBox="0 0 24 24"><path d="M12 2.5 L22.5 20.5 H1.5 Z" fill="${c}" stroke="#fff" stroke-width="1.6" stroke-linejoin="round"/><rect x="10.9" y="8.5" width="2.2" height="6.6" rx="1.1" fill="#fff"/><circle cx="12" cy="17.6" r="1.3" fill="#fff"/></svg>`;
function iconaAvisMapa(color) {
  const n = 56, c = document.createElement('canvas'); c.width = c.height = n;
  const x = c.getContext('2d'), k = n / 24;
  x.scale(k, k); x.lineJoin = 'round';
  x.beginPath(); x.moveTo(12, 2.2); x.lineTo(22.8, 20.8); x.lineTo(1.2, 20.8); x.closePath();
  x.fillStyle = color; x.fill(); x.lineWidth = 1.6; x.strokeStyle = '#fff'; x.stroke();
  x.fillStyle = '#fff'; x.beginPath(); x.roundRect(10.9, 8.5, 2.2, 6.6, 1.1); x.fill();
  x.beginPath(); x.arc(12, 17.6, 1.3, 0, Math.PI * 2); x.fill();
  return x.getImageData(0, 0, n, n);
}

/* Icona de radar taronja: cercle taronja amb vora blanca i la càmera en blanc (també a l'avís de la targeta). */
const RADAR_SVG = '<svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="11" fill="#FF9500" stroke="#fff" stroke-width="1.6"/>'
  + '<rect x="4.6" y="8.2" width="10" height="7.6" rx="1.6" fill="#fff"/><circle cx="9.6" cy="12" r="2.1" fill="#FF9500"/>'
  + '<path d="M15.2 10.6 L19.4 8.4 V15.6 L15.2 13.4 Z" fill="#fff"/></svg>';
/** Semàfor petit (com el d'Apple Maps): caixa fosca amb vora blanca i els tres llums. 24×44 px en pantalla. */
function iconaSemaforMapa() {
  const w = 48, h = 88, c = document.createElement('canvas'); c.width = w; c.height = h;
  const x = c.getContext('2d');
  x.shadowColor = 'rgba(0,0,0,.35)'; x.shadowBlur = 3; x.shadowOffsetY = 1;
  x.beginPath(); x.roundRect(4, 3, 40, 70, 12); x.fillStyle = '#fff'; x.fill();
  x.shadowColor = 'transparent';
  x.beginPath(); x.roundRect(8, 7, 32, 62, 9); x.fillStyle = '#2C2C2E'; x.fill();
  [['#FF3B30', 20], ['#FFCC00', 38], ['#34C759', 56]].forEach(([col, y]) => { x.beginPath(); x.arc(24, y, 7, 0, Math.PI * 2); x.fillStyle = col; x.fill(); });
  // el peu, que marca el punt exacte de la cruïlla
  x.beginPath(); x.moveTo(18, 73); x.lineTo(30, 73); x.lineTo(24, 86); x.closePath(); x.fillStyle = '#fff'; x.fill();
  return x.getImageData(0, 0, w, h);
}
/* Senyals de perill: P-8 (pas a nivell, la locomotora) i P-15a (ressalt). El mateix dibuix al mapa i a la targeta d'avís. */
const PAS_TRI = 'M12 2.6 L22.6 21 H1.4 Z';
const PAS_DIBUIX = {
  t: 'M7.6 16.2 V13.4 H8.3 V11.6 H9.7 V13.4 H11.2 V12.2 H12.4 V13.4 H13.2 V10.6 H12.7 V9.8 H16 V10.6 H15.6 V16.2 Z M8.1 17.6 a1.1 1.1 0 1 0 2.2 0 a1.1 1.1 0 1 0 -2.2 0 M10.9 17.6 a1.1 1.1 0 1 0 2.2 0 a1.1 1.1 0 1 0 -2.2 0 M13.6 17.6 a1.1 1.1 0 1 0 2.2 0 a1.1 1.1 0 1 0 -2.2 0',
  r: 'M5.6 18.2 H8.4 C9.8 18.2 10 13.6 12 13.6 C14 13.6 14.2 18.2 15.6 18.2 H18.4 V19 H5.6 Z',
};
const PAS_SVG = (t) => `<svg viewBox="0 0 24 24"><path d="${PAS_TRI}" fill="#fff" stroke="#D3352B" stroke-width="2.2" stroke-linejoin="round"/><path d="${PAS_DIBUIX[t]}" fill="#111"/></svg>`;
function iconaPasMapa(t) {
  const n = 64, c = document.createElement('canvas'); c.width = c.height = n;
  const x = c.getContext('2d'); x.scale(n / 24, n / 24); x.lineJoin = 'round';
  const tri = new Path2D(PAS_TRI);
  x.lineWidth = 3.4; x.strokeStyle = '#fff'; x.stroke(tri);
  x.fillStyle = '#fff'; x.fill(tri); x.lineWidth = 2.2; x.strokeStyle = '#D3352B'; x.stroke(tri);
  x.fillStyle = '#111'; x.fill(new Path2D(PAS_DIBUIX[t]));
  return x.getImageData(0, 0, n, n);
}
const filtrePassos = (t, al) => ['all', ['==', ['get', 't'], t], ['>', ['get', 'al'], al - 5]];
function pintaPassos(rt) {
  passosAl = -1;
  geoPassos = rt?.passosV?.length ? { type: 'FeatureCollection', features: rt.passosV.map(({ al, t }) => ({ type: 'Feature', properties: { al, t },
    geometry: { type: 'Point', coordinates: NAV.puntA(rt, al).pt } })) } : buit;
  map.getSource('passos')?.setData(geoPassos);
  for (const t of ['t', 'r']) if (map.getLayer('passos-' + t)) map.setFilter('passos-' + t, filtrePassos(t, -1));
}
function pintaSemafors(rt) {
  semaforsAl = -1;
  // els que ha afegit l'usuari ja surten a la seva capa (pintaMeus)
  const als = (rt?.semafors || []).filter((al) => { const q = NAV.puntA(rt, al).pt; return !SEMS.some((s) => NAV.dist(s, q) < 40); });
  geoSemafors = als.length ? { type: 'FeatureCollection', features: als.map((al) => ({ type: 'Feature', properties: { al },
    geometry: { type: 'Point', coordinates: NAV.puntA(rt, al).pt } })) } : buit;
  map.getSource('semafors')?.setData(geoSemafors);
  if (map.getLayer('semafors')) map.setFilter('semafors', null);
}
/** Punts d'interès (preferits d'aquests tipus) i semàfors propis: sempre al mapa, també sense ruta. */
function pintaMeus() {
  const pt = (c, properties) => ({ type: 'Feature', properties, geometry: { type: 'Point', coordinates: c } });
  map.getSource('meus')?.setData({ type: 'FeatureCollection', features: [...SEMS.map((s, i) => pt(s, { t: 'sem', i })),
    ...LLOCS.pref.flatMap((l, i) => (CATS_MAPA.includes(l.cat) ? [pt([l.lon, l.lat], { t: 'poi', i, ic: 'poi-' + l.cat })] : []))] });
}
function iconaPoiMapa([ic, , color]) {
  const n = 64, c = document.createElement('canvas'); c.width = c.height = n;
  const x = c.getContext('2d');
  x.beginPath(); x.arc(32, 32, 28, 0, Math.PI * 2); x.fillStyle = '#fff'; x.fill();
  x.beginPath(); x.arc(32, 32, 25, 0, Math.PI * 2); x.fillStyle = color; x.fill();
  x.font = '28px sans-serif'; x.textAlign = 'center'; x.textBaseline = 'middle'; x.fillStyle = '#fff'; x.fillText(ic, 32, 34);
  return x.getImageData(0, 0, n, n);
}
function iconaRadarMapa() {
  // dibuixada amb canvas (síncron: la capa la necessita de seguida); 56 px = 28 px en pantalla
  const n = 56, c = document.createElement('canvas'); c.width = c.height = n;
  const x = c.getContext('2d'), k = n / 24;
  x.scale(k, k);
  x.shadowColor = 'rgba(0,0,0,.3)'; x.shadowBlur = 1.2; x.shadowOffsetY = 0.4;
  x.beginPath(); x.arc(12, 12, 10.6, 0, Math.PI * 2); x.fillStyle = '#fff'; x.fill();
  x.shadowColor = 'transparent';
  x.beginPath(); x.arc(12, 12, 9.4, 0, Math.PI * 2); x.fillStyle = '#FF9500'; x.fill();
  x.fillStyle = '#fff';
  x.beginPath(); x.roundRect(4.9, 8.4, 9.6, 7.2, 1.5); x.fill();
  x.beginPath(); x.moveTo(15.1, 10.6); x.lineTo(19.1, 8.6); x.lineTo(19.1, 15.4); x.lineTo(15.1, 13.4); x.closePath(); x.fill();
  x.beginPath(); x.arc(9.7, 12, 2, 0, Math.PI * 2); x.fillStyle = '#FF9500'; x.fill();
  return x.getImageData(0, 0, n, n);
}

/* Marcadors: el cotxe (fletxa blava, com CarPlay) i la destinació. */
const elCotxe = document.createElement('div');
elCotxe.className = 'cotxe';
// Un cotxe vermell vist des de dalt (el morro cap amunt): no es confon amb el blau de la ruta
elCotxe.innerHTML = '<svg viewBox="0 0 32 52"><rect x="3" y="2" width="26" height="48" rx="9" fill="#fff"/>'
  + '<rect x="5" y="4" width="22" height="44" rx="7.5" fill="#E8262B"/>'
  + '<path d="M8 16 Q16 11.5 24 16 L22.6 21.5 Q16 19.5 9.4 21.5 Z" fill="#1C2733"/>'
  + '<rect x="9.6" y="22.5" width="12.8" height="12.5" rx="2.5" fill="#C81E22"/>'
  + '<path d="M9.6 40.5 Q16 42.5 22.4 40.5 L23.4 44 Q16 46 8.6 44 Z" fill="#1C2733"/>'
  + '<rect x="7" y="5.2" width="5" height="2.6" rx="1.2" fill="#FFF3C4"/><rect x="20" y="5.2" width="5" height="2.6" rx="1.2" fill="#FFF3C4"/></svg>';
const cotxe = new maplibregl.Marker({ element: elCotxe, rotationAlignment: 'map', pitchAlignment: 'map' });
const elBombolla = document.createElement('div'); elBombolla.className = 'bombolla';
const bombolla = new maplibregl.Marker({ element: elBombolla, anchor: 'bottom', offset: [0, -6] });
const elDesti = document.createElement('div'); elDesti.className = 'desti';
const desti = new maplibregl.Marker({ element: elDesti });
const elParada = document.createElement('div'); elParada.className = 'desti parada';
const marcaParada = new maplibregl.Marker({ element: elParada });

/* ---------------------------------------- App d'Android (Capacitor) ----------------------------------------
   Sense empaquetador: els connectors es creen amb registerPlugin. GPS: background-geolocation (amb la ruta en marxa
   fa servir un servei en primer pla i segueix amb la pantalla apagada). Veu: VeuRadar (copiat de Radars), que pot
   sortir pel Bluetooth del cotxe com una trucada; speechSynthesis no funciona al WebView d'Android. */
const Cap = window.Capacitor;
const NATIU = !!(Cap && Cap.isNativePlatform && Cap.isNativePlatform());
const NP = NATIU ? { geo: Cap.registerPlugin('BackgroundGeolocation'), awake: Cap.registerPlugin('KeepAwake'), veu: Cap.registerPlugin('VeuRadar'),
  mapes: Cap.registerPlugin('Mapes'), comparteix: Cap.registerPlugin('Comparteix'), sistema: Cap.registerPlugin('Sistema'), escolta: Cap.registerPlugin('Escolta'), rutes: Cap.registerPlugin('Rutes'),
  missatges: Cap.registerPlugin('Missatges'), nav: Cap.registerPlugin('Nav'), neural: Cap.registerPlugin('VeuNeural') } : null;
/* Android Auto: la mateixa app corre dins la pantalla del cotxe (index.html?cotxe=1, en un WebView del servei del cotxe).
   Allà no hi ha Capacitor: el pont natiu és window.XMCotxe (veu, baixades sense CORS i l'estat per a les plantilles). */
const COTXE = new URLSearchParams(location.search).has('cotxe') && !!window.XMCotxe;
if (COTXE) document.body.classList.add('aa');
/* La versió de Google Play no porta el connector d'actualitzacions: les fa Google. */
const DE_PLAY = NATIU && !Cap.isPluginAvailable('XoriguerActualitza');
if (DE_PLAY) $('#b-actualitza').hidden = true;
if (window.XActualitza && !COTXE && !DE_PLAY) window.XActualitza.inicia({ app: 'mapes', versio: VERSIO, sola: true, ocupada: () => !!nav });   // s'actualitza sola en obrir-se, mai a mitja ruta

/* ---------------------------------------- Posició ---------------------------------------- */
let jo = null;          // última posició real: { lon, lat, vel (m/s), rumb, acc, t }
let seguint = false;    // la càmera segueix el cotxe
let vigilant = null, vigilantFons = false;
/** A l'APK: GPS natiu. En segon pla (servei amb notificació) només mentre hi ha una ruta en marxa. */
let gpsCua = Promise.resolve();   // d'una en una: dues crides seguides deixaven un GPS engegat que ningú no aturava
function gpsNatiu(fons) { return (gpsCua = gpsCua.then(() => gpsNatiu1(fons)).catch(() => {})); }
async function gpsNatiu1(fons) {
  if (vigilant != null && vigilantFons === fons) return;
  const vell = vigilant; vigilant = null;
  if (vell != null) { try { await NP.geo.removeWatcher({ id: vell }); } catch {} }
  vigilantFons = fons;
  const opc = fons ? { backgroundTitle: T_('Navegant'), backgroundMessage: T_('Mapes et guia fins a la destinació.'), requestPermissions: true, stale: false, distanceFilter: 0 }
    : { requestPermissions: true, stale: false, distanceFilter: 0 };
  try {
    vigilant = await NP.geo.addWatcher(opc, (l, err) => {
      if (err) { if (err.code === 'NOT_AUTHORIZED') toast(T_('Cal el permís d\'ubicació per navegar.')); return; }
      if (l) novaPosicio({ lon: l.longitude, lat: l.latitude, acc: l.accuracy, t: l.time || Date.now(), vel: l.speed, rumb: l.bearing });
    });
  } catch (e) { console.warn('GPS:', e); }
}
function gps() {
  if (NATIU) { gpsNatiu(false); return; }
  if (!navigator.geolocation) return;
  navigator.geolocation.watchPosition((p) => {
    const c = p.coords;
    novaPosicio({ lon: c.longitude, lat: c.latitude, acc: c.accuracy, t: p.timestamp, vel: c.speed, rumb: c.heading });
  }, () => {}, { enableHighAccuracy: true, maximumAge: 1000, timeout: 20000 });
}
/** Filtre del GPS: descarta posicions velles, molt imprecises (antenes, sense cobertura) o salts impossibles. */
let bo = null;   // última posició bona
let enrere = 0, enrereT = 0;   // lectures seguides «més velles» que la bona, però que entre elles avancen
function posicioDolenta(ara) {
  if (!bo) return (ara.acc || 0) > 300;   // la primera, encara que sigui aproximada, serveix per centrar el mapa
  const dt = (ara.t - bo.t) / 1000;
  if (dt <= 0) {                                                   // repetida o fora d'ordre
    // Si passa 3 cops seguits i l'hora avança, la dolenta era la «bona» (una lectura amb l'hora del futur aturava el cotxe)
    enrere = ara.t > enrereT ? enrere + 1 : 0; enrereT = ara.t;
    if (enrere < 3) return true;
  }
  enrere = 0; enrereT = 0;
  if (dt <= 0) return (ara.acc || 0) > 60;
  if ((ara.acc || 0) > 60 && dt < 20) return true;                 // imprecisa i en tenim una de bona de fa poc
  const d = NAV.dist([bo.lon, bo.lat], [ara.lon, ara.lat]);
  if (d > 25 + (ara.acc || 0) + 70 * dt) return true;              // més de 250 km/h: salt impossible
  return false;
}
let posDesada = 0;
function novaPosicio(ara) {
  if (posicioDolenta(ara)) return;
  bo = ara;
  if (NATIU && AJ.aparca && (ara.acc || 0) < 60 && Date.now() - posDesada > 15000) {
    posDesada = Date.now();
    NP.sistema.posicio({ lat: ara.lat, lon: ara.lon, acc: ara.acc || 0, t: ara.t || Date.now() }).catch(() => {});
  }
  if (jo && (ara.vel == null || ara.rumb == null)) {
    const d = NAV.dist([jo.lon, jo.lat], [ara.lon, ara.lat]), dt = (ara.t - jo.t) / 1000;
    if (ara.vel == null && dt > 0) ara.vel = d / dt;
    if (ara.rumb == null && d > 3) ara.rumb = NAV.rumb([jo.lon, jo.lat], [ara.lon, ara.lat]);
  }
  if ((ara.rumb == null || (ara.vel != null && ara.vel < 2)) && jo) ara.rumb = jo.rumb;
  const primer = !jo;
  jo = ara;
  if (!sim) posicio(ara);
  if (primer && !nav && !prev) { map.jumpTo({ center: [ara.lon, ara.lat], zoom: 16 }); setTimeout(() => { comprovaHabitual(habitualCotxe); habitualCotxe = false; }, 2500); }
}

/* ---------------------------------------- Veu ---------------------------------------- */
let silenci = !!AJ.silenci;   // botó de l'altaveu (es recorda)
/** Idioma de la veu: el triat als Ajustos (AJ.llVeu) o, si no, el de l'app. */
const llVeu = () => (I18N.LLENGUES.includes(AJ.llVeu) ? AJ.llVeu : I18N.llengua);
/* Veu natural: cada idioma en té una de dona i una d'home. L'identificador és el de la carpeta del mòbil: les quatre primeres
   que es van fer (Ona, davefx, SIWIS, Cori) es diuen com l'idioma; les noves porten «-h» (home) o «-d» (dona). */
const VEUS_NAT = { ca: { dona: 'ca', home: 'ca-h' }, es: { home: 'es', dona: 'es-d' }, fr: { dona: 'fr', home: 'fr-h' }, en: { dona: 'en', home: 'en-h' } };
const GENERE_DEF = { ca: 'dona', es: 'home', fr: 'dona', en: 'dona' };
const genereVeu = (ll = llVeu()) => (AJ.genere || {})[ll] || GENERE_DEF[ll] || 'dona';
const idVeu = (ll = llVeu()) => VEUS_NAT[ll]?.[genereVeu(ll)] || ll;
/** Construeix una frase en l'idioma de la veu (T_ i LOC() hi queden canviats mentre dura fn). */
function enVeu(fn) {
  const app = I18N.llengua, ll = llVeu();
  if (ll === app) return fn();
  I18N.posa(ll);
  try { return fn(); } finally { I18N.posa(app); }
}
function veus() {
  const ll = llVeu();
  if (!('speechSynthesis' in window)) return [];
  return (speechSynthesis.getVoices() || []).filter((v) => v.lang && v.lang.toLowerCase().startsWith(ll));
}
/* Mentre dius l'ordre després de «Ei Xavi», l'app no parla: si no, Google sent el gir a sobre de l'ordre
   (a la prova del 16/12: «puja el volum del dia 200 metres mantén-te a la dreta…»). El gir es diu en acabar. */
let escoltantOrdre = false, girPendent = null;
/** La rodona gran del micròfon: es veu mentre Mapes t'escolta (com a molt 15 s, per si no arriba la resposta). */
let microT = 0;
function microGran(on) {
  const e = $('#micro-gran'); if (!e) return;
  clearTimeout(microT);
  if (on) { e.querySelector('.txt').textContent = T_('T\'escolto…'); microT = setTimeout(() => { e.hidden = true; }, 15000); }
  e.hidden = !on;
}
/* Fins quan dura (més o menys) la frase que es diu ara. Els avisos «info» (el temps) esperen que acabi: a la prova del 17/12/2026
   «Compte: pluja» va tallar «Ves cap al nord per…» just en sortir. Els girs, en canvi, parlen de seguida. */
let parlaFins = 0, girFins = 0;   // girFins: fins quan es diu un gir (un radar no el talla: espera, com a molt 3 s)
const veuNat = () => (NATIU || COTXE) && AJ.neural !== false && !!neuralEstat[idVeu()]?.instalada;
/** Deixa fetes les frases que es diran (per ordre), exactament amb el text que dirà diu(). */
function preparaFrases(textos) {
  if (!veuNat()) return;
  textos = [...new Set(textos.filter(Boolean).map(perDir))];
  if (COTXE) { if (textos.length) try { window.XMCotxe.prepara(idVeu(), JSON.stringify(textos), +AJ.ritme || 1); } catch {} return; }
  if (textos.length) NP.neural.precarrega({ idioma: idVeu(), textos, ritme: +AJ.ritme || 1 }).catch(() => {});
}
const perDir = (t) => String(t).replace(/\b([A-Z]{1,3})-(\d+[A-Za-z]?)\b/g, '$1 $2');
function diu(text, tipus = 'gir') {
  if (silenci || !text) return;
  if (escoltantOrdre && tipus !== 'radar') { girPendent = [text, tipus]; return; }
  if (AJ.parla === 'res' || (AJ.parla === 'radars' && tipus !== 'radar' && tipus !== 'info') || (AJ.parla === 'girs' && tipus === 'info')) return;
  if (typeof text === 'function') text = enVeu(text);
  if (!text) return;
  // Noms de carretera: «N-240», «AP-7», «C-31B» es diuen «N 240», «AP 7»… (el guionet no és un «menys»)
  text = perDir(text);
  if (tipus === 'info' && Date.now() < parlaFins) { const t = text; setTimeout(() => diu(t, 'info'), parlaFins - Date.now() + 400); return; }
  if (tipus === 'radar' && Date.now() < girFins) { const t = text; setTimeout(() => { girFins = 0; if (nav) diu(t, 'radar'); }, Math.min(3000, girFins - Date.now() + 150)); return; }
  if (nav && tipus !== 'info') apuntaDita(text);
  parlaFins = Date.now() + 1500 + text.length * 70 / (+AJ.ritme || 1);
  girFins = tipus === 'gir' ? Date.now() + 200 + text.length * 65 / (+AJ.ritme || 1) : 0;
  const VLOC = { ca: 'ca-ES', es: 'es-ES', fr: 'fr-FR', en: 'en-GB', eu: 'eu-ES', gl: 'gl-ES' }[llVeu()];
  if (COTXE) { window.XMCotxe.parla(text, +AJ.ritme || 1, VLOC, veuNat() ? idVeu() : ''); return; }
  if (NATIU) {
    NP.veu.avisa({ text, sortida: AJ.sortida || 'auto', idioma: llVeu(), veu: AJ.veuNativa || '', neural: AJ.neural !== false ? idVeu() : '', ritme: +AJ.ritme || 1, xiulets: 0, vibra: false, volumMax: true })
      .catch((e) => console.warn('Veu:', e));
    return;
  }
  if (!('speechSynthesis' in window)) return;
  const u = new SpeechSynthesisUtterance(text);
  u.lang = VLOC; u.rate = +AJ.ritme || 1; u.volume = +AJ.volum || 1;
  const v = veus().find((x) => x.name === AJ.veu) || veus().find((x) => /natural|neural|online/i.test(x.name)) || veus()[0];
  if (v) u.voice = v;
  speechSynthesis.cancel();
  speechSynthesis.speak(u);
}

/* ---------------------------------------- Cerca ---------------------------------------- */
let cercaT, cercaN = 0;
$('#cerca').addEventListener('input', () => { clearTimeout(cercaT); cercaRapida(); cercaT = setTimeout(cerca, 250); });
// Retorn/lupa: cerca i amaga el teclat (si no, al mòbil tapa els resultats)
$('#cerca').addEventListener('keydown', (e) => { if (e.key === 'Enter') { clearTimeout(cercaT); $('#cerca').blur(); cerca(true); } });
$('#cerca').addEventListener('focus', () => { if ($('#cerca').value.trim()) $('#cerca-res').hidden = false; });
/* Cerca: Photon (mentre s'escriu). Si Photon no respon (de vegades ens limita o no s'hi arriba des d'una xarxa), Nominatim,
   el cercador d'OpenStreetMap; les seves normes no permeten cercar a cada tecla, així que només en prémer la lupa/Retorn. */
let photonKo = 0;   // Date.now() de l'última fallada de Photon: 30 s sense tornar-hi
async function cercaPhoton(q, c) {
  const ll = ['fr', 'en'].includes(I18N.llengua) ? I18N.llengua : 'default';
  const j = await json(`https://photon.komoot.io/api/?q=${encodeURIComponent(q)}&limit=8&lang=${ll}&lat=${c.lat.toFixed(2)}&lon=${c.lng.toFixed(2)}`, {}, 9000);   // ~1 km: només serveix per ordenar
  return (j.features || []).map((f, ordre) => {
    const p = f.properties || {}, [lon, lat] = f.geometry.coordinates;
    const carrer = p.street ? `${p.street}${p.housenumber ? ' ' + p.housenumber : ''}` : '';
    const on = [carrer !== p.name ? carrer : '', p.city || p.town || p.village, p.county || p.state, p.country].filter(Boolean).filter((x, i, a) => a.indexOf(x) === i && x !== p.name).slice(0, 3).join(', ');
    return { lon, lat, nom: p.name || carrer || on, lloc: on, tipus: p.osm_key === 'place' ? p.osm_value : p.osm_key === 'boundary' ? 'admin' : '', ordre,
      osm: p.osm_type && p.osm_id ? { N: 'node', W: 'way', R: 'relation' }[p.osm_type] + '(' + p.osm_id + ')' : '' };
  });
}
async function cercaNominatim(q, c) {
  const vb = [c.lng - 1.5, c.lat + 1, c.lng + 1.5, c.lat - 1].map((x) => x.toFixed(3)).join(',');
  const j = await json(`https://nominatim.openstreetmap.org/search?q=${encodeURIComponent(q)}&format=jsonv2&addressdetails=1&limit=8&viewbox=${vb}&accept-language=${I18N.llengua}`, {}, 10000);
  return (j || []).map((r) => {
    const a = r.address || {}, nom = r.name || (r.display_name || '').split(',')[0];
    const carrer = a.road ? `${a.road}${a.house_number ? ' ' + a.house_number : ''}` : '';
    const on = [carrer !== nom ? carrer : '', a.city || a.town || a.village, a.county || a.state, a.country].filter(Boolean).filter((x, i, l) => l.indexOf(x) === i && x !== nom).slice(0, 3).join(', ');
    return { lon: +r.lon, lat: +r.lat, nom: nom || carrer || on, lloc: on, tipus: r.category === 'place' ? r.type : r.category === 'boundary' ? 'admin' : '' };
  });
}
/** «Carrer Major n8», «nº 8», «núm. 8» → «Carrer Major 8». */
const ABREV = [[/^(c\/|c\.|cl\.?)\s*/i, 'Carrer '], [/^(ctra\.?|crta\.?|cra\.?)\s*/i, 'Carretera '], [/^(av\.|avda\.?|avd\.?)\s*/i, 'Avinguda '],
  [/^(pl\.|pça\.?|pza\.?)\s*/i, 'Plaça '], [/^(pg\.|pº|ps\.?)\s*/i, 'Passeig '], [/^(rbla\.?)\s*/i, 'Rambla '], [/^(ptge\.?|pje\.?)\s*/i, 'Passatge ']];
/** «Ctra. del Pla, 225, 43800» → «Carretera del Pla, 225» (abreviatures i codi postal fora). */
const netejaNum = (q) => netejaNum0(ABREV.reduce((t, [re, r]) => t.replace(re, r), q.trim()).replace(/(^|[\s,])(0[1-9]|[1-4]\d|5[0-2])\d{3}(?=[\s,]|$)/g, '$1').replace(/[\s,]+$/, ''));
const netejaNum0 = (q) => q.replace(/(^|[\s,])(?:n|nº|n°|no|num|núm|numero|número|nr|nro)\.?\s*(\d+)/gi, '$1$2').replace(/\s+/g, ' ').trim();
const teNum = (q) => /(^|\D)\d{1,4}[a-z]?(\D|$)/i.test(q);
const VIA = { CALLE: ['Carrer', 'Calle', 'Rue', 'Street'], AVENIDA: ['Avinguda', 'Avenida', 'Avenue', 'Avenue'], PLAZA: ['Plaça', 'Plaza', 'Place', 'Square'],
  CAMINO: ['Camí', 'Camino', 'Chemin', 'Road'], PASEO: ['Passeig', 'Paseo', 'Promenade', 'Promenade'], CARRETERA: ['Carretera', 'Carretera', 'Route', 'Road'],
  RAMBLA: ['Rambla', 'Rambla', 'Rambla', 'Rambla'], TRAVESIA: ['Travessia', 'Travesía', 'Traverse', 'Lane'], RONDA: ['Ronda', 'Ronda', 'Ronde', 'Ring road'],
  PASAJE: ['Passatge', 'Pasaje', 'Passage', 'Passage'], URBANIZACION: ['Urbanització', 'Urbanización', 'Lotissement', 'Estate'] };
const titol = (t) => t.toLowerCase().replace(/(^|[\s'·(-])(\p{L})/gu, (m, a, b) => a + b.toUpperCase()).replace(/\b(De|Del|Dels|La|Les|El|Els|I|Y|D'|L')\b/g, (m) => m.toLowerCase());
/** CartoCiudad (IGN): els portals de tot Espanya amb el número exacte (OSM sovint només té el carrer). */
async function cercaPortals(q, c) {
  const url = `https://www.cartociudad.es/geocoder/api/geocoder/candidates?q=${encodeURIComponent(q)}&limit=10`;
  // A l'APK, pel client natiu: el WebView d'Android 12 no coneix l'arrel del certificat (HARICA 2021) i la xarxa natiu sí (network_security_config)
  const j = NATIU || COTXE ? JSON.parse(await text(url, 8000)) : await json(url, {}, 8000);
  const ill = Math.max(0, I18N.LLENGUES.indexOf(I18N.llengua)), num = (q.match(/(?:^|\D)(\d{1,4})(?:\D|$)/) || [])[1];
  return (Array.isArray(j) ? j : []).filter((r) => r.type === 'portal' && r.lat && r.lng).map((r) => {
    const [adr] = String(r.address || '').replace(/"/g, "'").split(',');
    let nom = titol(adr.trim());
    const tv = String(r.tip_via || '').toUpperCase();
    if (VIA[tv]) nom = nom.replace(new RegExp('^' + titol(tv) + '\\b'), VIA[tv][ill]);
    const lloc = [r.poblacion, r.muni !== r.poblacion ? r.muni : '', r.province].filter(Boolean).join(', ').replace(/"/g, "'");
    // el número demanat, primer (encara que el veí sigui uns metres més a prop)
    const exacte = num && String(r.portalNumber) === num ? 0 : 1;
    return { lon: r.lng, lat: r.lat, nom, lloc, d: exacte * 1e7 + NAV.dist([c.lng, c.lat], [r.lng, r.lat]) };
  }).sort((a, b) => a.d - b.d).slice(0, 5).map(({ d, ...l }) => l);
}
/** La destinació té número però el punt és al mig del carrer («Casa», 29/12/2026: «Heu arribat» sense dir el costat): als darrers
 *  3 km es busca la porta a CartoCiudad i se'n treu el costat. Només es mira quan encara no se sap; si no hi ha connexió, es reintenta. */
const PORTES = new Map();
async function costatPorta(rt, l) {
  const p = rt.passos[rt.passos.length - 1], ad = NAV.adrecaPorta(netejaNum(l?.nom || ''), netejaNum(l?.lloc || ''));
  if (p.tipus !== 'arrive' || p.mod || !ad || Date.now() < (rt.portaT || 0)) return;
  rt.portaT = Date.now() + 20000;
  const k = l.lon + ',' + l.lat;
  try {
    if (!PORTES.has(k)) PORTES.set(k, (await cercaPortals(`${ad.carrer} ${ad.num}, ${ad.poble}`, { lng: l.lon, lat: l.lat }))
      .find((x) => (x.nom.match(/(\d{1,4})$/) || [])[1] === ad.num && NAV.dist([x.lon, x.lat], [l.lon, l.lat]) < 60) || null);
    const porta = PORTES.get(k);
    if (porta && !p.mod) NAV.costatPortal(rt, porta);
    rt.portaT = Infinity;
  } catch {}
}
/** Si la cerca porta un número de portal, primer els portals de CartoCiudad i després la resta (sense repetir). */
async function ambPortals(q, c, llocs) {
  if (!teNum(q)) return llocs;
  let portals = [];
  try { portals = await cercaPortals(q, c); } catch {}
  return [...portals, ...(llocs || []).filter((l) => !portals.some((p) => NAV.dist([p.lon, p.lat], [l.lon, l.lat]) < 40))].slice(0, 8);
}
/* Comerços d'Overture Maps: molts comerços petits no són a OpenStreetMap («Comercial Verdun» de Valls). Les zones
   (eines/llocs_overture.py) les serveix el Worker; cada zona es baixa un cop i es desa al mòbil (Cache API), i després
   també es pot cercar sense connexió. */
const llocsUrl = () => API_MAPES + '/llocs/';   // API_MAPES es defineix més avall
// 0.8.30: les zones porten el telèfon i la web; les desades d'abans no, i les zones desades no es tornen a baixar mai
const CAU_LLOCS = 'xm-llocs2';
globalThis.caches?.delete('xm-llocs').catch(() => {});
let llocsIdx = null, llocsIdxP = null;
const llocsZones = new Map();
const normaCerca = (t) => String(t || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9ñç ]+/g, ' ').replace(/\s+/g, ' ').trim();
async function llocsGet(nom) {
  const url = llocsUrl() + nom;
  let cau = null;
  try { cau = await caches.open(CAU_LLOCS); const r = await cau.match(url); if (r && nom !== 'index.json') return r.text(); } catch {}
  if (Date.now() - llocsKo < 120000) { const r = cau && await cau.match(url); if (r) return r.text(); throw new Error('sense servidor'); }
  try {
    const r = await fetch(url, { signal: AbortSignal.timeout(6000) });
    if (!r.ok) throw new Error('HTTP ' + r.status);
    if (cau) cau.put(url, r.clone()).catch(() => {});
    return r.text();
  } catch (e) {
    llocsKo = Date.now();
    const r = cau && await cau.match(url);   // sense connexió: el que hi hagi desat
    if (r) return r.text();
    throw e;
  }
}
/* Si el servidor no respon (el bloqueig de LaLiga talla api.xoriguer.dev els dies de partit), cada cerca esperava 12 s els
   comerços abans de mostrar res. Ara: l'índex desat al mòbil serveix de seguida (i es renova per darrere), i si el servidor
   ha fallat, durant 2 minuts no s'hi torna a esperar. */
let llocsKo = 0;
function llocsIndex() {
  if (llocsIdx && Date.now() - llocsIdx.t < 86400000) return Promise.resolve(llocsIdx);
  const fes = (t) => (llocsIdx = { t: Date.now(), zones: new Set(JSON.parse(t).zones) });
  const xarxa = () => fetch(llocsUrl() + 'index.json', { signal: AbortSignal.timeout(4000) }).then(async (r) => {
    if (!r.ok) throw new Error('HTTP ' + r.status);
    caches.open(CAU_LLOCS).then((c) => c.put(llocsUrl() + 'index.json', r.clone())).catch(() => {});
    return fes(await r.text());
  }).catch((e) => { llocsKo = Date.now(); throw e; });
  llocsIdxP ||= (async () => {
    let desat = null;
    try { desat = await (await caches.open(CAU_LLOCS)).match(llocsUrl() + 'index.json'); } catch {}
    if (desat) { const i = fes(await desat.text()); i.t = Date.now() - 86400000 + 600000; if (Date.now() - llocsKo > 120000) xarxa().catch(() => {}); return i; }
    if (Date.now() - llocsKo < 120000) throw new Error('sense servidor');
    return xarxa();
  })().finally(() => { llocsIdxP = null; });
  return llocsIdxP;
}
async function llocsZona(clau) {
  if (llocsZones.has(clau)) return llocsZones.get(clau);
  const p = llocsGet(clau).then((t) => t.split('\n').filter(Boolean).map((l) => {
    const [nom, adr, poble, cat, lon, lat, tel, web] = l.split('\t');
    return { nom, adr, poble, cat, lon: +lon, lat: +lat, n: normaCerca(nom), tel: tel || '', web: web || '' };
  }));
  llocsZones.set(clau, p);
  p.catch(() => llocsZones.delete(clau));
  if (llocsZones.size > 12) llocsZones.delete(llocsZones.keys().next().value);
  return p;
}
async function cercaOverture(q, c) {
  const toks = normaCerca(q).split(' ').filter((t) => t.length > 1);
  if (!toks.length || toks.join('').length < 3) return [];
  const idx = await llocsIndex();
  // les zones que toquen un quadrat de ~15 km al voltant, de la més propera a la més llunyana, 6 com a molt
  // (al camp una zona fa 1°; a les ciutats, on n'hi ha molts, fins a 1/32°: allà ja n'hi ha prou amb les del costat)
  const R = 0.14, kx = Math.cos(c.lat * Math.PI / 180);
  const claus = [...idx.zones].map((k) => {
    const [z, x, y] = k.split('_').map(Number), x0 = x / z, y0 = y / z, x1 = x0 + 1 / z, y1 = y0 + 1 / z;
    if (x1 < c.lng - R / kx || x0 > c.lng + R / kx || y1 < c.lat - R || y0 > c.lat + R) return null;
    const dx = Math.max(x0 - c.lng, 0, c.lng - x1) * kx, dy = Math.max(y0 - c.lat, 0, c.lat - y1);
    return { k, d: dx * dx + dy * dy };
  }).filter(Boolean).sort((a, b) => a.d - b.d).slice(0, 6).map((x) => x.k);
  const zones = await Promise.all(claus.map((k) => llocsZona(k).catch(() => [])));
  const res = [];
  for (const z of zones) for (const l of z) {
    if (!toks.every((t) => l.n.includes(t))) continue;
    const d = NAV.dist([c.lng, c.lat], [l.lon, l.lat]);
    if (d > 40000) continue;
    res.push({ l, d, pes: (l.n.startsWith(toks[0]) ? 2 : 0) + (l.n === toks.join(' ') ? 2 : 0) });
  }
  res.sort((a, b) => b.pes - a.pes || a.d - b.d);
  return res.slice(0, 5).map(({ l }) => ({ nom: l.nom, lloc: [l.adr, l.poble].filter(Boolean).join(', '), lon: l.lon, lat: l.lat, overture: true, tel: l.tel, web: l.web }));
}
/** El mateix lloc a Overture (telèfon i web de molts hotels, farmàcies, cinemes, restaurants... que OpenStreetMap no té):
 *  el que es diu igual o gairebé a menys de 150 m. */
async function overtureLloc(l) {
  if (l.overture) return l;
  const idx = await llocsIndex();
  const claus = [...idx.zones].filter((k) => { const [z, x, y] = k.split('_').map(Number); return l.lon >= x / z && l.lon < (x + 1) / z && l.lat >= y / z && l.lat < (y + 1) / z; });
  const nq = normaCerca(l.nom), toks = nq.split(' ').filter((t) => t.length > 2 && !['hotel', 'hostal', 'restaurant', 'farmacia', 'cinema', 'cines', 'bar'].includes(t));
  let millor = null, dm = 150;
  for (const k of claus) for (const o of await llocsZona(k).catch(() => [])) {
    if (!o.tel && !o.web) continue;
    const d = NAV.dist([l.lon, l.lat], [o.lon, o.lat]);
    if (d >= dm) continue;
    if (o.n === nq || (toks.length && toks.every((t) => o.n.includes(t))) || semblant(o.n, nq)) { millor = o; dm = d; }
  }
  return millor;
}
/* Ciutats i pobles primer: si busques «Lleida» o «Zaragoza», la ciutat va davant dels carrers, botigues i bars que es diuen
   igual i són a prop (abans s'ordenava tot per distància i la ciutat quedava l'última o fora de la llista). */
const PES_POBLE = { city: 0, town: 1, village: 2, municipality: 2, suburb: 3, hamlet: 3, borough: 3, quarter: 4, neighbourhood: 4, locality: 4,
  island: 4, province: 5, county: 5, state: 6, region: 6, country: 7 };
function poblesPrimer(q, c, llocs) {
  if (!llocs?.length || teNum(q)) return llocs || [];
  const nq = normaCerca(q);
  const dist = (l) => NAV.dist([c.lng, c.lat], [l.lon, l.lat]);
  const esPoble = (l) => l.tipus in PES_POBLE;
  // el límit administratiu repeteix el lloc (Zaragoza «city» i «boundary»): fora si ja hi ha el poble a menys de 30 km
  llocs = llocs.filter((l) => l.tipus !== 'admin' || !llocs.some((x) => esPoble(x) && normaCerca(x.nom) === normaCerca(l.nom) && NAV.dist([x.lon, x.lat], [l.lon, l.lat]) < 30000));
  // el nom exacte abans que el que només comença igual (mentre s'escriu «Zarag»); els d'altres països (a més de 1.500 km) no passen davant
  const pes = (l) => PES_POBLE[l.tipus] + (normaCerca(l.nom) === nq ? 0 : 2);
  // També els que s'hi assemblen (errors d'escriptura: «Taragona», «Torredembara», «Lerida»): el cercador ja troba el poble
  // bo, però el posava darrere d'un carrer d'Amèrica que es diu igual. Entre tots, guanya el més gran (Tarragona, ciutat,
  // davant de Taragoña, un llogaret de Galícia que sense l'accent es diu igual que el que s'ha escrit).
  let pobles = llocs.filter((l) => esPoble(l) && dist(l) < 1500000 && (normaCerca(l.nom).startsWith(nq) || (nq.length >= 4 && semblant(normaCerca(l.nom), nq))
    // el nom en un altre idioma («Saragossa» → Zaragoza, «Londres» → London): el cercador la treu entre les 3 primeres
    || (nq.length >= 5 && l.ordre < 3 && ['city', 'town'].includes(l.tipus))));
  pobles = pobles.sort((a, b) => pes(a) - pes(b) || dist(a) - dist(b))
    .filter((l, i, v) => v.findIndex((x) => normaCerca(x.nom) === normaCerca(l.nom) && NAV.dist([x.lon, x.lat], [l.lon, l.lat]) < 5000) === i).slice(0, 3);
  // Els llocs d'un altre continent, al final (si n'hi ha de més a prop)
  const resta = llocs.filter((l) => !pobles.includes(l)), aprop = resta.filter((l) => dist(l) < 1500000);
  return [...pobles, ...aprop, ...resta.filter((l) => !aprop.includes(l))];
}
/** Dues paraules s'assemblen: com a molt 1 lletra canviada, de més o de menys (2 si són llargues). Es compara també només
 *  el principi, perquè «Sant Cugat del Valles» trobi «Sant Cugat del Vallès». */
function semblant(a, b) {
  const max = b.length >= 7 ? 2 : 1;
  return lev(a, b) <= max || (a.length > b.length && lev(a.slice(0, b.length), b) <= max);
}
function lev(a, b) {
  if (Math.abs(a.length - b.length) > 3) return 9;
  let ant = Array.from({ length: b.length + 1 }, (_, j) => j);
  for (let i = 1; i <= a.length; i++) {
    const ara = [i];
    for (let j = 1; j <= b.length; j++) ara[j] = Math.min(ant[j] + 1, ara[j - 1] + 1, ant[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
    ant = ara;
  }
  return ant[b.length];
}
/* Les paraules buides («la», «de», «el»...) no compten: «la alhambra de granada» no ha de demanar que el nom porti «la» i «de». */
const BUIDES = new Set(['la', 'el', 'els', 'les', 'los', 'las', 'lo', 'de', 'del', 'dels', 'i', 'y', 'a', 'al', 'en', 'the', 'of', 'le', 'du', 'des', 'et']);
function toksCerca(q) {
  const t = normaCerca(q).split(' ').filter((x) => x.length > 1 || /\d/.test(x)), s = t.filter((x) => !BUIDES.has(x));
  return s.length ? s : t;
}
/** Com s'assembla un resultat al que s'ha escrit: 3 si totes les paraules són al nom o al lloc (amb alguna al nom),
 *  2 igual però amb alguna paraula només semblant (errors d'escriptura: «comercial» i «commercial»), 1 si només n'hi ha
 *  alguna al nom, 0 si cap. */
function encert(l, toks) {
  const n = normaCerca(l.nom), nj = n.replace(/ /g, ''), mots = n.split(' '), tot = n + ' ' + normaCerca(l.lloc), totMots = tot.split(' ');
  const exacte = (t, txt) => txt.includes(t) || nj.includes(t);
  const sembla = (t, ws) => t.length >= 5 && ws.some((w) => semblant(w, t));
  if (!toks.some((t) => exacte(t, n) || sembla(t, mots))) return 0;
  if (toks.every((t) => exacte(t, tot))) return 3;
  return toks.every((t) => exacte(t, tot) || sembla(t, totMots)) ? 2 : 1;
}
/* Llocs coneguts (l'Alhambra, la Torre Eiffel, el Camp Nou...): el cercador dona tant de pes a la proximitat que, des de
   Valls, «la alhambra» només treia botigues de Barcelona que es diuen així, i la de Granada no sortia. La Viquipèdia sap
   quins són els famosos i on són; només es fan servir els articles de llocs (monuments, estacions, muntanyes...). */
const WIKI_TIPUS = new Set(['landmark', 'railwaystation', 'airport', 'mountain', 'waterbody', 'isle', 'glacier', 'forest', 'river', 'edu', 'pass']);
const cauWiki = new Map();
async function cercaWiki(q, complet = false) {
  const nq = normaCerca(q);
  if (toksCerca(q).join('').length < 4 || teNum(q)) return null;
  if (cauWiki.has(nq) && (cauWiki.get(nq) || !complet || cauWiki.get(nq + '|c') !== undefined)) return cauWiki.get(nq);
  const ll = I18N.llengua || 'ca';
  const api = `https://${ll}.wikipedia.org/w/api.php?format=json&formatversion=2&origin=*&action=query`;
  const prova = async (qq) => {
    const j = await json(`${api}&generator=search&gsrsearch=${encodeURIComponent(qq)}&gsrlimit=3&prop=coordinates|description&coprop=type`, {}, 5000);
    const toks = toksCerca(qq.replace(/~/g, ''));
    for (const p of (j.query?.pages || []).sort((a, b) => a.index - b.index).slice(0, 2)) {
      const c = p.coordinates?.[0];
      if (!c || (c.type && !WIKI_TIPUS.has(c.type))) continue;
      const l = { lon: +c.lon, lat: +c.lat, nom: p.title.replace(/\s*\([^)]*\)$/, ''), lloc: p.description || '', wiki: true };
      // amb faltes, el títol s'assembla al que s'ha escrit però no és igual: n'hi ha prou que s'hi assembli
      if (qq === q && encert(l, toks) === 3) return l;
      // amb faltes: cada paraula escrita ha de ser al títol amb 1 lletra de diferència com a molt («alambra» → Alhambra;
      // «Alameda», amb 2, no)
      const mots = normaCerca(l.nom).split(' ');
      const girades = (a, b) => a.length === b.length && [...a].sort().join('') === [...b].sort().join('');   // «familai»
      if (qq !== q && toksCerca(q).every((t) => mots.some((w) => w.includes(t) || lev(w, t) <= 1 || (t.length >= 5 && girades(w, t) && lev(w, t) <= 2)))) return l;
    }
    return null;
  };
  let r = cauWiki.has(nq) ? null : await prova(q);
  // Amb faltes («sagrada familai», «torre eifel»), només en prémer la lupa o per veu (mentre s'escriu serien massa
  // peticions): la correcció que proposa la Viquipèdia i, si no en proposa cap, la cerca aproximada.
  if (!r && complet) {
    try {
      const j = await json(`${api}&list=search&srsearch=${encodeURIComponent(q)}&srlimit=1&srinfo=suggestion&srprop=`, {}, 5000);
      const sug = j.query?.searchinfo?.suggestion;
      r = await prova(sug && normaCerca(sug) !== nq ? sug : q.split(/\s+/).map((w) => (w.length > 3 ? w + '~' : w)).join(' '));
    } catch {}
    cauWiki.set(nq + '|c', r);
  }
  cauWiki.set(nq, r);
  if (cauWiki.size > 60) cauWiki.delete(cauWiki.keys().next().value);
  return r;
}
async function ambOverture(q, c, llocs, complet = true) {
  const [ov, wiki] = await Promise.all([cercaOverture(q, c).catch(() => []), navigator.onLine ? cercaWiki(q, complet).catch(() => null) : null]);
  llocs = llocs || [];
  // Mentre s'escriu, amb poques lletres («la alh»): res de l'altra punta del món (sortien carrers de Nigèria), i si n'hi ha
  // de prop, res de més enllà de 300 km
  if (toksCerca(q).join('').length <= 4) {
    const d = (l) => NAV.dist([c.lng, c.lat], [l.lon, l.lat]);
    llocs = llocs.filter((l) => d(l) < 1500000);
    if (llocs.some((l) => d(l) < 300000)) llocs = llocs.filter((l) => d(l) < 300000);
  }
  const toks = toksCerca(q);
  // els comerços d'Overture que ja surten (el mateix nom a menys de 80 m), fora
  const ovNous = ov.filter((o) => !llocs.some((l) => NAV.dist([o.lon, o.lat], [l.lon, l.lat]) < 80 && encert(l, toks) >= 2));
  // Ordre: primer els que diuen tot el que has escrit (al nom o al poble: «alhambra granada» → l'Alhambra, que és a Granada),
  // després els que només s'hi assemblen. Dins de cada grup, l'ordre del cercador (que ja té en compte on ets) i els
  // comerços d'Overture intercalats. Abans es llençaven els resultats llunyans que no portaven totes les paraules al nom,
  // i per això la de Granada desapareixia.
  const tots = [...llocs.map((l, i) => ({ l, r: i })), ...ovNous.map((l, i) => ({ l, r: i + 0.5 }))]
    .map((x) => ({ ...x, m: encert(x.l, toks) })).sort((a, b) => b.m - a.m || a.r - b.r).map((x) => x.l);
  let res = poblesPrimer(q, c, tots);
  if (wiki) {
    // el lloc conegut, al davant (darrere de la ciutat, si s'ha escrit el nom d'una ciutat); si ja hi era, s'hi porta aquell
    const ja = res.find((l) => NAV.dist([l.lon, l.lat], [wiki.lon, wiki.lat]) < 1500 && encert(l, toks) >= 2);
    const w = ja ? { ...ja, lloc: ja.lloc || wiki.lloc } : wiki;
    res = res.filter((l) => l !== ja);
    // davant dels pobles petits que es diuen igual (el monestir de Montserrat), però no de les ciutats (Lleida, no l'estadi)
    const nq = normaCerca(q), k = res.findIndex((l) => !(PES_POBLE[l.tipus] <= 1 && normaCerca(l.nom) === nq));
    res.splice(k < 0 ? res.length : k, 0, w);
  }
  return res.slice(0, 8);
}
/* Resultats a l'instant: mentre s'escriu, abans que respongui internet, surten els llocs desats (Casa, Feina, preferits i
   recents) que coincideixen i, si ja s'havia fet la mateixa cerca, els resultats d'aquell cop. Després arriben els d'internet. */
const cauCerca = new Map();
const clauCerca = (q, c) => normaCerca(q) + '|' + c.lat.toFixed(1) + ',' + c.lng.toFixed(1);
function propisCerca(q) {
  const toks = normaCerca(q).split(' ').filter(Boolean);
  if (!toks.length) return [];
  const llista = [...(LLOCS.casa ? [{ ...LLOCS.casa, ic: '🏠', clau: T_('Casa') }] : []), ...(LLOCS.feina ? [{ ...LLOCS.feina, ic: '💼', clau: T_('Feina') }] : []),
    ...LLOCS.pref.map((l) => ({ ...l, ic: (CATS_DESA[l.cat] || CATS_DESA.lloc)[0] })), ...LLOCS.rec.map((l) => ({ ...l, ic: '🕘' }))];
  return llista.filter((l) => { const t = normaCerca([l.clau, l.nom, l.lloc].filter(Boolean).join(' ')); return toks.every((k) => t.includes(k)); })
    .filter((l, i, v) => v.findIndex((x) => igual(x, l)) === i).slice(0, 3).map((l) => ({ ...l, propi: true }));
}
function pintaCerca(llocs) {
  const res = $('#cerca-res');
  // El mateix lloc de dues fonts (OpenStreetMap i Overture) només un cop
  llocs = llocs.filter((l, i) => !llocs.slice(0, i).some((x) => (x.nom || '').toLowerCase() === (l.nom || '').toLowerCase() && x.lat != null && l.lat != null && NAV.dist([x.lon, x.lat], [l.lon, l.lat]) < 150));
  const on = (l) => [l.lloc, jo && l.lat != null ? NAV.distText(NAV.dist([jo.lon, jo.lat], [l.lon, l.lat]), LOC()) : ''].filter(Boolean).join(' · ');
  res.innerHTML = llocs.length ? llocs.map((l, i) => `<button data-i="${i}"${l.propi ? ' class="propi"' : ''}>${l.propi ? `<span class="r-ic">${l.ic}</span>` : ''}<span class="r-t"><b>${esc(l.nom)}</b><small>${esc(on(l))}</small></span></button>`).join('')
    : `<div class="buit">${esc(T_('No he trobat res.'))}</div>`;
  res.hidden = false;
  res.querySelectorAll('button').forEach((b) => b.addEventListener('click', () => { res.hidden = true; $('#cerca').blur(); previsio(llocs[+b.dataset.i]); }));
}
const ambPropis = (q, llocs) => { const p = propisCerca(q); return [...p, ...llocs.filter((l) => !p.some((x) => igual(x, l)))].slice(0, 9); };
function cercaRapida() {
  const q = netejaNum($('#cerca').value.trim());
  if (q.length < 2) return;
  const c = jo ? { lat: jo.lat, lng: jo.lon } : map.getCenter();
  const cau = cauCerca.get(clauCerca(q, c)), p = propisCerca(q);
  if (cau) pintaCerca(ambPropis(q, cau)); else if (p.length) pintaCerca(p);
}
async function cerca(enter = false) {
  const q = netejaNum($('#cerca').value.trim()), n = ++cercaN, res = $('#cerca-res');
  if (q.length < 2) { res.hidden = true; return; }
  const c = jo ? { lat: jo.lat, lng: jo.lon } : map.getCenter();
  const missatge = (t) => { if (n !== cercaN) return; const p = propisCerca(q); if (p.length) { pintaCerca(p); res.insertAdjacentHTML('beforeend', `<div class="buit">${esc(t)}</div>`); return; } res.innerHTML = `<div class="buit">${esc(t)}</div>`; res.hidden = false; };
  let llocs = null;
  if (!navigator.onLine && teCercaLocal()) { try { llocs = await cercaLocal(q, c); } catch { llocs = []; } }
  if (!llocs && Date.now() - photonKo > 30000) {
    try { llocs = await cercaPhoton(q, c); } catch { photonKo = Date.now(); }
  }
  // Photon no respon: amb número, els portals de CartoCiudad ja es poden buscar mentre s'escriu
  if (!llocs && !enter && navigator.onLine && teNum(q)) { try { const pt = await cercaPortals(q, c); if (pt.length) llocs = pt; } catch {} }
  if (!llocs) {
    if (!enter) { missatge(T_('Prem la lupa del teclat per cercar.')); return; }
    try { llocs = await cercaNominatim(q, c); } catch { try { llocs = await cercaLocal(q, c); } catch { llocs = teNum(q) ? [] : null; } if (!llocs) { missatge(T_('No es pot cercar ara (sense connexió?).')); return; } }
  }
  if (n !== cercaN) return;
  if (navigator.onLine) llocs = await ambPortals(q, c, llocs);
  llocs = await ambOverture(q, c, llocs, enter);
  if (n !== cercaN) return;
  if (llocs.length) { cauCerca.set(clauCerca(q, c), llocs); if (cauCerca.size > 40) cauCerca.delete(cauCerca.keys().next().value); }
  pintaCerca(ambPropis(q, llocs));
}
map.on('click', () => { $('#cerca-res').hidden = true; $('#cerca').blur(); });

/* Mantenir premut (o clic dret) al mapa: anar-hi. */
async function nomLloc(lon, lat) {
  try {
    const j = await json(`https://photon.komoot.io/reverse?lat=${lat}&lon=${lon}&limit=1`, {}, 8000);
    const p = (j.features && j.features[0] && j.features[0].properties) || {};
    const carrer = p.street ? `${p.street}${p.housenumber ? ' ' + p.housenumber : ''}` : '';
    return { nom: p.name || carrer || p.city || p.town || p.village || T_('Punt del mapa'), lloc: [p.city || p.town || p.village, p.county].filter(Boolean).join(', ') };
  } catch {
    try {
      const r = await json(`https://nominatim.openstreetmap.org/reverse?lat=${lat}&lon=${lon}&format=jsonv2&zoom=18&accept-language=${I18N.llengua}`, {}, 8000);
      const a = r.address || {};
      return { nom: r.name || (a.road ? `${a.road}${a.house_number ? ' ' + a.house_number : ''}` : '') || a.city || a.town || a.village || T_('Punt del mapa'), lloc: [a.city || a.town || a.village, a.county].filter(Boolean).join(', ') };
    } catch { return { nom: T_('Punt del mapa'), lloc: '' }; }
  }
}
map.on('contextmenu', async (e) => { if (nav || (prev && tocaRuta(e.point))) return; const { lng, lat } = e.lngLat; previsio({ lon: lng, lat, ...(await nomLloc(lng, lat)) }); });
let premT;
map.on('touchstart', (e) => { if (nav || e.originalEvent.touches.length > 1) return; const ll = e.lngLat, pt = e.point; clearTimeout(premT); premT = setTimeout(async () => (prev && tocaRuta(pt)) || previsio({ lon: ll.lng, lat: ll.lat, ...(await nomLloc(ll.lng, ll.lat)) }), 650); });
for (const ev of ['touchend', 'touchmove', 'dragstart', 'zoomstart']) map.on(ev, () => clearTimeout(premT));

/* ---------------------------------------- Ruta ---------------------------------------- */
let prev = null;   // { lloc, origen, rt }
let opc = { peatges: AJ.peatges, autopistes: false, panorama: false };

/** Ruta (i, si alternatives, fins a 2 més) de Valhalla. Torna una llista de rutes ordenades de més ràpida a més lenta.
 *  ex: { parada:{lon,lat}, llocs:[{lat,lon}] (talls que s'han d'evitar), poligons:[[[lon,lat]...]] (zones de baixes emissions) }.
 *  Si no hi ha cap camí que ho eviti tot, es torna la ruta sense evitar-ho (rt.senseEvitar). */
/** Furgoneta o camió: alçada (m), pes (t) i llargada (m), amb valors normals si no s'han posat. Furgoneta de més de 3,5 t: com un camió. */
function midesVehicle() {
  if (AJ.vehicle !== 'furgoneta' && AJ.vehicle !== 'camio') return null;
  const c = AJ.vehicle === 'camio';
  const pes = +AJ.pes || (c ? 18 : 3.5);
  return { alcada: +AJ.alcada || (c ? 4 : 2.6), pes, llarg: +AJ.llarg || (c ? 12 : 6), camio: c || pes > 3.5 };
}
async function calcula(origen, desti, o, rumbIni, alternatives = 0, ex = {}) {
  const loc0 = { lat: origen[1], lon: origen[0] };
  if (rumbIni != null) Object.assign(loc0, { heading: Math.round(rumbIni), heading_tolerance: 60 });
  const parades = ex.parada ? [ex.parada, ...(ex.mes || [])] : [];
  const locs = [loc0, ...parades.map((x) => ({ lat: x.lat, lon: x.lon, type: 'break' })), { lat: desti[1], lon: desti[0] }];
  const m = midesVehicle();
  const costing = AJ.vehicle === 'moto' ? 'motorcycle' : m?.camio ? 'truck' : 'auto';
  // Furgoneta i camió: Valhalla evita els ponts baixos, els carrers estrets i les vies amb límit de pes o de llargada
  const mides = !m ? {} : m.camio ? { height: m.alcada, weight: m.pes, length: m.llarg, width: 2.55 } : { height: m.alcada, width: 2.1 };
  const base = { use_tolls: o.peatges ? 0 : 0.5, use_highways: o.autopistes ? 0 : 1, ...(AJ.ferris ? { use_ferry: 0 } : {}),
    ...(AJ.vehicle === 'remolc' || AJ.vehicle === 'camio' ? { top_speed: 90 } : {}), ...mides,
    // Carreteres principals: sense dreceres per carrers de zona residencial, vials de servei ni camins
    ...(AJ.principals ? { use_living_streets: 0, service_penalty: 60, service_factor: 3, use_tracks: 0 } : {}) };
  // Panoràmica: per carreteres secundàries i pels pobles (sense autopistes ni autovies ni peatges, i com si s'anés a 80 km/h:
  // així Valhalla no busca les vies ràpides i passa per les comarcals, que són les que tenen paisatge)
  if (o.panorama) Object.assign(base, { use_highways: 0, use_tolls: 0, top_speed: 80 });
  const hiHaEx = !!(AJ.asfalt || ex.llocs?.length || ex.poligons?.length);
  const cos = (senseP, amb) => ({
    locations: locs, costing, costing_options: { [costing]: { ...base, ...(senseP ? { exclude_tolls: true } : {}), ...(amb && AJ.asfalt ? { exclude_unpaved: true } : {}) } },
    ...(amb && ex.llocs?.length ? { exclude_locations: ex.llocs } : {}), ...(amb && ex.poligons?.length ? { exclude_polygons: ex.poligons } : {}),
    units: 'kilometers', language: ['eu', 'gl'].includes(I18N.llengua) ? 'es-ES' : LOC(), format: 'osrm', banner_instructions: true, ...(alternatives && !ex.parada ? { alternates: alternatives } : {}),
  });
  const post = (c) => valhalla('route', c, locs.map((l) => [l.lon, l.lat]));
  let r = null, err = null;
  for (const [senseP, amb] of [[o.peatges, true], ...(hiHaEx ? [[o.peatges, false]] : []), ...(o.peatges ? [[false, true], [false, false]] : [])]) {
    try { r = await post(cos(senseP, amb)); r.ambPeatge = o.peatges && !senseP; r.senseEvitar = hiHaEx && !amb && !!(ex.llocs?.length || ex.poligons?.length); break; }
    catch (e) { err = e; if (!e.cos) break; }   // sense resposta del servidor: no cal provar-ho de més maneres
  }
  if (!r) throw err;
  const rts = r.routes.map((x) => {
    const rt = NAV.costatArribada(NAV.model({ routes: [x] }, []), locs.slice(1));
    rt.ambPeatge = !!r.ambPeatge; rt.senseEvitar = !!r.senseEvitar; rt.panorama = !!o.panorama; rt.geometria = x.geometry; rt.resum = (x.legs[0] && x.legs[0].summary) || '';
    return rt;
  }).sort((a, b) => a.s - b.s);
  return alternatives ? rts : rts[0];
}
/** Semàfors d'Espanya i Andorra (www/semafors.json, eines/semafors.py): es carreguen amb la primera ruta. */
let semOSM = null;
const semaforsOSM = () => (semOSM ||= fetch('semafors.json').then((r) => r.json()).then((j) => NAV.indexSemafors(j.d)).catch(() => { semOSM = null; return null; }));
/** Passos a nivell i ressalts (www/passos.json, eines/passos.py): també amb la primera ruta. */
let pasOSM = null;
const passosOSM = () => (pasOSM ||= fetch('passos.json').then((r) => r.json()).then((j) => ({ t: NAV.indexSemafors(j.t), r: NAV.indexSemafors(j.r) })).catch(() => { pasOSM = null; return null; }));
async function posaPassos(rt) {
  rt.passosV = AJ.passos ? NAV.passosRuta(rt, await passosOSM()) : [];
  if (rutaPintada === rt) pintaPassos(rt);
}
/** Semàfors de la ruta: els d'OpenStreetMap, els de Valhalla (mes; es recorden a rt.semMes) i els que ha afegit l'usuari. */
async function posaSemafors(rt, mes) {
  if (mes) rt.semMes = mes;
  const g = await semaforsOSM(), meus = SEMS.length ? NAV.semaforsRuta(rt, NAV.indexPunts(SEMS)) : [];
  rt.semafors = NAV.semaforsRuta(rt, g, [...(rt.semMes || []), ...meus]);
  NAV.marcaSemafors(rt);
  if (rutaPintada === rt) pintaSemafors(rt);
  if (nav && nav.rt === rt) nav.idx = -1;   // torna a pintar la maniobra (pot tenir semàfor)
}
/** Límits de velocitat i peatges de la ruta (segona petició; la navegació no l'espera). */
async function limits(rt) {
  posaPassos(rt).catch(() => {});
  await posaSemafors(rt, rt.semafors);   // els de l'app, de seguida (i encara que el servidor no respongui)
  try {
    const j = await valhalla('trace_attributes', ({
      encoded_polyline: rt.geometria, shape_match: 'edge_walk', costing: 'auto',
      filters: { attributes: ['edge.speed_limit', 'edge.begin_shape_index', 'edge.end_shape_index', 'edge.toll', 'edge.tunnel', 'edge.traffic_signal', 'node.traffic_signal',
        // les sortides que es passen de llarg (per avisar «no és aquesta, és la següent»)
        'edge.road_class', 'edge.use', 'edge.end_heading', 'edge.roundabout', 'node.intersecting_edge.road_class', 'node.intersecting_edge.use', 'node.intersecting_edge.driveability',
        'node.intersecting_edge.begin_heading'], action: 'include' } }), [rt.pts[0], rt.pts[rt.pts.length - 1]]);
    const m = NAV.model({ routes: [{ geometry: rt.geometria, legs: [], duration: rt.s }] }, j.edges || []);
    rt.limits = m.limits; rt.peatge = m.peatge; rt.sortides = m.sortides;
    rt.tunels = tunelsRuta(j.edges || [], m.acum);
    const abans = rt.passos;
    if (NAV.rotondesAmagades(rt, j.edges) && nav && nav.rt === rt) {   // els avisos ja dits van per número de pas: es passen al número nou
      nav.dits = new Set([...nav.dits].map((k) => { const [i, q] = k.split(':'); if (!/^\d+$/.test(i)) return k; const n = rt.passos.indexOf(abans[+i]); return n < 0 ? null : n + ':' + q; }).filter(Boolean));
      nav.prepGir = -1; nav.idx = -1;
    }
    NAV.marcaSortides(rt);
    await posaSemafors(rt, m.semafors);
  } catch {}
  return rt;
}
/** Trams de túnel de la ruta ([inici, fi] en metres), els de més de 150 m (els passos inferiors curts no compten). */
function tunelsRuta(edges, acum) {
  const out = [];
  for (const e of edges) {
    if (!e.tunnel) continue;
    const a = acum[Math.min(e.begin_shape_index, acum.length - 1)], b = acum[Math.min(e.end_shape_index, acum.length - 1)];
    const ult = out[out.length - 1];
    if (ult && a - ult[1] < 30) ult[1] = b; else out.push([a, b]);
  }
  return out.filter(([a, b]) => b - a > 150);
}
/* Als túnels, de dia, el mapa s'enfosqueix (com Apple Maps i Google Maps): no enlluerna en entrar a la foscor. */
function modeTunel(si) {
  si = !!si && modeMapa === 'dia';
  if (document.body.classList.contains('tunel') !== si) document.body.classList.toggle('tunel', si);
}
function pintaRuta(rt) {
  retallAl = -1; tallAl = -1; transitAl = -1;
  rutaPintada = rt; pintaSemafors(rt); pintaPassos(rt);
  geoRuta = rt ? { type: 'Feature', geometry: { type: 'LineString', coordinates: rt.pts } } : buit;
  map.getSource('ruta')?.setData(geoRuta);
  geoCap = buit; map.getSource('ruta-cap')?.setData(buit);
  pintaTransit(rt);
}
/** En navegar: el tros ja fet deixa de pintar-se (només queda en blau el que falta), com Apple Maps.
 *  La ruta es divideix en dues fonts: la llarga (des de 2 km davant del cotxe fins al final), que només es torna a enviar
 *  cada 2 km, i el tros curt entre el cotxe i aquest punt, que es retalla sovint i costa poc (abans s'enviava tota la ruta
 *  cada pocs metres i el mapa feia estrebades). */
let retallAl = -1, tallAl = -1, transitAl = -1;
function retallaRuta(rt, al, pas = 0) {
  if (!rt) return;
  if (tallAl < 0 || al >= tallAl - 150 || al < tallAl - 2600) {
    tallAl = Math.min(rt.m, al + 2000);
    const pts = [NAV.puntA(rt, tallAl).pt];
    for (let i = 0; i < rt.pts.length; i++) if (rt.acum[i] > tallAl) pts.push(rt.pts[i]);
    geoRuta = pts.length >= 2 ? { type: 'Feature', geometry: { type: 'LineString', coordinates: pts } } : buit;
    map.getSource('ruta')?.setData(geoRuta);
  }
  if (Math.abs(al - retallAl) >= Math.max(1.5, pas)) {   // de pressa el mapa és més lluny: no cal tan sovint
    retallAl = al;
    const cap = [NAV.puntA(rt, al).pt];
    for (let i = 0; i < rt.pts.length; i++) { if (rt.acum[i] >= tallAl) break; if (rt.acum[i] > al) cap.push(rt.pts[i]); }
    cap.push(NAV.puntA(rt, tallAl).pt);
    geoCap = { type: 'Feature', geometry: { type: 'LineString', coordinates: cap } };
    map.getSource('ruta-cap')?.setData(geoCap);
  }
  if (geoSemafors.features?.length && Math.abs(al - semaforsAl) >= 10 && map.getLayer('semafors')) {
    semaforsAl = al;
    map.setFilter('semafors', ['>', ['get', 'al'], al - 5]);
  }
  if (geoPassos.features?.length && Math.abs(al - passosAl) >= 10) {
    passosAl = al;
    for (const t of ['t', 'r']) if (map.getLayer('passos-' + t)) map.setFilter('passos-' + t, filtrePassos(t, al));
  }
  if (rt.transit?.length && Math.abs(al - transitAl) >= 40) {
    transitAl = al;
    const t = rt.transit.filter((x) => x.fi > al);
    geoTransit = { type: 'FeatureCollection', features: t.map((x) => ({ type: 'Feature', properties: { nivell: x.nivell }, geometry: { type: 'LineString', coordinates: trosRuta(rt, Math.max(x.al, al), x.fi) } })) };
    map.getSource('transit')?.setData(geoTransit);
  }
}
/** Tros de la ruta entre dues distàncies (m des de l'inici). */
function trosRuta(rt, a, b) {
  const out = [NAV.puntA(rt, a).pt];
  for (let i = 0; i < rt.pts.length; i++) if (rt.acum[i] > a && rt.acum[i] < b) out.push(rt.pts[i]);
  out.push(NAV.puntA(rt, b).pt);
  return out;
}
function pintaTransit(rt) {
  const t = rt?.transit || [];
  geoTransit = { type: 'FeatureCollection', features: t.map((x) => ({ type: 'Feature', properties: { nivell: x.nivell }, geometry: { type: 'LineString', coordinates: trosRuta(rt, x.al, x.fi) } })) };
  map.getSource('transit')?.setData(geoTransit);
}
/** Temps de la ruta comptant-hi les retencions. */
const tempsRuta = (rt) => rt.s + NAV.retardDes(rt, 0);
function encaixa(rts) {
  const b = new maplibregl.LngLatBounds();
  for (const rt of [].concat(rts)) for (const p of rt.pts) b.extend(p);
  map.setPadding({ top: 0, bottom: 0, left: 0, right: 0 });
  map.fitBounds(b, { padding: paddingPanell(), duration: 600, bearing: 0, pitch: 0 });
}

async function previsio(lloc) {
  prev = { lloc, rts: [], sel: 0, exclou: [] }; $('#informa').hidden = true;
  afegeixRecent(lloc); pintaDesa();
  document.body.classList.add('previsio-on');
  $('#previsio').hidden = false; $('#previsio .pan-cos').scrollTop = 0;
  $('#prev-nom').textContent = lloc.nom; $('#prev-lloc').textContent = lloc.lloc || '';
  $('#x-peatges').setAttribute('aria-pressed', String(opc.peatges));
  $('#x-autopistes').setAttribute('aria-pressed', String(opc.autopistes));
  $('#x-panorama').setAttribute('aria-pressed', String(opc.panorama));
  tancaProposta(); apagaXip();
  desti.setLngLat([lloc.lon, lloc.lat]).addTo(map);
  pintaFitxa(lloc);
  treuLlocs(); document.querySelectorAll('.pestanya').forEach((b) => b.setAttribute('aria-selected', 'false'));
  if (veuNat()) NP.neural.prepara({ idioma: idVeu() }).catch(() => {});   // el model triga 2 s a carregar-se: que ja hi sigui
  await recalculaPrev();
  const rt = prev?.lloc === lloc && prev.rts[prev.sel];
  if (rt && !nav) preparaFrases([enVeu(() => NAV.inici(rt, T_))]);
}
/* -------------------- Fitxa del lloc (com la de Google Maps, amb dades obertes) --------------------
   D'OpenStreetMap, per Nominatim (el seu cercador oficial, amb les dades extra): horari, telèfon, web, estrelles dels hotels
   i la foto (Wikimedia Commons, directament o per Wikidata). Les puntuacions i ressenyes de Google no es poden fer servir
   fora del seu mapa. (Overpass no: sovint està saturat.) */
const cauFitxa = new Map();
const etiquetesNomi = (r) => r ? { ...(r.extratags || {}), name: r.name, ...(r.category === 'tourism' ? { tourism: r.type } : {}) } : null;
/** Les dades d'OpenStreetMap del lloc: pel número (si ve del cercador) o el que es diu igual a menys de 80 m. */
async function etiquetesLloc(l) {
  const clau = l.osm || `${(+l.lat).toFixed(5)},${(+l.lon).toFixed(5)},${l.nom}`;
  if (cauFitxa.has(clau)) return cauFitxa.get(clau);
  const p = (async () => {
    const m = /^(node|way|relation)\((\d+)\)$/.exec(l.osm || '');
    if (m) {
      const j = await json(`https://nominatim.openstreetmap.org/lookup?osm_ids=${m[1][0].toUpperCase()}${m[2]}&format=jsonv2&extratags=1&accept-language=${I18N.llengua}`, {}, 9000);
      if (j?.[0]) return etiquetesNomi(j[0]);
    }
    const dg = 0.0008, dl = dg / Math.cos(l.lat * Math.PI / 180);
    const vb = [l.lon - dl, l.lat + dg, +l.lon + dl, l.lat - dg].map((x) => (+x).toFixed(5)).join(',');
    const j = await json(`https://nominatim.openstreetmap.org/search?q=${encodeURIComponent(l.nom)}&viewbox=${vb}&bounded=1&format=jsonv2&extratags=1&limit=3&accept-language=${I18N.llengua}`, {}, 9000);
    const r = (j || []).sort((a, b) => NAV.dist([l.lon, l.lat], [+a.lon, +a.lat]) - NAV.dist([l.lon, l.lat], [+b.lon, +b.lat]))[0];
    return etiquetesNomi(r);
  })();
  cauFitxa.set(clau, p); p.catch(() => cauFitxa.delete(clau));
  if (cauFitxa.size > 60) cauFitxa.delete(cauFitxa.keys().next().value);
  return p;
}
/** Adreça d'una foto petita de Wikimedia Commons (de les etiquetes wikimedia_commons, image o wikidata). */
async function fotoLloc(t) {
  const fp = (f) => `https://commons.wikimedia.org/wiki/Special:FilePath/${encodeURIComponent(f.replace(/^File:/i, ''))}?width=640`;
  if (/^File:/i.test(t.wikimedia_commons || '')) return fp(t.wikimedia_commons);
  const im = t.image || '';
  if (/^https:\/\/(upload|commons)\.wikimedia\.org\//.test(im)) {
    const m = /\/File:([^?#]+)/.exec(im) || /\/([^/]+\.(?:jpe?g|png|webp))$/i.exec(im);
    return m ? fp(decodeURIComponent(m[1])) : null;
  }
  if (/^Q\d+$/.test(t.wikidata || '')) {
    try {
      const j = await json(`https://www.wikidata.org/wiki/Special:EntityData/${t.wikidata}.json`, {}, 8000);
      const f = j.entities?.[t.wikidata]?.claims?.P18?.[0]?.mainsnak?.datavalue?.value;
      if (f) return fp(f);
    } catch {}
  }
  return null;
}
/* Horari (opening_hours d'OpenStreetMap): les formes de sempre («Mo-Fr 09:00-14:00,17:00-20:00; Sa 10:00-14:00», «24/7»,
   «off»). Si és d'una altra mena (festius, mesos, setmanes...), es mostra tal com és, sense dir si és obert. */
const DIES_OH = ['Mo', 'Tu', 'We', 'Th', 'Fr', 'Sa', 'Su'];
function llegeixHorari(oh) {
  oh = String(oh || '').trim();
  if (!oh) return null;
  if (oh === '24/7') return Array.from({ length: 7 }, () => [[0, 1440]]);
  const set = Array.from({ length: 7 }, () => null);
  for (let regla of oh.split(';').map((x) => x.trim()).filter(Boolean)) {
    if (/^PH\b/.test(regla) || /\bPH\b/.test(regla) && !/^(Mo|Tu|We|Th|Fr|Sa|Su)/.test(regla)) continue;   // festius: no se sap quins són
    regla = regla.replace(/,\s*PH\b/g, '').replace(/\bPH\s*,\s*/g, '');
    const m = /^((?:(?:Mo|Tu|We|Th|Fr|Sa|Su)(?:-(?:Mo|Tu|We|Th|Fr|Sa|Su))?)(?:\s*,\s*(?:Mo|Tu|We|Th|Fr|Sa|Su)(?:-(?:Mo|Tu|We|Th|Fr|Sa|Su))?)*)?\s*(.*)$/.exec(regla);
    if (!m) return null;
    const dies = new Set();
    if (m[1]) for (const tros of m[1].split(',').map((x) => x.trim())) {
      const [a, b] = tros.split('-').map((x) => DIES_OH.indexOf(x));
      if (b == null || b < 0) dies.add(a); else for (let i = a; ; i = (i + 1) % 7) { dies.add(i); if (i === b) break; }
    } else for (let i = 0; i < 7; i++) dies.add(i);
    const hores = m[2].trim();
    let trams;
    if (/^(off|closed)$/i.test(hores)) trams = [];
    else if (/^\d{1,2}:\d{2}-\d{1,2}:\d{2}(\s*,\s*\d{1,2}:\d{2}-\d{1,2}:\d{2})*$/.test(hores)) {
      trams = hores.split(',').map((x) => x.trim().split('-').map((h) => { const [hh, mm] = h.split(':').map(Number); return hh * 60 + mm; }))
        .map(([a, b]) => [a, b <= a ? b + 1440 : b]);
    } else return null;
    for (const d of dies) set[d] = trams;
  }
  return set.map((x) => x || []);
}
const hhmm = (m) => { m %= 1440; return `${Math.floor(m / 60)}:${String(m % 60).padStart(2, '0')}`; };
/** { obert, text } d'ara mateix, i les línies de la setmana. */
function estatHorari(set, ara = new Date()) {
  const dia = (ara.getDay() + 6) % 7, min = ara.getHours() * 60 + ara.getMinutes();
  const ahir = set[(dia + 6) % 7].some(([a, b]) => b > 1440 && min < b - 1440);
  const tram = set[dia].find(([a, b]) => min >= a && min < b);
  if (tram || ahir) {
    if (tram && tram[0] === 0 && tram[1] >= 1440) return { obert: true, text: T_('Obert 24 hores') };
    const fi = tram ? tram[1] : set[(dia + 6) % 7].find(([, y]) => y > 1440 && min < y - 1440)[1] - 1440;
    return { obert: true, text: T_('Tanca a les {h}', { h: hhmm(fi) }) };
  }
  const despres = set[dia].find(([a]) => a > min);
  if (despres) return { obert: false, text: T_('Obre a les {h}', { h: hhmm(despres[0]) }) };
  for (let k = 1; k <= 7; k++) {
    const d = (dia + k) % 7, t = set[d][0];
    if (t) return { obert: false, text: T_('Obre {dia} a les {h}', { dia: k === 1 ? T_('demà') : nomDia(d), h: hhmm(t[0]) }) };
  }
  return { obert: false, text: '' };
}
const nomDia = (d) => new Date(2024, 0, 1 + d).toLocaleDateString(LOC(), { weekday: 'long' });   // 1/1/2024 era dilluns
let fitxaN = 0;
async function pintaFitxa(l) {
  const n = ++fitxaN, box = $('#prev-fitxa');
  box.hidden = true; box.innerHTML = '';
  const acc = (ic, txt, fer, cls = '') => ({ ic, txt, fer, cls });
  const accions = [acc('↗', T_('Comparteix'), () => comparteixText(`${l.nom}${l.lloc ? ', ' + l.lloc : ''}\nhttps://www.openstreetmap.org/?mlat=${(+l.lat).toFixed(5)}&mlon=${(+l.lon).toFixed(5)}#map=18/${(+l.lat).toFixed(5)}/${(+l.lon).toFixed(5)}`, l.nom))];
  const pinta = (t, foto) => {
    if (n !== fitxaN || prev?.lloc !== l) return;
    const a = [...accions];
    let info = '';
    if (t) {
      const tel = (t.phone || t['contact:phone'] || '').split(';')[0].trim(), web = (t.website || t['contact:website'] || t.url || '').split(';')[0].trim();
      if (tel) a.unshift(acc('📞', T_('Truca'), () => obreExtern('tel:' + tel.replace(/[^\d+]/g, ''))));
      if (/^https?:\/\//i.test(web)) a.splice(tel ? 1 : 0, 0, acc('🌐', T_('Web'), () => obreExtern(web)));
      const hotel = ['hotel', 'motel', 'guest_house', 'hostel', 'apartment', 'chalet'].includes(t.tourism);
      if (hotel) a.push(acc('€', T_('Mira preus'), () => obreExtern(`https://www.booking.com/searchresults.html?ss=${encodeURIComponent([t.name || l.nom, t['addr:city'] || l.lloc?.split(',')[0] || ''].filter(Boolean).join(' '))}`), 'preus'));
      const est = parseInt(t.stars, 10);
      if (est >= 1 && est <= 5) info += `<span class="f-estrelles" aria-label="${esc(T_('{n} estrelles', { n: est }))}">${'★'.repeat(est)}</span>`;
      const set = llegeixHorari(t.opening_hours);
      if (set) {
        const e = estatHorari(set);
        info += `<span class="${e.obert ? 'f-obert' : 'f-tancat'}">${esc(e.obert ? T_('Obert') : T_('Tancat'))}</span>${e.text ? `<span>${esc(e.text)}</span>` : ''}<button class="f-mes">${esc(T_('Horari'))} ▾</button>`;
        const avui = (new Date().getDay() + 6) % 7;
        info += `<div class="f-horari" hidden>${set.map((tr, d) => `<span class="${d === avui ? 'avui' : ''}">${esc(nomDia(d))}</span><span class="${d === avui ? 'avui' : ''}">${esc(tr.length ? tr.map(([x, y]) => hhmm(x) + '–' + hhmm(y)).join(', ') : T_('Tancat'))}</span>`).join('')}</div>`;
      } else if (t.opening_hours) info += `<span>🕘 ${esc(t.opening_hours)}</span>`;
    }
    box.innerHTML = `${foto ? `<img class="f-foto" alt="" src="${esc(foto)}" loading="lazy"><small class="f-credit">${esc(T_('Foto: Wikimedia Commons'))}</small>` : ''}${info ? `<div class="f-info">${info}</div>` : ''}<div class="f-accions">${a.map((x, i) => `<button class="f-acc ${x.cls}" data-i="${i}"><span>${x.ic}</span>${esc(x.txt)}</button>`).join('')}</div>`;
    box.hidden = false;
    box.querySelector('.f-foto')?.addEventListener('error', (e) => { e.target.nextElementSibling?.remove(); e.target.remove(); });
    box.querySelector('.f-mes')?.addEventListener('click', () => { const h = box.querySelector('.f-horari'); h.hidden = !h.hidden; });
    box.querySelectorAll('.f-acc').forEach((b) => b.addEventListener('click', () => a[+b.dataset.i].fer()));
  };
  pinta(null, null);   // de seguida, els botons que no depenen de res
  if (l.tipus in PES_POBLE) return;   // d'un poble no cal fitxa
  if (!navigator.onLine) { const ov = await overtureLloc(l).catch(() => null); if (ov) pinta({ phone: ov.tel, website: ov.web }, null); return; }
  const [osm, ov] = await Promise.all([etiquetesLloc(l).catch(() => null), overtureLloc(l).catch(() => null)]);
  let t = osm;
  if (ov && !(osm?.phone || osm?.['contact:phone'])) t = { ...(t || {}), phone: ov.tel };
  if (ov && !(t?.website || t?.['contact:website'] || t?.url) && ov.web) t = { ...(t || {}), website: ov.web };
  if (ov && !t?.tourism && /hotel|motel|hostel|guest_house|bed_and_breakfast/.test(ov.cat || '')) t = { ...(t || {}), tourism: 'hotel' };
  pinta(t, null);
  try { const f = t && (await fotoLloc(t)); if (f) pinta(t, f); } catch {}
}
async function recalculaPrev() {
  if (!prev) return;
  const lloc = prev.lloc;
  // Sense GPS, la ruta surt del centre del mapa quan es tria el lloc (no del d'ara: el mapa s'ha mogut per ensenyar la ruta)
  const origen = jo ? [jo.lon, jo.lat] : prev.origen || map.getCenter().toArray();
  prev.origen = origen;
  $('#rutes').innerHTML = `<div class="ruta-t"><span class="carregant">${esc(T_('Calculant la ruta…'))}</span></div>`;
  $('#prev-avis').textContent = jo ? '' : T_('Sense GPS: la ruta surt del centre del mapa.');
  $('#prev-extres').innerHTML = '';
  $('#b-simula').disabled = true;
  try {
    const ex = exclusions();
    const rts = await calcula(origen, [lloc.lon, lloc.lat], opc, null, 2, ex);
    if (prev?.lloc !== lloc) return;
    prev.rts = rts; prev.sel = 0; prev.rt = rts[0]; prev.preu = preuComb && Date.now() - preuComb.t < 3600000 ? preuComb.v : null;
    if (rts[0].ambPeatge) $('#prev-avis').textContent = T_('No hi ha cap camí sense peatges: aquesta ruta en té.');
    pintaRutes(); encaixa(rts);
    $('#b-simula').disabled = false;
    analitzaPrev(lloc);
    preuCombustible(origen).then((p) => { if (prev?.lloc === lloc && prev.rts === rts) { prev.preu = p; pintaRutes(); } }).catch(() => {});
  } catch (e) {
    if (prev?.lloc !== lloc) return;
    $('#rutes').innerHTML = `<div class="ruta-t"><span class="carregant">${esc(T_('No s\'ha pogut calcular la ruta.'))}</span></div>`;
  }
}
/* -------------------- 3. Quant costa cada ruta: combustible (preu d'avui de la zona) i peatges -------------------- */
// Peatges: les autopistes de pagament d'Espanya costen de mitjana uns 10 cèntims per km en cotxe (és aproximat).
const PREU_PEATGE_KM = 0.10, PREU_KWH = 0.30;
let preuComb = null;   // { k, t, v }: preu mitjà del combustible prop d'on surts (es guarda 1 h)
async function preuCombustible(pt) {
  if (AJ.combustible === 'electric') return PREU_KWH;
  const k = AJ.combustible + pt.map((x) => x.toFixed(1)).join();
  if (preuComb?.k === k && Date.now() - preuComb.t < 3600000) return preuComb.v;
  const l = await gasolineresZona([pt[0] - 0.15, pt[1] - 0.12, pt[0] + 0.15, pt[1] + 0.12]);
  const v = l.map((g) => g.preus[AJ.combustible]).filter(Boolean).sort((a, b) => a - b);
  if (!v.length) return null;
  preuComb = { k, t: Date.now(), v: v[Math.floor(v.length / 2)] };
  return preuComb.v;
}
function costRuta(rt, preu) {
  if (!preu) return null;
  const km = rt.m / 1000, e = AJ.combustible === 'electric';
  const comb = km * (e ? +AJ.consumKwh || 17 : +AJ.consum || 6.5) / 100 * preu, peat = (rt.peatgeM || 0) / 1000 * PREU_PEATGE_KM;
  return { total: comb + peat, comb, peat };
}
const euros = (x) => x.toLocaleString(LOC(), { minimumFractionDigits: 2, maximumFractionDigits: 2 }) + ' €';

/** Targetes de les rutes (com CarPlay: temps, arribada i km, i el botó verd) i les línies i bombolles al mapa. */
function pintaRutes() {
  const { rts, sel } = prev;
  const rapida = rts.reduce((m, rt, i) => (tempsRuta(rt) < tempsRuta(rts[m]) ? i : m), 0);
  const costos = rts.map((rt) => costRuta(rt, prev.preu));
  // La més barata: només si n'hi ha més d'una i la diferència és d'1 € o més
  const tots = costos.filter(Boolean).map((c) => c.total), min = Math.min(...tots);
  const barata = tots.length > 1 && Math.max(...tots) - min >= 1 ? costos.findIndex((c) => c && c.total === min) : -1;
  $('#rutes').innerHTML = rts.map((rt, i) => {
    const c = costos[i];
    const cost = c ? `<small class="cost${i === barata ? ' barata' : ''}">${esc(i === barata ? T_('La més barata') + ' · ' : '')}≈ ${esc(euros(c.total))}${c.peat >= 0.05 ? esc(' · ' + T_('{e} de peatges', { e: euros(c.peat) })) : ''}</small>` : '';
    const a = NAV.arribada(rt, 0), retard = NAV.retardDes(rt, 0);
    const det = T_('Arribada {h}', { h: hora(a.hora) }) + ' · ' + NAV.distText(rt.m, LOC());
    const nota = rt.panorama ? (rt.resum ? T_('Panoràmica, per {vies}', { vies: rt.resum }) : T_('Panoràmica'))
      : i === rapida ? T_('La més ràpida') : rt.resum ? T_('Per {vies}', { vies: rt.resum }) : '';
    const ret = retard >= 60 ? `<small class="retard">${esc(T_('+{m} min per retencions', { m: Math.round(retard / 60) }))}</small>` : '';
    return `<div class="ruta-t${i === sel ? ' sel' : ''}" data-i="${i}"><div class="rt-text"><b class="${retard >= 300 ? 'lent' : ''}">${esc(durada(tempsRuta(rt)))}</b><small>${esc(det)}</small>${ret}${nota ? `<small>${esc(nota)}</small>` : ''}${cost}</div><button class="go" data-i="${i}">${esc(T_('Ves'))}</button></div>`;
  }).join('');
  $('#rutes').querySelectorAll('.ruta-t').forEach((el) => el.addEventListener('click', (e) => {
    const i = +el.dataset.i;
    if (e.target.closest('.go')) { tria(i); comenca(false); } else tria(i);
  }));
  pintaRuta(rts[sel]);
  geoAlt = { type: 'FeatureCollection', features: rts.map((rt, i) => i === sel ? null : ({ type: 'Feature', properties: { i }, geometry: { type: 'LineString', coordinates: rt.pts } })).filter(Boolean) };
  map.getSource('rutes-alt')?.setData(geoAlt);
  // Bombolles amb el temps de cada ruta, en un punt on les rutes ja s'han separat
  for (const m of bombRutes) m.remove();
  bombRutes = rts.map((rt, i) => {
    const el = document.createElement('div');
    el.className = 'bomb-ruta' + (i === sel ? ' sel' : '');
    // Com Google Maps: a sobre de cada camí, quant temps més que el ràpid i si té peatge o no
    const mes = Math.round(tempsRuta(rt) / 60) - Math.round(tempsRuta(rts[rapida]) / 60);   // igual que la resta dels temps que es veuen
    const peat = (r) => r.peatge || r.peatgeM > 500, algun = rts.some(peat);
    const etiq = [i === rapida ? T_('La més ràpida') : mes >= 1 ? T_('+{m} min', { m: mes }) : T_('Igual de ràpida'),
      algun ? (peat(rt) ? T_('Peatge') : T_('Sense peatges')) : ''].filter(Boolean).join(' · ');
    el.innerHTML = `${esc(durada(tempsRuta(rt)))}<small>${esc(etiq)}</small>`;
    el.addEventListener('click', (e) => { e.stopPropagation(); tria(i); });
    return new maplibregl.Marker({ element: el, anchor: 'bottom', offset: [0, -8] }).setLngLat(puntSeparat(rts, i)).addTo(map);
  });
  colocaBombolles();
}
/** Mou les bombolles perquè no es tapin a la pantalla (es torna a fer quan el mapa es mou). */
function colocaBombolles() {
  if (!prev || !bombRutes.length) return;
  const posades = [];
  prev.rts.forEach((rt, i) => {
    const el = bombRutes[i].getElement(), w = el.offsetWidth || 110, h = el.offsetHeight || 40;
    let millor = null;
    for (const f of [0.5, 0.42, 0.58, 0.35, 0.65, 0.28, 0.72, 0.2, 0.8, 0.12, 0.88]) {
      const q = NAV.puntA(rt, rt.m * f).pt, px = map.project(q);
      const lliure = posades.every((b) => Math.abs(b.x - px.x) > (w + b.w) / 2 + 6 || Math.abs(b.y - px.y) > (h + b.h) / 2 + 6);
      const apart = prev.rts.every((o, j) => j === i || NAV.progres(o, q).d > 150);
      if (lliure && apart) { millor = { q, px }; break; }
      if (lliure && !millor) millor = { q, px, prov: true };
    }
    if (!millor) { const q = NAV.puntA(rt, rt.m * 0.5).pt; millor = { q, px: map.project(q) }; }
    bombRutes[i].setLngLat(millor.q);
    posades.push({ x: millor.px.x, y: millor.px.y - h / 2 - 8, w, h });
  });
}
map.on('moveend', () => { if (prev && !nav) colocaBombolles(); });
function puntSeparat(rts, i) {
  const rt = rts[i];
  // Un punt on aquesta ruta va lluny de les altres i també de les bombolles ja posades (per no trepitjar-se)
  const lluny = Math.max(300, rt.m * 0.04), fetes = rts.slice(0, i).map((o, j) => puntSeparat(rts, j));
  for (const f of [0.5, 0.4, 0.6, 0.3, 0.7, 0.25, 0.75, 0.2, 0.8]) {
    const q = NAV.puntA(rt, rt.m * f).pt;
    if (rts.every((o, j) => j === i || NAV.progres(o, q).d > lluny) && fetes.every((b) => NAV.dist(b, q) > rt.m * 0.12)) return q;
  }
  for (const f of [0.5, 0.4, 0.6, 0.3, 0.7]) {
    const q = NAV.puntA(rt, rt.m * f).pt;
    if (rts.every((o, j) => j === i || NAV.progres(o, q).d > 300)) return q;
  }
  return NAV.puntA(rt, rt.m * (0.45 + i * 0.1)).pt;
}
let bombRutes = [];
function tria(i) { if (!prev || !prev.rts[i]) return; prev.triat = true; prev.sel = i; prev.rt = prev.rts[i]; pintaRutes(); pintaExtres(); }

/* -------------------- Pestanyes de llocs sota la cerca (com Google Maps): marquen al mapa on n'hi ha -------------------- */
const XIPS = {
  menjar: { f: (p) => ['restaurant', 'fast_food'].includes(p.class) },
  dormir: { f: (p) => p.class === 'lodging' },
  gas: { gas: true },
  super: { f: (p) => (p.class === 'grocery' && ['supermarket', 'department_store'].includes(p.subclass)) || (p.class === 'shop' && p.subclass === 'convenience'), senseNom: 'Supermercat' },
  cafe: { f: (p) => p.class === 'cafe' || p.class === 'bakery' },
  farmacia: { f: (p) => p.class === 'pharmacy', senseNom: 'Farmàcia' },
  aparcar: { f: (p) => p.class === 'parking', senseNom: 'Aparcament' },
  carrega: { f: (p) => p.subclass === 'charging_station', senseNom: 'Carregador' },
  mirador: { f: (p) => p.subclass === 'viewpoint', senseNom: 'Mirador' },
  fonts: { f: (p) => p.class === 'drinking_water', senseNom: 'Font d\'aigua' },
  lavabos: { f: (p) => p.class === 'toilets', senseNom: 'Lavabos' },
  picnic: { f: (p) => p.class === 'picnic_site' || p.subclass === 'picnic_table', senseNom: 'Zona de pícnic' },
};
const NOM_XIP = { menjar: 'Restaurant', dormir: 'Hotel', gas: 'Gasolinera', super: 'Supermercat', cafe: 'Cafè', farmacia: 'Farmàcia', aparcar: 'Aparcament',
  carrega: 'Carregador', mirador: 'Mirador', fonts: 'Font d\'aigua', lavabos: 'Lavabos', picnic: 'Zona de pícnic' };
let xipActiu = '', marquesXip = [], xipN = 0, xipAmplia = 0, xipLluny = null;
/* Si no n'hi ha cap a la vista (els llocs del mapa només hi són de prop), es busquen a OpenStreetMap (Nominatim) cada cop
   més lluny (3, 10 i 30 km) i el mapa s'allunya fins a ensenyar els més propers, com Google Maps. */
const NOMI_XIP = { menjar: 'restaurant', dormir: 'hotel', super: 'supermarket', cafe: 'cafe', farmacia: 'pharmacy', aparcar: 'parking',
  carrega: 'charging station', mirador: 'viewpoint', fonts: 'drinking water', lavabos: 'toilets', picnic: 'picnic site' };
async function xipsLluny(k, centre) {
  const [lon, lat] = centre;
  for (const km of [3, 10, 30]) {
    const dg = km / 111, dl = dg / Math.cos(lat * Math.PI / 180);
    const vb = [lon - dl, lat + dg, lon + dl, lat - dg].map((x) => x.toFixed(4)).join(',');
    const r = await json(`https://nominatim.openstreetmap.org/search?amenity=${encodeURIComponent(NOMI_XIP[k])}&viewbox=${vb}&bounded=1&limit=40&format=jsonv2&accept-language=${I18N.llengua}`, {}, 10000);
    if (r.length >= 3 || (km === 30 && r.length)) return r.map((x) => ({ nom: x.name || T_(XIPS[k].senseNom || NOM_XIP[k]), lon: +x.lon, lat: +x.lat, lloc: T_(NOM_XIP[k]) }))
      .sort((a, b) => NAV.dist(centre, [a.lon, a.lat]) - NAV.dist(centre, [b.lon, b.lat]));
    await espera(1100);   // normes de Nominatim: com a molt una petició per segon
  }
  return [];
}
/* Els llocs del mapa (OpenStreetMap) no hi són tots: a la prova del 24/12/2026 l'hotel on dormies no sortia en tocar «Hotels».
   S'hi afegeixen els d'Overture (uns 72.000 hotels, pensions i hostals; també restaurants, cafès, farmàcies i supermercats)
   de la zona que es veu. Els apartaments de particulars i els càmpings, no: no són hotels i omplirien el mapa. */
const OV_XIP = { dormir: /^(hotel|bed_and_breakfast|resort|inn|motel|hostel|guest_house)$/,
  menjar: /restaurant|pizza|burger|tapas|fast_food|diner|bistro|steakhouse|sushi|grill|kebab/, cafe: /^(cafe|coffee_shop|bakery|tea_room|cafeteria)$/,
  farmacia: /pharmacy/, super: /supermarket|grocery_store|convenience_store/ };
async function overtureVista(k, bb, centre) {
  const re = OV_XIP[k];
  if (!re) return [];
  const idx = await llocsIndex();
  const kx = Math.cos(centre[1] * Math.PI / 180);
  const claus = [...idx.zones].map((z) => {
    const [n, x, y] = z.split('_').map(Number), x0 = x / n, y0 = y / n, x1 = x0 + 1 / n, y1 = y0 + 1 / n;
    if (x1 < bb.getWest() || x0 > bb.getEast() || y1 < bb.getSouth() || y0 > bb.getNorth()) return null;
    const dx = Math.max(x0 - centre[0], 0, centre[0] - x1) * kx, dy = Math.max(y0 - centre[1], 0, centre[1] - y1);
    return { z, d: dx * dx + dy * dy };
  }).filter(Boolean).sort((a, b) => a.d - b.d).slice(0, 6).map((x) => x.z);
  const out = [];
  // «lodging» barreja hotels amb agències i apartaments: només si el nom diu que és un hotel, hostal, pensió...
  const nomHotel = /hotel|hostal|hostel|pensi[oó]n?|motel|parador|albergu?e?|\binn\b|fonda|posada/i;
  const noHotel = /apart|inmobil|immobil|rental|estudio|lloguer|alquiler|agenc|\bs\.?\s?l\.?$|info page|house|villa|casa rural/i;
  for (const zona of await Promise.all(claus.map((z) => llocsZona(z).catch(() => [])))) for (const l of zona) {
    if (k === 'dormir' && ((l.cat === 'lodging' ? !nomHotel.test(l.nom) : !re.test(l.cat || '')) || (noHotel.test(l.nom) && !/hotel/i.test(l.nom)))) continue;
    // mal classificats a Overture com a hotel: restaurants, pàrquings, empreses d'hostaleria i noms de persona («Girón Caro, Francisco»)
    if (k === 'dormir' && !nomHotel.test(l.nom) && (/restaura|parking|aparcam|hosteler|\bbar\b|caf[eé]|,/i.test(l.nom))) continue;
    if (k !== 'dormir' && !re.test(l.cat || '')) continue;
    if (l.lon < bb.getWest() || l.lon > bb.getEast() || l.lat < bb.getSouth() || l.lat > bb.getNorth()) continue;
    out.push({ nom: l.nom, lon: l.lon, lat: l.lat, lloc: [l.adr, l.poble].filter(Boolean).join(', '), overture: true, tel: l.tel, web: l.web, cat: l.cat });
  }
  return out;
}
function treuXip() { xipN++; for (const m of marquesXip) m.remove(); marquesXip = []; }
function apagaXip() { treuXip(); if (xipActiu === 'pref') { $('#preferits').hidden = true; document.body.classList.remove('prefs-on'); } xipActiu = ''; document.querySelectorAll('.xip-mapa').forEach((b) => b.setAttribute('aria-pressed', 'false')); }
/** Pestanya «Preferits»: un panell amb una targeta per lloc (Casa, Feina i els preferits), com les rutes de la previsió.
 *  Tocant la targeta surten les rutes cap allà; «Ves» hi va directament. */
function pintaPref() {
  treuXip();
  const llista = [...(LLOCS.casa ? [{ ...LLOCS.casa, ic: '🏠', color: '#0A7AFF', titol: T_('Casa') }] : []),
    ...(LLOCS.feina ? [{ ...LLOCS.feina, ic: '💼', color: '#8E8E93', titol: T_('Feina') }] : []),
    ...LLOCS.pref.map((l) => { const c = CATS_DESA[l.cat] || CATS_DESA.lloc; return { ...l, ic: c[0], color: c[2], titol: l.nom }; })];
  const aqui = jo ? [jo.lon, jo.lat] : map.getCenter().toArray();
  const box = $('#pref-llista');
  box.innerHTML = llista.length ? llista.map((x, i) => {
    const d = NAV.dist(aqui, [x.lon, x.lat]);
    const det = [x.titol !== x.nom ? x.nom : '', x.lloc, T_('a {d}', { d: NAV.distText(d, LOC()) })].filter(Boolean).join(' · ');
    return `<div class="ruta-t pref-t" data-i="${i}"><span class="cat-ic" style="background:${x.color}">${x.ic}</span><div class="rt-text"><b>${esc(x.titol)}</b><small>${esc(det)}</small></div><button class="go" data-i="${i}">${esc(T_('Ves'))}</button></div>`;
  }).join('') : `<div class="pref-buit">${esc(T_('Encara no tens preferits: busca un lloc i, a la ruta, toca ☆ per desar-lo.'))}</div>`;
  box.querySelectorAll('.pref-t').forEach((el) => el.addEventListener('click', (e) => {
    const x = llista[+el.dataset.i], l = { lon: x.lon, lat: x.lat, nom: x.nom, lloc: x.lloc || '' };
    tancaPref();
    if (e.target.closest('.go')) vesDirecte(l); else previsio(l);
  }));
  $('#informa').hidden = true; $('#preferits').hidden = false; document.body.classList.add('prefs-on');
}
function tancaPref() { $('#preferits').hidden = true; document.body.classList.remove('prefs-on'); if (xipActiu === 'pref') apagaXip(); }
$('#b-tanca-pref').addEventListener('click', tancaPref);
async function pintaXip() {
  const k = xipActiu, n = ++xipN, c = XIPS[k];
  if (!k) return;
  const bb = map.getBounds(), centre = map.getCenter().toArray();
  const dins = (lon, lat) => lon > bb.getWest() && lon < bb.getEast() && lat > bb.getSouth() && lat < bb.getNorth();
  let llista = [];
  if (c.gas) {
    try {
      llista = (await gasolineresZona([bb.getWest(), bb.getSouth(), bb.getEast(), bb.getNorth()]))
        .filter((g) => dins(g.lon, g.lat)).map((g) => ({ nom: g.nom || T_('Gasolinera'), lon: g.lon, lat: g.lat, lloc: g.poble || '', preu: AJ.combustible === 'electric' ? 0 : g.preus[AJ.combustible] || 0 }));
    } catch { if (n === xipN) toast(T_('No es pot cercar ara (sense connexió?).')); return; }
  } else {
    const vistos = new Set();
    for (const f of map.querySourceFeatures('omt', { sourceLayer: 'poi' })) {
      const p = f.properties || {}, g = f.geometry;
      if (!g || g.type !== 'Point' || !c.f(p)) continue;
      const [lon, lat] = g.coordinates;
      if (!dins(lon, lat)) continue;
      const nom = p['name:' + I18N.llengua] || p['name:latin'] || p.name || '';
      const clau = nom ? nom.toLowerCase() + lon.toFixed(3) + lat.toFixed(3) : lon.toFixed(5) + lat.toFixed(5);
      if (vistos.has(clau)) continue;
      vistos.add(clau);
      llista.push({ nom: nom || T_(c.senseNom || NOM_XIP[k]), lon, lat, lloc: T_(TIPUS[p.subclass] || NOM_XIP[k]) });
    }
  }
  if (n !== xipN) return;
  if (OV_XIP[k]) {
    let ov = [];
    try { ov = await overtureVista(k, bb, centre); } catch {}
    if (n !== xipN) return;
    // el que ja hi és (a menys de 60 m i amb un nom que s'hi assembla, o sense nom), fora
    const nn = (t) => normaCerca(t).replace(/\b(hotel|hostal|hostel|restaurant|bar|cafe|cafeteria|farmacia|supermercat)\b/g, '').trim();
    ov = ov.filter((o) => !llista.some((l) => NAV.dist([o.lon, o.lat], [l.lon, l.lat]) < 60 && (!nn(l.nom) || nn(l.nom).includes(nn(o.nom)) || nn(o.nom).includes(nn(l.nom)) || semblant(nn(l.nom), nn(o.nom)))));
    llista = [...llista, ...ov].filter((x, i, v) => v.findIndex((y) => normaCerca(y.nom) === normaCerca(x.nom) && NAV.dist([x.lon, x.lat], [y.lon, y.lat]) < 400) === i);
  }
  for (const m of marquesXip) m.remove(); marquesXip = [];
  llista.sort((a, b) => NAV.dist(centre, [a.lon, a.lat]) - NAV.dist(centre, [b.lon, b.lat]));
  llista = llista.slice(0, 80);
  // Cap a la vista: les gasolineres (hi són a tot arreu) allunyant el mapa; la resta, buscant-les més lluny (xipsLluny)
  if (!llista.length && c.gas && xipAmplia < 3 && map.getZoom() - 1.5 >= 9.99) { xipAmplia++; map.easeTo({ zoom: map.getZoom() - 1.5, duration: 500 }); return; }
  // De lluny (zoom < 14) el mapa només porta alguns llocs: llavors manen els de la cerca
  if (!c.gas && (!llista.length || (xipLluny?.length && map.getZoom() < 14))) {
    if (!xipLluny) {
      let l = [];
      try { l = await xipsLluny(k, centre); } catch { if (n === xipN) toast(T_('No es pot cercar ara (sense connexió?).')); return; }
      if (n !== xipN) return;
      xipLluny = l;
      if (l.length) {
        // S'allunya fins a veure els més propers (i on ets)
        const b = new maplibregl.LngLatBounds(centre, centre);
        for (const x of l.slice(0, 6)) b.extend([x.lon, x.lat]);
        map.fitBounds(b, { padding: { top: 140, bottom: 80, left: 50, right: 50 }, maxZoom: 15, duration: 600 });
      }
    }
    llista = xipLluny.filter((x) => dins(x.lon, x.lat)).slice(0, 80);
  }
  if (!llista.length) { toast(T_('No n\'he trobat cap en aquesta zona.')); return; }
  const barats = c.gas ? llista.map((x) => x.preu).filter(Boolean).sort((a, b) => a - b).slice(0, 3) : [];
  marquesXip = llista.map((x) => {
    const el = document.createElement('div');
    el.className = 'marca-xip'; el.title = x.nom;
    el.innerHTML = `<span class="poi-ic ${k}"></span>${x.preu ? `<b class="${barats.includes(x.preu) ? 'barat' : ''}">${x.preu.toLocaleString(LOC(), { minimumFractionDigits: 3 })}</b>` : ''}`;
    el.addEventListener('click', (e) => { e.stopPropagation(); previsio({ lon: x.lon, lat: x.lat, nom: x.nom, lloc: x.lloc, ...(x.overture ? { overture: true, tel: x.tel, web: x.web, cat: x.cat } : {}) }); });
    return new maplibregl.Marker({ element: el, anchor: 'left', offset: [-14, 0] }).setLngLat([x.lon, x.lat]).addTo(map);
  });
}
document.querySelectorAll('.xip-mapa').forEach((b) => b.addEventListener('click', async () => {
  const k = b.dataset.x;
  if (xipActiu === k) { apagaXip(); return; }
  apagaXip(); xipActiu = k; xipAmplia = 0; xipLluny = null; b.setAttribute('aria-pressed', 'true');
  if (k === 'pref') { pintaPref(); return; }
  // Els llocs del mapa només hi són tots de prop: si el mapa és lluny, s'hi acosta primer
  if (map.getZoom() < 14 && !XIPS[k].gas) { map.easeTo({ zoom: 14.5, duration: 500 }); await Promise.race([new Promise((r) => map.once('idle', r)), espera(6000)]); }
  else if (map.getZoom() < 11 && XIPS[k].gas) { map.easeTo({ zoom: 12.5, duration: 500 }); await Promise.race([new Promise((r) => map.once('idle', r)), espera(6000)]); }
  if (xipActiu === k) pintaXip();
}));
let xipT = 0;
map.on('moveend', () => { if (xipActiu && xipActiu !== 'pref' && !nav) { clearTimeout(xipT); xipT = setTimeout(pintaXip, 350); } });

/* -------------------- Previsió: zones de baixes emissions i obres o talls a la ruta -------------------- */
/** Llocs a evitar: els talls coneguts de la ruta. (Evitar les zones de baixes emissions no es pot: el servidor públic de
 *  Valhalla només accepta zones a evitar de menys de 10 km de perímetre.) */
function exclusions() { return { llocs: (prev?.exclou || []).slice(0, 20) }; }
const ETIQ_POT = { '0': true, ECO: true };   // etiquetes que entren a totes les ZBE
async function analitzaPrev(lloc) {
  pintaExtres();
  if (!AJ.obres) return;
  const rts = prev.rts;
  let l;
  try { l = await carregaAvisos(caixa(rts.flatMap((rt) => [rt.pts[0], rt.pts[rt.pts.length - 1]]))); } catch { return; }
  if (prev?.lloc !== lloc || prev.rts !== rts) return;
  for (const rt of rts) { rt.avisos = NAV.avisosRuta(rt, l); rt.transit = NAV.transitRuta(rt, rt.avisos); }
  // Amb les retencions, la més ràpida pot ser una altra: primer i triada (si encara no se n'ha tocat cap)
  rts.sort((a, b) => tempsRuta(a) - tempsRuta(b));
  if (!prev.triat) { prev.sel = 0; prev.rt = rts[0]; } else prev.sel = rts.indexOf(prev.rt);
  // Carretera tallada a la ruta: es busca un altre camí que l'eviti (només un cop per tall)
  const talls = prev.rt.avisos.filter((a) => a.tall && !prev.exclou.some((x) => x.id === a.id));
  if (talls.length && !prev.tornat) {
    prev.tornat = true;
    for (const a of talls) for (const q of a.pts) prev.exclou.push({ id: a.id, lat: q[1], lon: q[0] });
    toast(T_('Hi ha un tall a la ruta: busco un altre camí.'), 4000);
    await recalculaPrev();
    return;
  }
  pintaRutes(); pintaExtres(); pintaHora();
}
/* -------------------- 6. El temps a la ruta: pluja, neu, gel, boira o vent a l'hora que hi passaràs (Open-Meteo) -------------------- */
const NOM_METEO = { neu: 'Neu', gel: 'Risc de gel', tempesta: 'Tempesta', plujaForta: 'Pluja forta', pluja: 'Pluja', boira: 'Boira', vent: 'Vent fort' };
const ICONA_METEO = { neu: '❄️', gel: '🧊', tempesta: '⛈️', plujaForta: '🌧️', pluja: '🌦️', boira: '🌫️', vent: '💨' };
function tipusMeteo(h, k) {
  const wc = h.weather_code[k], pr = h.precipitation[k] || 0, sn = h.snowfall[k] || 0, te = h.temperature_2m[k], vis = h.visibility?.[k], vent = h.wind_gusts_10m?.[k] || 0;
  if (sn > 0.05 || [71, 73, 75, 77, 85, 86].includes(wc)) return 'neu';
  if ([56, 57, 66, 67].includes(wc) || (te <= 1 && pr > 0.1)) return 'gel';
  if ([95, 96, 99].includes(wc)) return 'tempesta';
  if (pr >= 2.5 || [65, 82].includes(wc)) return 'plujaForta';
  if (pr >= 0.3 || [61, 63, 80, 81].includes(wc)) return 'pluja';
  if ([45, 48].includes(wc) || (vis != null && vis < 800)) return 'boira';
  if (vent >= 70) return 'vent';
  if (te != null && te <= -1) return 'gel';
  return null;
}
/** Trams de la ruta amb mal temps previst: [{ tipus, al, fi, t (ms), via }]. Un punt cada ~15 km (com a molt 40). */
async function meteoRuta(rt) {
  const n = Math.min(40, Math.max(2, Math.ceil(rt.m / 15000) + 1)), ara = Date.now(), s0 = NAV.arribada(rt, 0).s, pts = [];
  for (let i = 0; i < n; i++) { const al = rt.m * i / (n - 1), q = NAV.puntA(rt, al).pt; pts.push({ al, q, t: ara + (s0 - NAV.arribada(rt, al).s) * 1000 }); }
  const lat = pts.map((p) => p.q[1].toFixed(3)).join(','), lon = pts.map((p) => p.q[0].toFixed(3)).join(',');
  let j = await json(`https://api.open-meteo.com/v1/forecast?latitude=${lat}&longitude=${lon}&hourly=weather_code,precipitation,snowfall,temperature_2m,visibility,wind_gusts_10m&forecast_days=3&timeformat=unixtime&timezone=GMT`, {}, 15000);
  if (!Array.isArray(j)) j = [j];
  const trams = [], mig = Math.max(5000, rt.m / (n - 1) / 2), fiDe = (x) => Math.min(rt.m, x + mig);
  pts.forEach((p, i) => {
    const h = j[i]?.hourly;
    if (!h?.time) return;
    let k = h.time.findIndex((t) => t * 1000 > p.t) - 1;
    if (k < 0) k = 0;
    const tipus = tipusMeteo(h, k), u = trams[trams.length - 1];
    if (tipus && u && u.tipus === tipus && u.fiI === i - 1) { u.fi = fiDe(p.al); u.fiI = i; return; }
    if (tipus) {
      const pas = rt.passos[NAV.pasActual(rt, p.al)] || {};
      trams.push({ tipus, al: Math.max(0, p.al - 5000), fi: fiDe(p.al), t: p.t, fiI: i, via: (pas.ref || '').split(';')[0] || (pas.nom || '').split(';')[0] });
    }
  });
  return trams;
}
/** Línies de la previsió amb el temps (es demana un cop per ruta i es torna a pintar en arribar). */
function liniesMeteo(rt) {
  if (rt.meteo === undefined) {
    rt.meteo = null;
    meteoRuta(rt).then((m) => { rt.meteo = m; if (prev?.rt === rt) pintaExtres(); }).catch(() => {});
    return [];
  }
  return (rt.meteo || []).slice(0, 3).map((x) => ['meteo', T_('{t} a la ruta cap a les {h}, a {d}', { t: T_(NOM_METEO[x.tipus]), h: hora(new Date(x.t)), d: NAV.distText(x.al, LOC()) }) + (x.via ? ' · ' + x.via : ''), ICONA_METEO[x.tipus]]);
}
/** La senyal de mal temps al costat del límit de velocitat (el doble de gran): des de 20 min abans fins que en surts. */
const ICONA_TEXT_METEO = (t) => /boira|niebla|fog|brouillard|laino|neboa/i.test(t) ? 'boira' : /neu|nieve|snow|neige|elur/i.test(t) ? 'neu'
  : /gel|hielo|ice|verglas|izotz|xeo/i.test(t) ? 'gel' : /vent|viento|wind|haize/i.test(t) ? 'vent' : /tempesta|tormenta|storm|orage|ekaitz/i.test(t) ? 'tempesta' : 'pluja';
// Dibuixos negres, com als senyals de carretera (els emojis no es veuen sobre blanc)
const SVGM = (d) => `<svg viewBox="0 0 48 48" width="66" height="66" fill="none" stroke="#111" stroke-width="3.6" stroke-linecap="round" stroke-linejoin="round">${d}</svg>`;
const NUVOL = '<path d="M11 27a6.5 6.5 0 0 1 1.5-12.8A10 10 0 0 1 31.5 12a7.5 7.5 0 0 1 5 15z" fill="#111" stroke="none"/>';
const GOTA = (x, y) => `<path d="M${x} ${y}c1.6 2.3 2.4 3.6 2.4 4.6a2.4 2.4 0 0 1-4.8 0c0-1 .8-2.3 2.4-4.6z" fill="#111" stroke="none"/>`;
const LLAMP = (x) => `<path d="M${x} 28l-4.5 7.5h4l-3.5 8 8.5-10h-4.2l3.2-5.5z" fill="#111" stroke="none"/>`;
const FLOC = '<g stroke-width="3.4"><path d="M24 9V39M11 16.5L37 31.5M11 31.5L37 16.5"/>'
  + '<path d="M19.5 9.5L24 13l4.5-3.5M19.5 38.5L24 35l4.5 3.5M9 21.5l5.2-1.4-.8-5.6M39 26.5l-5.2 1.4.8 5.6M9 26.5l5.2 1.4-.8 5.6M39 21.5l-5.2-1.4.8-5.6"/></g>';
const DIBUIX_METEO = {
  // P-33 «Visibilitat reduïda»: el cotxe de perfil i les ratlles de la boira darrere
  boira: SVGM('<path d="M26 24h9l5 6h2.5a2 2 0 0 1 2 2v5H24V26a2 2 0 0 1 2-2z" fill="#111" stroke="none"/><path d="M28.5 26.5h5.5l3.5 3.8h-9z" fill="#FFCC00" stroke="none"/>'
    + '<circle cx="29" cy="37.5" r="3.4" fill="#111" stroke="#FFCC00" stroke-width="1.6"/><circle cx="39.5" cy="37.5" r="3.4" fill="#111" stroke="#FFCC00" stroke-width="1.6"/>'
    + '<path d="M13 12h11M10 16h14M13 20h12M7 24h16M10 28h13M5 32h18M8 36h15M3 40h16" stroke-width="2.4"/>'),
  neu: SVGM(FLOC), gel: SVGM(FLOC),
  vent: SVGM('<path d="M8 10V42"/><path d="M8 12l30 4v8L8 26z" fill="#111"/><path d="M18 13.5v11M28 15v9" stroke="#FFCC00" stroke-width="3"/>'),
  pluja: SVGM(NUVOL + GOTA(14, 31) + GOTA(22, 31) + GOTA(30, 31) + GOTA(18, 38) + GOTA(26, 38) + GOTA(34, 38)),
  plujaForta: SVGM(NUVOL + GOTA(12, 30) + GOTA(19, 30) + GOTA(26, 30) + GOTA(33, 30) + GOTA(15, 37) + GOTA(22, 37) + GOTA(29, 37) + GOTA(36, 37)),
  tempesta: SVGM(NUVOL + LLAMP(21) + LLAMP(31)),
};
let senyalMeteoAra = '';
function senyalMeteo(tipus) {
  const el = $('#senyal-meteo');
  if (!el || senyalMeteoAra === (tipus || '')) return;
  senyalMeteoAra = tipus || '';
  el.hidden = !tipus;
  if (tipus) { el.querySelector('.ic').innerHTML = DIBUIX_METEO[tipus] || DIBUIX_METEO.pluja; el.setAttribute('aria-label', T_(NOM_METEO[tipus])); el.querySelector('.nom').textContent = T_(NOM_METEO[tipus]); }
}
/** Durant la ruta: avís de veu uns 20 minuts abans d'entrar en un tram de mal temps. */
function meteoNav(al, a) {
  // La senyal: el tram de mal temps d'Open-Meteo que tens a sobre, o un avís de boira, gel… del Servei Català de Trànsit a menys de 3 km
  const ara = (nav.meteo || []).find((x) => x.fi >= al && a.s - NAV.arribada(nav.rt, x.al).s <= 1200);
  const sct = (nav.avisos || []).find((x) => x.tipus === 'meteo' && Math.max(x.fi, x.al + 1000) >= al && x.al - al < 3000);
  senyalMeteo(ara ? ara.tipus : sct ? ICONA_TEXT_METEO(descAvis(sct) + ' ' + (sct.desc || '')) : '');
  for (const x of nav.meteo || []) {
    if (nav.meteoDits.has(x) || x.fi < al) continue;
    const falta = a.s - NAV.arribada(nav.rt, x.al).s;
    if (falta > 1200) continue;
    nav.meteoDits.add(x);
    const t = falta > 120 ? () => T_('Compte: d\'aquí a {m} minuts trobaràs {t}.', { m: Math.round(falta / 60), t: T_(NOM_METEO[x.tipus]).toLowerCase() })
      : () => T_('Compte: {t} a la ruta.', { t: T_(NOM_METEO[x.tipus]).toLowerCase() });
    toast(ICONA_METEO[x.tipus] + ' ' + t(), 7000);
    diu(t, 'info');
    return;
  }
}

/** Línies d'avís de la previsió: ZBE de la ruta triada i obres, talls i accidents. */
function pintaExtres() {
  if (!prev?.rt) return;
  const rt = prev.rt, linies = [];
  const zones = NAV.zonesRuta(rt, ZBE);
  if (zones.length) {
    const noms = zones.map((z) => z.zona.nom).slice(0, 2).join(', ');
    const e = AJ.etiqueta;
    if (e === 'A') linies.push(['tall', T_('La ruta entra a: {z}. Sense etiqueta ambiental hi pot estar prohibit circular.', { z: noms })]);
    else if (!e) linies.push(['zbe', T_('La ruta entra a: {z}. Tria l\'etiqueta del cotxe als Ajustos per saber si hi pots passar.', { z: noms })]);
    else if (!ETIQ_POT[e]) linies.push(['zbe', T_('La ruta entra a: {z}. Amb l\'etiqueta {e} normalment hi pots circular; mira els episodis de contaminació.', { z: noms, e })]);
  }
  if (AJ.meteo) linies.push(...liniesMeteo(rt));
  if (AJ.combustible === 'electric') linies.push(liniaBateria(rt));
  if (AJ.descans && tempsRuta(rt) > 7200) linies.push(['ok', T_('Trajecte llarg: cap a les 2 hores et proposaré parar a descansar.')]);
  if (prev.exclou.length && !rt.senseEvitar) linies.push(['ok', T_('La ruta evita un tall de carretera.')]);
  else if (prev.exclou.length && rt.senseEvitar) linies.push(['tall', T_('Hi ha un tall a la ruta i no he trobat cap altre camí.')]);
  for (const a of (rt.avisos || []).slice(0, 4)) linies.push([a.tall ? 'tall' : 'obra', `${titolAvis(a)}${a.via ? ' · ' + a.via : ''} · ${T_('a {d}', { d: NAV.distText(a.al, LOC()) })}`]);
  if ((rt.avisos || []).length > 4) linies.push(['obra', T_('i {n} avisos més a la ruta', { n: rt.avisos.length - 4 })]);
  $('#prev-extres').innerHTML = linies.map(([c, t, ic, mes]) => `<div class="extra ${c}"><span class="ex-ic">${ic ? ic : c === 'zbe' ? 'ZBE' : c === 'ok' ? '✓' : AVIS_SVG(c === 'tall' ? '#FF3B30' : '#FF9F0A')}</span><span>${esc(t)}${mes || ''}</span></div>`).join('');
  pintaAvisosMapa(rt.avisos || []);
}
/* ---- Cotxe elèctric: amb quina bateria arribaràs i, si no hi arribes, on carregar ---- */
const autonomia = () => Math.min(1500, Math.max(50, +AJ.autonomia || 400));
function liniaBateria(rt) {
  const aut = autonomia(), km = rt.m / 1000, te = aut * AJ.bateria / 100, arriba = Math.round((te - km) / aut * 100);
  const sel = `<label class="sel-bat">${esc(T_('Bateria ara:'))} <select id="prev-bateria">${[100, 90, 80, 70, 60, 50, 40, 30, 20, 10]
    .map((v) => `<option value="${v}"${v === +AJ.bateria ? ' selected' : ''}>${v} %</option>`).join('')}</select></label>`;
  if (arriba >= 10) return ['ok', T_('Arribaràs amb un {p} % de bateria.', { p: arriba }), '🔋', sel];
  return ['tall', T_('No hi arribes amb la bateria: hauràs de carregar abans del km {k}. Durant la ruta et proposaré un carregador.',
    { k: Math.max(0, Math.round(te - aut * 0.1)) }), '🔋', sel];
}
$('#prev-extres').addEventListener('change', (e) => {
  if (e.target.id !== 'prev-bateria') return;
  AJ.bateria = +e.target.value; desaAj(); pintaExtres();
});
/** Durant la ruta: es descompten els km fets; si no s'hi arriba, es proposa un carregador dins el que queda de bateria. */
function bateriaNav(al) {
  if (nav.bat == null) return;
  if (nav.batRt !== nav.rt) { nav.batRt = nav.rt; nav.batAl = al; return; }
  if (al > nav.batAl) { nav.bat -= (al - nav.batAl) / 1000; nav.batAl = al; }
}
async function proposaCarrega(al, a) {
  const rt = nav.rt, aut = autonomia(), queda = Math.max(5, nav.bat - aut * 0.05);
  let l = null;
  try { l = await candidatsParada('carrega', rt, al, Math.max(8000, queda * 1000), () => !nav || nav.rt !== rt); } catch {}
  if (!nav || nav.rt !== rt) return;
  // El més lluny dels que hi arribes amb marge (així es carrega menys vegades); si no, el primer
  const bons = (l || []).filter((x) => x.al > al + 1000);
  const x = bons.filter((y) => y.al - al < queda * 850).pop() || bons[0];
  const pc = Math.max(0, Math.round(nav.bat / aut * 100));
  if (!x) {
    toast(T_('Bateria baixa (uns {k} km): busca on carregar.', { k: Math.round(nav.bat) }), 8000);
    diu(() => T_('Et queda poca bateria i no arribaràs a la destinació. Busca on carregar.'), 'radar');
    return;
  }
  const nom = x.nom || T_('Carregador'), dm = x.al - al;
  proposta({ titol: T_('No arribaràs amb la bateria ({p} %)', { p: pc }), nom, det: [x.nom ? T_('Carregador') : '', T_('a {d}', { d: NAV.distText(dm, LOC()) }), x.lloc || ''].filter(Boolean).join(' · '),
    si: T_('Para-hi'), fer: () => afegeixParada({ nom, lon: x.lon, lat: x.lat }) });
  diu(() => T_('Et queda un {p} per cent de bateria i no arribaràs a la destinació. Hi ha un carregador a {d}. Vols parar-hi?', { p: pc, d: NAV.distVeu(dm, T_, LOC()) }), 'radar');
}
function pintaAvisosMapa(l) {
  geoAvisos = { type: 'FeatureCollection', features: l.map((a) => ({ type: 'Feature', properties: { tall: !!a.tall }, geometry: { type: 'Point', coordinates: a.pts[0] } })) };
  map.getSource('avisos')?.setData(geoAvisos);
}
const caixa = (pts) => {
  let w = 180, s2 = 90, e = -180, n = -90;
  for (const p of pts) { w = Math.min(w, p[0]); e = Math.max(e, p[0]); s2 = Math.min(s2, p[1]); n = Math.max(n, p[1]); }
  return [w, s2, e, n];
};
map.on('click', 'alt', (e) => { const i = e.features?.[0]?.properties?.i; if (i != null && prev) tria(+i); });
// Mentre es condueix, el mapa no mostra botigues ni restaurants (com Apple Maps): només la ruta i els carrers.
function llocsMapa(si) { for (const id of ['lloc-punt', 'lloc-nom']) if (map.getLayer(id)) map.setLayoutProperty(id, 'visibility', si ? 'visible' : 'none'); }
function treuPrevMapa() {
  for (const m of bombRutes) m.remove(); bombRutes = [];
  geoAlt = buit; map.getSource('rutes-alt')?.setData(buit);
  treuLlocs();
}
function tancaPrev() {
  prev = null; $('#previsio').hidden = true; $('#passos').hidden = true; document.body.classList.remove('previsio-on');
  desti.remove(); pintaRuta(null); treuPrevMapa(); pintaAvisosMapa([]);
}
$('#b-tanca-prev').addEventListener('click', tancaPrev);
$('#x-peatges').addEventListener('click', () => { opc.peatges = !opc.peatges; $('#x-peatges').setAttribute('aria-pressed', String(opc.peatges)); recalculaPrev(); });
$('#x-autopistes').addEventListener('click', () => { opc.autopistes = !opc.autopistes; $('#x-autopistes').setAttribute('aria-pressed', String(opc.autopistes)); recalculaPrev(); });
$('#x-panorama').addEventListener('click', () => {
  opc.panorama = !opc.panorama; $('#x-panorama').setAttribute('aria-pressed', String(opc.panorama));
  if (opc.panorama) toast(T_('Ruta panoràmica: per carreteres secundàries i pels pobles, sense autopistes ni peatges.'), 4000);
  recalculaPrev();
});
$('#b-simula').addEventListener('click', () => comenca(true));

/* ------------------------- A prop de la destinació: restaurants, hotels, què veure (Photon) ------------------------- */
// Els llocs surten de les mateixes tessel·les del mapa (OpenFreeMap, capa «poi» d'OpenMapTiles): sense cap petició de més i
// també amb els mapes desats. Per llegir-los, el mapa ha d'haver carregat la zona de la destinació (zoom 14-15).
const CATS = {
  menjar: { radi: 1500, zoom: 15, classes: ['restaurant', 'fast_food', 'cafe', 'bar', 'beer'] },
  dormir: { radi: 3000, zoom: 14, classes: ['lodging'] },
  veure: { radi: 2500, zoom: 14, classes: ['attraction', 'museum', 'monument', 'castle', 'art_gallery', 'zoo', 'theme_park', 'viewpoint', 'archaeological_site', 'ruins'] },
  aparcar: { radi: 900, zoom: 16, classes: ['parking'], senseNom: 'Aparcament' },
};
const TIPUS = {
  restaurant: 'Restaurant', cafe: 'Cafeteria', fast_food: 'Menjar ràpid', bar: 'Bar', pub: 'Bar', beer: 'Bar', hotel: 'Hotel', guest_house: 'Casa d\'hostes',
  hostel: 'Alberg', motel: 'Motel', apartment: 'Apartaments', attraction: 'Lloc d\'interès', museum: 'Museu', viewpoint: 'Mirador',
  castle: 'Castell', monument: 'Monument', church: 'Església', ruins: 'Ruïnes', archaeological_site: 'Jaciment arqueològic',
  gallery: 'Galeria d\'art', art_gallery: 'Galeria d\'art', zoo: 'Zoo', theme_park: 'Parc temàtic', memorial: 'Memorial', arts_centre: 'Centre d\'art',
  parking: 'Aparcament', multi_storey: 'Aparcament cobert', underground: 'Aparcament soterrat', surface: 'Aparcament',
};
let marquesLlocs = [], catActiva = '';
function treuLlocs() { for (const m of marquesLlocs) m.remove(); marquesLlocs = []; $('#llocs').innerHTML = ''; catActiva = ''; }
const espera = (ms) => new Promise((r) => setTimeout(r, ms));
async function llocsAprop(cat, lloc) {
  const c = CATS[cat];
  // Sense «padding» aquí: MapLibre el guarda i el sumaria al de fitBounds de després (el mapa quedaria massa lluny).
  map.jumpTo({ center: [lloc.lon, lloc.lat], zoom: c.zoom, bearing: 0, pitch: 0, padding: { top: 0, bottom: 0, left: 0, right: 0 } });
  await Promise.race([new Promise((r) => map.once('idle', r)), espera(8000)]);
  const vistos = new Set(), out = [];
  for (const f of map.querySourceFeatures('omt', { sourceLayer: 'poi' })) {
    const p = f.properties || {};
    const nomL = p['name:' + I18N.llengua] || p['name:latin'] || p.name || (c.senseNom ? T_(c.senseNom) : '');
    if (!nomL || !c.classes.includes(p.class) || /bicycle|motorcycle/.test(p.subclass || '')) continue;
    const g = f.geometry; if (g.type !== 'Point') continue;
    const [lon, lat] = g.coordinates, clau = c.senseNom ? lon.toFixed(4) + lat.toFixed(4) : nomL.toLowerCase();
    if (vistos.has(clau)) continue;
    const d = NAV.dist([lloc.lon, lloc.lat], [lon, lat]);
    if (d > c.radi) continue;
    vistos.add(clau);
    if (p.subclass === 'plaque') continue;
    out.push({ nom: nomL, lon, lat, tipus: p.subclass || p.class, d, rank: p.rank || 99, lloc: '' });
  }
  // El més a prop primer. A «Què veure», els museus, monuments, castells i llocs d'interès van davant de ruïnes i miradors llunyans.
  const pes = (l) => cat === 'veure' && ['museum', 'attraction', 'monument', 'castle', 'art_gallery', 'zoo', 'theme_park'].includes(l.tipus) ? 0 : 1;
  out.sort((a, b) => pes(a) - pes(b) || a.d - b.d);
  return out.slice(0, 25);
}
document.querySelectorAll('.pestanya').forEach((b) => b.addEventListener('click', async () => {
  if (!prev) return;
  const cat = b.dataset.cat, lloc = prev.lloc;
  if (catActiva === cat) { treuLlocs(); b.setAttribute('aria-selected', 'false'); return; }
  treuLlocs(); catActiva = cat;
  document.querySelectorAll('.pestanya').forEach((x) => x.setAttribute('aria-selected', String(x === b)));
  $('#llocs').innerHTML = `<div class="buit">${esc(T_('Buscant…'))}</div>`;
  let llista;
  try { llista = await llocsAprop(cat, lloc); } catch { llista = null; }
  if (catActiva !== cat || prev?.lloc !== lloc) return;
  if (!llista) { $('#llocs').innerHTML = `<div class="buit">${esc(T_('No es pot cercar ara (sense connexió?).'))}</div>`; return; }
  if (!llista.length) { $('#llocs').innerHTML = `<div class="buit">${esc(T_('No n\'he trobat cap a prop.'))}</div>`; return; }
  $('#llocs').innerHTML = llista.map((l, i) => `<div class="lloc" data-i="${i}"><span class="poi-ic ${cat}"></span><div class="l-text"><b>${esc(l.nom)}</b><small>${esc(T_(TIPUS[l.tipus] || 'Lloc'))} · ${esc(T_('a {d} de la destinació', { d: NAV.distText(l.d, LOC()) }))}</small></div><button class="ves" data-i="${i}">${esc(T_('Ves-hi'))}</button></div>`).join('');
  marquesLlocs = llista.map((l, i) => {
    const el = document.createElement('div');
    el.className = `poi-ic poi-marca ${cat}`; el.title = l.nom;
    el.addEventListener('click', (e) => { e.stopPropagation(); marcaLloc(i); $('#llocs').children[i]?.scrollIntoView({ block: 'nearest', behavior: 'smooth' }); });
    return new maplibregl.Marker({ element: el }).setLngLat([l.lon, l.lat]).addTo(map);
  });
  const bb = new maplibregl.LngLatBounds([lloc.lon, lloc.lat], [lloc.lon, lloc.lat]);
  for (const l of llista) bb.extend([l.lon, l.lat]);
  map.setPadding({ top: 0, bottom: 0, left: 0, right: 0 });
  map.fitBounds(bb, { padding: paddingPanell(), duration: 600, maxZoom: 16 });
  $('#llocs').querySelectorAll('.lloc').forEach((el) => el.addEventListener('click', (e) => {
    const i = +el.dataset.i, l = llista[i];
    if (e.target.closest('.ves')) previsio({ lon: l.lon, lat: l.lat, nom: l.nom, lloc: T_(TIPUS[l.tipus] || 'Lloc') + (l.lloc ? ' · ' + l.lloc : '') });
    else { marcaLloc(i); map.easeTo({ center: [l.lon, l.lat], zoom: Math.max(map.getZoom(), 16), padding: paddingPanell(), duration: 500 }); }
  }));
}));
function marcaLloc(i) { marquesLlocs.forEach((m, j) => m.getElement().classList.toggle('actiu', i === j)); }
function paddingPanell() {
  return innerWidth >= 700 ? { top: 40, bottom: 40, left: ($('#previsio').offsetWidth || 380) + 50, right: 50 } : { top: 80, bottom: Math.round(innerHeight * 0.62) + 20, left: 40, right: 40 };
}

/* ---------------------------------------- Radars ---------------------------------------- */
let RADARS = [];
fetch('radars.json').then((r) => r.json()).then((j) => {
  RADARS = j.radars || [];
  geoRadars = { type: 'FeatureCollection', features: RADARS.map((r) => ({ type: 'Feature', geometry: { type: 'Point', coordinates: [r.lon, r.lat] }, properties: { t: r.t } })) };
  map.getSource('radars')?.setData(geoRadars);
}).catch(() => {});

/* -------------------------- Zones de baixes emissions (OpenStreetMap, eines/zbe.py) -------------------------- */
let ZBE = [];
fetch('zbe.json').then((r) => r.json()).then((j) => { ZBE = j.zones || []; if (prev) pintaExtres(); }).catch(() => {});

/* ------------------- Obres, talls i accidents: Servei Català de Trànsit i DGT (cada 10 min) ------------------- */
const URL_SCT = 'https://www.gencat.cat/transit/opendata/incidenciesGML.xml';
const URL_DGT = 'https://nap.dgt.es/datex2/v3/dgt/SituationPublication/datex2_v37.xml';
const CATALUNYA = [0.15, 40.5, 3.35, 42.9];   // la DGT no hi té les incidències: les dona el SCT
const AV = { sct: { l: [], t: 0, p: null }, dgt: { l: [], t: 0, p: null } };
// Els avisos es guarden al mòbil: sense connexió (o en obrir l'app sense cobertura) es fan servir els darrers baixats.
// Obres i talls duren dies: serveixen fins a 24 h. Retencions, accidents i obstacles canvien de pressa: només 1 h.
const VELLS_CURTS = ['retencio', 'accident', 'obstacle'];
for (const k of Object.keys(AV)) {
  try { const d = JSON.parse(localStorage.getItem('xm.av.' + k) || 'null'); if (d && Array.isArray(d.l)) { AV[k].l = d.l; AV[k].desat = d.t; } } catch {}
}
function vigents(f) {
  const edat = Date.now() - (f.t || f.desat || 0);
  if (edat > 24 * 3600000) return [];
  return edat > 3600000 ? f.l.filter((a) => !VELLS_CURTS.includes(a.tipus)) : f.l;
}
function carregaFont(k, url, llegeix, ms) {
  const f = AV[k];
  if (Date.now() - f.t < 10 * 60000) return Promise.resolve(f.l);
  if (!navigator.onLine) return Promise.resolve(vigents(f));
  f.p ||= text(url, ms).then((x) => {
    f.l = llegeix(x); f.t = Date.now();
    try { localStorage.setItem('xm.av.' + k, JSON.stringify({ t: f.t, l: f.l })); } catch {}
    return f.l;
  }).catch((e) => { console.warn('Avisos', k, e); return vigents(f); }).finally(() => { f.p = null; });
  return f.p;
}
/** Avisos de trànsit de la zona (bb = [w,s,e,n] de la ruta): el SCT si toca Catalunya i la DGT si en surt. */
async function carregaAvisos(bb) {
  const [w, s2, e, n] = bb, [cw, cs, ce, cn] = CATALUNYA;
  const toca = w < ce && e > cw && s2 < cn && n > cs, surt = w < cw || e > ce || s2 < cs || n > cn;
  const [a, b] = await Promise.all([toca ? carregaFont('sct', URL_SCT, DADES.sct, 30000) : [], surt ? carregaFont('dgt', URL_DGT, DADES.dgt, 60000) : []]);
  return [...a, ...b];
}
const TITOL_AVIS = { tall: 'Carretera tallada', carril: 'Carril tallat', obres: 'Obres', accident: 'Accident', retencio: 'Retenció', obstacle: 'Vehicle aturat o obstacle', meteo: 'Mal temps', altre: 'Incidència' };
const TITOL_GENT = { control: 'Control policial', accident: 'Accident', aturat: 'Cotxe aturat', objecte: 'Objecte a la calçada', embus: 'Embús', obra: 'Obres', perill: 'Perill a la carretera' };
const titolAvis = (a) => T_(a.gent ? TITOL_GENT[a.gent] : TITOL_AVIS[a.tipus] || 'Incidència');
const DESC_SCT = ['Calçada restringida', 'Calçada tallada', 'Circulació amb retencions', 'Circulació amb congestió', 'Circulació intensa', 'Calçada restringida. Desviaments', 'Calçada tallada. Desviaments', 'Boira'];
const descAvis = (a) => a.gent ? T_('Avisat per la gent fa {m} min', { m: Math.max(1, Math.round((Date.now() - a.t) / 60000)) }) + (a.conf ? ' · ✓' + a.conf : '')
  : (a.desc && DESC_SCT.includes(a.desc) ? T_(a.desc) : '');

/* -------------------- Avisos de la gent (com Waze), al servidor de Xoriguer: sense comptes; cada mòbil té un codi a l'atzar -------------------- */
const API_MAPES = localStorage.getItem('xm.apiProves') || 'https://api.xoriguer.dev/api/mapes';   // proves: el Worker local
const TIPUS_GENT = { control: 'altre', accident: 'accident', aturat: 'obstacle', objecte: 'obstacle', embus: 'retencio', obra: 'obres', perill: 'altre' };
function codiMobil() {
  let c = localStorage.getItem('xm.codi');
  if (!/^[0-9A-Z]{20}$/.test(c || '')) {
    const a = crypto.getRandomValues(new Uint8Array(20)), lt = '0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZ';
    c = [...a].map((x) => lt[x % 36]).join(''); localStorage.setItem('xm.codi', c);
  }
  return c;
}
const gentCau = { t: 0, bb: null, l: [] };
/** Avisos de la gent a menys de ~50 km (la caixa del servidor fa com a molt 1,5°). */
async function carregaGent(lon, lat) {
  if (!AJ.gent || !navigator.onLine) return gentCau.l;
  if (Date.now() - gentCau.t < 270000 && gentCau.bb && Math.abs(gentCau.bb[0] - lon) < 0.2 && Math.abs(gentCau.bb[1] - lat) < 0.2) return gentCau.l;
  try {
    const r = await json(`${API_MAPES}/avisos?bbox=${(lon - 0.7).toFixed(3)},${(lat - 0.5).toFixed(3)},${(lon + 0.7).toFixed(3)},${(lat + 0.5).toFixed(3)}`, {}, 10000);
    gentCau.l = (r.avisos || []).map((a) => ({ id: 'g' + a.id, idGent: a.id, gent: a.tipus, tipus: TIPUS_GENT[a.tipus] || 'altre', pts: [[a.lon, a.lat]],
      rumb: a.rumb, conf: a.conf, t: a.t, via: '' }));
    gentCau.t = Date.now(); gentCau.bb = [lon, lat];
  } catch (e) { console.warn('Avisos de la gent', e); }
  return gentCau.l;
}
async function informa(tipus) {
  $('#informa').hidden = true;
  const toast = COTXE ? (t) => window.XMCotxe.error(t) : mostraToast;   // al cotxe, el missatge d'Android Auto
  if (senseGps()) return;
  const p = posActual();
  if (nav?.simula) { toast(T_('A la simulació no s\'envia: és només una prova.'), 4000); return; }
  try {
    const r = await json(API_MAPES + '/avis', { method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ tipus, lat: +p.lat.toFixed(6), lon: +p.lon.toFixed(6), rumb: p.rumb != null ? Math.round(((p.rumb % 360) + 360) % 360) : undefined, codi: codiMobil() }) }, 10000);
    toast(r?.nou === false ? T_('Gràcies! Ja hi havia aquest avís i l\'has confirmat.') : T_('Gràcies! La gent que passi per aquí rebrà l\'avís.'), 4000);
    gentCau.t = 0; if (nav) actualitzaAvisos();
    return true;
  } catch (e) {
    toast(String(e?.message || e).includes('429') ? T_('Has enviat molts avisos: espera una estona.') : T_('No he pogut enviar l\'avís.'), 4000);
    return false;
  }
}
async function votaGent(a, hiEs) {
  $('#obra-avis').hidden = true;
  try { await json(`${API_MAPES}/avis/${encodeURIComponent(a.idGent)}/vot`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ codi: codiMobil(), hi_es: hiEs }) }, 10000); } catch {}
  toast(T_('Gràcies!'), 1500); gentCau.t = 0;
}
/** El menú és el mateix amb ruta (dins de la columna de l'esquerra) i sense (a sobre del mapa). */
function obreInforma() {
  const i = $('#informa');
  if (nav) $('.nav-esq').insertBefore(i, $('.nav-esq > .espai')); else $('#informa-fora').append(i);
  $('#b-errada').hidden = !nav; i.hidden = !i.hidden; if (!i.hidden) { i.scrollTop = 0; $('#toast').hidden = true; }
}
$('#b-informa').addEventListener('click', obreInforma);
$('#b-informa-fora').addEventListener('click', obreInforma);
map.on('click', () => { if (!nav) $('#informa').hidden = true; });
const senseGps = () => { if (nav || jo) return false; toast(T_('Encara no sé on ets: espera que el mòbil trobi el GPS.'), 4000); return true; };
/** El punt del carrer més proper a on som (per posar-hi un semàfor quan no hi ha ruta). null si no se sap. */
async function alCarrer(p) {
  const l = { lat: p.lat, lon: p.lon, ...(p.vel > 3 && p.rumb != null ? { heading: Math.round(((p.rumb % 360) + 360) % 360) } : {}) };
  try {
    const r = await valhalla('locate', { locations: [l], costing: 'auto', verbose: false }, [[p.lon, p.lat]], 8000);
    const v = ((r[0] && r[0].edges) || []).map((e) => [e.correlated_lon, e.correlated_lat]).filter((q) => q.every(isFinite))
      .map((q) => ({ q, d: NAV.dist(q, [p.lon, p.lat]) })).sort((a, b) => a.d - b.d)[0];
    return v && v.d < 35 ? v.q : null;
  } catch { return null; }
}
$('#b-tanca-informa').addEventListener('click', () => { $('#informa').hidden = true; });
$('#informa').addEventListener('click', (e) => {
  const b = e.target.closest('button[data-t], button[data-desa]');
  if (b?.dataset.t) informa(b.dataset.t); else if (b) desaAra(b.dataset.desa);
});
/* -------------------- «Indicació equivocada»: un toc conduint i es guarda què ha dit la veu i com és la ruta allà, per corregir-ho després.
   No s'envia enlloc (`xm.errades`): l'usuari ho desa en un fitxer des d'Ajustos. No hi va ni l'origen ni la destinació, només 1 km enrere i 1,5 endavant. -------------------- */
let dites = [];   // les últimes frases de la ruta, amb el punt on s'han dit
let ERRADES = []; try { const e = JSON.parse(localStorage.getItem('xm.errades') || '[]'); if (Array.isArray(e)) ERRADES = e.filter((x) => x && x.t); } catch {}
function apuntaDita(text) { const p = posActual(); dites = [...dites, { t: Date.now(), text, lon: p?.lon, lat: p?.lat, al: nav.pr ? Math.round(nav.pr.al) : null }].slice(-6); }
const desaErrades = () => { try { localStorage.setItem('xm.errades', JSON.stringify(ERRADES)); } catch {} pintaErrades(); };
function marcaErrada() {
  $('#informa').hidden = true;
  if (!nav) return;
  const p = posActual(), rt = nav.rt, al = nav.pr ? nav.pr.al : 0, ara = Date.now(), r5 = (x) => +(+x).toFixed(5);
  const e = {
    t: ara, versio: VERSIO, simula: !!nav.simula, lon: r5(p.lon), lat: r5(p.lat), rumb: Math.round(p.rumb || 0), kmh: Math.round((p.vel || 0) * 3.6), al: Math.round(al), fora: !!nav.fora,
    dites: dites.filter((d) => ara - d.t < 180000).map((d) => ({ ...d, t: Math.round((d.t - ara) / 1000), lon: r5(d.lon), lat: r5(d.lat) })),
    passos: rt.passos.filter((s) => s.ini > al - 1000 && s.ini < al + 1500).map((s) => ({ ini: Math.round(s.ini), tipus: s.tipus, mod: s.mod, sortida: s.sortida, mut: !!s.mut, nom: s.nom, ref: s.ref, loc: s.loc })),
    pts: rt.pts.filter((q, i) => rt.acum[i] > al - 1000 && rt.acum[i] < al + 1500).map((q) => [r5(q[0]), r5(q[1])]),
  };
  ERRADES = [...ERRADES, e].slice(-100); desaErrades();
  const d = e.dites[e.dites.length - 1];
  toastBoto(d ? T_('Marcada: «{f}»', { f: d.text }) : T_('Indicació marcada.'), T_('Desfés'), () => { ERRADES = ERRADES.filter((x) => x !== e); desaErrades(); });
}
function pintaErrades() {
  $('#errades').hidden = !ERRADES.length;
  $('#errades-llista').innerHTML = [...ERRADES].reverse().map((e) => {
    const d = (e.dites || [])[(e.dites || []).length - 1], pas = (e.passos || []).filter((s) => s.ini <= e.al).pop(), via = pas && (pas.nom || pas.ref);
    return `<div>${esc(d ? d.text : T_('No havia dit res'))}<small>${esc(new Date(e.t).toLocaleString(LOC(), { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }))}${via ? ' · ' + esc(via) : ''}</small></div>`;
  }).join('');
}
$('#b-errada').addEventListener('click', marcaErrada);
$('#b-errades-desa').addEventListener('click', async () => {
  const d = new Date(), nom = `Mapes-indicacions-${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}.json`, txt = $('#errades-txt');
  try { if (await desaText(nom, JSON.stringify({ app: 'xoriguer-mapes', errades: ERRADES }, null, 1))) txt.textContent = T_('Fitxer desat: {n}', { n: nom }); else return; }
  catch { txt.textContent = T_('No s\'ha pogut desar el fitxer.'); }
  txt.hidden = false;
});
$('#b-errades-esborra').addEventListener('click', () => { if (confirm(T_('Vols esborrar totes les indicacions marcades?'))) { ERRADES = []; $('#errades-txt').hidden = true; desaErrades(); } });
setTimeout(pintaErrades, 0);
/* -------------------- «Desa aquest lloc», conduint i amb un sol toc: preferit, punt d'interès o semàfor. Es queda al mòbil. -------------------- */
const desaSems = () => { localStorage.setItem('xm.semafors', JSON.stringify(SEMS)); pintaMeus(); for (const rt of new Set([nav?.rt, prev?.rt])) if (rt) posaSemafors(rt).catch(() => {}); };
async function desaAra(que) {
  $('#informa').hidden = true;
  if (senseGps()) return;
  if (nav?.simula) { toast(T_('A la simulació no es desa: és només una prova.'), 4000); return; }
  // El punt de la ruta on som, no la lectura del GPS: aquesta cau sovint uns metres fora del carrer
  const pr = nav?.pr && nav.pr.d < 30 && !nav.fora ? nav.pr : null;
  if (que === 'semafor') {
    const q = pr ? pr.pt : await alCarrer(posActual());
    if (!q) { toast(T_('Ara no et puc situar al carrer: torna-ho a provar.'), 4000); return; }
    if ((pr && (nav?.rt.semafors || []).some((a) => Math.abs(a - pr.al) < 30)) || SEMS.some((x) => NAV.dist(x, q) < 25) || NAV.aProp(await semaforsOSM(), q, 25)) { toast(T_('Aquí ja hi ha un semàfor.'), 4000); return; }
    const s = [+q[0].toFixed(6), +q[1].toFixed(6)];
    SEMS = [...SEMS, s].slice(-500); desaSems();
    toastBoto(T_('Semàfor afegit al mapa.'), T_('Desfés'), () => treuSemafor(s));
    return;
  }
  const p = posActual(), cur = pr ? nav.rt.passos[NAV.pasActual(nav.rt, pr.al)] : null;
  const via = (cur?.nom || '').split(';')[0].trim() || (cur?.ref || '').split(';')[0];
  const l = { ...net({ nom: via || T_('Punt del mapa'), lon: pr ? pr.pt[0] : p.lon, lat: pr ? pr.pt[1] : p.lat }), cat: que === 'interes' ? 'interes' : 'lloc' };
  if (desatDe(l)) { toast(T_('Aquest lloc ja el tens desat.'), 4000); return; }
  LLOCS.pref.unshift(l); desaLlocs();
  // El poble (i el nom, si no sabem el carrer) ve d'internet: ja és desat, i si triga més de 2,5 s es diu sense
  const nom = nomLloc(l.lon, l.lat).then((r) => { if (!LLOCS.pref.includes(l)) return; if (!via) l.nom = r.nom; l.lloc = r.lloc; desaLlocs(); }).catch(() => {});
  if (!via) await Promise.race([nom, new Promise((r) => setTimeout(r, 2500))]);
  toastBoto(que === 'interes' ? T_('Punt d\'interès desat: {n}', { n: l.nom }) : T_('Desat als preferits: {n}', { n: l.nom }), T_('Desfés'),
    () => { LLOCS.pref = LLOCS.pref.filter((x) => x !== l); desaLlocs(); });
}
function treuSemafor(s) { SEMS = SEMS.filter((x) => x !== s); desaSems(); }
// Tocar-los al mapa: un semàfor propi es pot treure; un punt d'interès obre la ruta cap allà (i, amb ★, se'n canvia el nom i el tipus)
map.on('click', (e) => {
  const { x, y } = e.point, capesM = ['meus-sem', 'meus-poi'].filter((l) => map.getLayer(l));
  const f = capesM.length && map.queryRenderedFeatures([[x - 14, y - 14], [x + 14, y + 14]], { layers: capesM })[0]?.properties;
  if (!f) return;
  if (f.t === 'sem') { const s = SEMS[f.i]; if (s) toastBoto(T_('Aquest semàfor l\'has afegit tu.'), T_('Treu-lo'), () => treuSemafor(s)); return; }
  const l = LLOCS.pref[f.i];
  if (l && !nav && !prev) previsio({ lon: l.lon, lat: l.lat, nom: l.nom, lloc: l.lloc || '' });
});

/* -------------------------------- Llocs desats: Casa, Feina, preferits i recents -------------------------------- */
const CATS_DESA = {
  lloc: ['📍', 'Lloc', '#FF3B30'], gasolinera: ['⛽', 'Gasolinera', '#34C759'], restaurant: ['🍴', 'Restaurant', '#FF9500'], botiga: ['🛒', 'Botiga', '#FFCC00'],
  edifici: ['🏢', 'Edifici', '#8E8E93'], aparcament: ['🅿', 'Aparcament', '#0A7AFF'], escola: ['🎓', 'Escola', '#AF52DE'], salut: ['✚', 'Salut', '#FF2D55'],
  interes: ['📌', 'Punt d\'interès', '#00A3A3'], mirador: ['🏞️', 'Mirador', '#32ADE6'], font: ['💧', 'Font d\'aigua', '#0A7AFF'],
  esport: ['⚽', 'Esport', '#30B0C7'], amics: ['👥', 'Família i amics', '#5856D6'], altres: ['★', 'Altres', '#A2845E'],
};
const CATS_MAPA = ['interes', 'mirador', 'font', 'aparcament'];   // aquests surten sempre al mapa
let LLOCS = { casa: null, feina: null, pref: [], rec: [] };
try { LLOCS = { ...LLOCS, ...JSON.parse(localStorage.getItem('xm.llocs') || '{}') }; } catch {}
const desaLlocs = () => { localStorage.setItem('xm.llocs', JSON.stringify(LLOCS)); accesCasa(); pintaMeus(); };
/** Accés directe «Porta'm a casa» en mantenir premuda la icona de Mapes. */
function accesCasa() {
  if (!NATIU) return;
  const c = LLOCS.casa;
  NP.nav.accesCasa(c ? { lat: c.lat, lon: c.lon, curt: T_('Casa'), llarg: T_('Porta\'m a casa') } : {}).catch(() => {});
}
const mateix = (a, b) => a && b && NAV.dist([a.lon, a.lat], [b.lon, b.lat]) < 30;
const net = (l) => ({ nom: l.nom, lloc: l.lloc || '', lon: +(+l.lon).toFixed(6), lat: +(+l.lat).toFixed(6) });
// Mateix lloc: a menys de 30 m, o amb el mateix nom i zona (dos cercadors poden donar el mateix portal a llocs una mica diferents)
const igual = (a, b) => mateix(a, b) || (a && b && a.nom === b.nom && (a.lloc || '') === (b.lloc || ''));
LLOCS.rec = LLOCS.rec.filter((x, i, v) => v.findIndex((y) => igual(x, y)) === i);
function afegeixRecent(l) {
  LLOCS.rec = [net(l), ...LLOCS.rec.filter((x) => !igual(x, l))].slice(0, 10);
  desaLlocs();
}
function desatDe(l) {
  if (mateix(LLOCS.casa, l)) return { on: 'casa' };
  if (mateix(LLOCS.feina, l)) return { on: 'feina' };
  const i = LLOCS.pref.findIndex((x) => mateix(x, l));
  return i >= 0 ? { on: 'pref', i } : null;
}
const iconaCat = (cat) => { const c = CATS_DESA[cat] || CATS_DESA.lloc; return `<span class="cat-ic" style="background:${c[2]}">${c[0]}</span>`; };
function pintaDesats() {
  const box = $('#desats'), fila = (l, ic, k) => `<div class="desat" data-k="${k}">${ic}<div class="d-text"><b>${esc(l.nom)}</b>${l.lloc ? `<small>${esc(l.lloc)}</small>` : ''}</div>${k.startsWith('p') ? `<button class="d-mes" data-k="${k}" aria-label="${esc(T_('Opcions'))}">⋯</button>` : ''}</div>`;
  let h = `<div class="desats-cap"><button class="xip-gran" data-k="casa">${'🏠'}<span>${esc(LLOCS.casa ? T_('Casa') : T_('Afegeix Casa'))}</span></button>`
    + `<button class="xip-gran" data-k="feina">${'💼'}<span>${esc(LLOCS.feina ? T_('Feina') : T_('Afegeix Feina'))}</span></button></div>`;
  if (AJ.aparca && APARCAT && Date.now() - APARCAT.t < 3 * 86400000)
    h += `<div class="desat" data-k="aparcat"><span class="cat-ic" style="background:#0A7AFF">P</span><div class="d-text"><b>${esc(T_('Cotxe aparcat'))}</b><small>${esc(textAparcat())}</small></div></div>`;
  else if (AJ.aparca && jo) h += `<div class="desat" data-k="aparca-ara"><span class="cat-ic" style="background:#8E8E93">P</span><div class="d-text"><b>${esc(T_('Desa on he aparcat'))}</b><small>${esc(T_('El teu lloc d\'ara'))}</small></div></div>`;
  if (LLOCS.pref.length) h += `<div class="d-titol">${esc(T_('Preferits'))}</div>` + LLOCS.pref.map((l, i) => fila(l, iconaCat(l.cat), 'p' + i)).join('');
  if (LLOCS.rec.length) h += `<div class="d-titol">${esc(T_('Recents'))}<button class="d-esborra">${esc(T_('Esborra'))}</button></div>` + LLOCS.rec.map((l, i) => fila(l, '<span class="cat-ic rec">🕘</span>', 'r' + i)).join('');
  box.innerHTML = h;
  box.querySelectorAll('[data-k]').forEach((el) => el.addEventListener('click', (e) => {
    e.stopPropagation();
    const k = el.dataset.k;
    if (el.classList.contains('d-mes')) { opcionsPref(+k.slice(1)); return; }
    if (k === 'aparcat') { mostraAparcat(); return; }
    if (k === 'aparca-ara') { amagaDesats(); $('#cerca').blur(); desaAparcat(jo.lon, jo.lat, 'ma'); mostraAparcat(); return; }
    const l = k === 'casa' ? LLOCS.casa : k === 'feina' ? LLOCS.feina : k[0] === 'p' ? LLOCS.pref[+k.slice(1)] : LLOCS.rec[+k.slice(1)];
    if (!l) { toast(T_('Busca l\'adreça i, a la ruta, toca ☆ per desar-la com a {q}.', { q: T_(k === 'casa' ? 'Casa' : 'Feina') }), 5000); return; }
    amagaDesats(); $('#cerca').blur(); previsio(l);
  }));
  box.querySelector('.d-esborra')?.addEventListener('click', (e) => { e.stopPropagation(); LLOCS.rec = []; desaLlocs(); pintaDesats(); });
}
function opcionsPref(i) {
  const l = LLOCS.pref[i]; if (!l) return;
  const nou = prompt(T_('Nom del preferit (deixa-ho buit per treure\'l):'), l.nom);
  if (nou === null) return;
  if (!nou.trim()) LLOCS.pref.splice(i, 1); else l.nom = nou.trim().slice(0, 60);
  desaLlocs(); pintaDesats();
}
function mostraDesats() { if (document.body.classList.contains('explora') && !prev && !$('#cerca').value.trim()) { pintaDesats(); $('#desats').hidden = false; $('#cerca-res').hidden = true; } }
function amagaDesats() { $('#desats').hidden = true; }
$('#cerca').addEventListener('focus', mostraDesats);
$('#cerca').addEventListener('input', () => { if ($('#cerca').value.trim()) amagaDesats(); else mostraDesats(); });
map.on('click', amagaDesats);
$('#desats').addEventListener('mousedown', (e) => e.preventDefault());   // que no es perdi el focus abans del clic

/* Desar el lloc de la previsió (☆): Casa, Feina o preferit amb una categoria */
function pintaDesa() { const d = prev && desatDe(prev.lloc); $('#b-desa').textContent = d ? '★' : '☆'; $('#b-desa').classList.toggle('desat', !!d); }
$('#b-desa').addEventListener('click', () => {
  if (!prev) return;
  const d = desatDe(prev.lloc);
  $('#desa-nom').value = d?.on === 'pref' ? LLOCS.pref[d.i].nom : prev.lloc.nom;
  $('#desa-tipus').value = d ? (d.on === 'pref' ? LLOCS.pref[d.i].cat || 'lloc' : d.on) : 'lloc';
  $('#desa-treu').hidden = !d;
  $('#desa-full').hidden = false;
});
$('#desa-tipus').innerHTML = `<option value="casa">🏠 ${esc(T_('Casa'))}</option><option value="feina">💼 ${esc(T_('Feina'))}</option>`
  + Object.entries(CATS_DESA).map(([k, c]) => `<option value="${k}">${c[0]} ${esc(T_(c[1]))}</option>`).join('');
function treuDesat(l) {
  if (mateix(LLOCS.casa, l)) LLOCS.casa = null;
  if (mateix(LLOCS.feina, l)) LLOCS.feina = null;
  LLOCS.pref = LLOCS.pref.filter((x) => !mateix(x, l));
}
$('#desa-ok').addEventListener('click', () => {
  if (!prev) return;
  const l = { ...net(prev.lloc), nom: $('#desa-nom').value.trim().slice(0, 60) || prev.lloc.nom }, t = $('#desa-tipus').value;
  treuDesat(prev.lloc);
  if (t === 'casa' || t === 'feina') LLOCS[t] = l; else LLOCS.pref.unshift({ ...l, cat: t });
  desaLlocs(); $('#desa-full').hidden = true; pintaDesa();
  toast(T_('Desat: {n}', { n: t === 'casa' ? T_('Casa') : t === 'feina' ? T_('Feina') : l.nom }));
});
$('#desa-treu').addEventListener('click', () => { if (prev) { treuDesat(prev.lloc); desaLlocs(); pintaDesa(); } $('#desa-full').hidden = true; });
$('#desa-no').addEventListener('click', () => { $('#desa-full').hidden = true; });

/* ---------------------------------------- Navegació ---------------------------------------- */
let nav = null;    // { rt, pr, dits:Set, idx, fora, radars, radarsDits:Set, tram, recalc, arribat }
let sim = null;    // { al, mult, timer }
let wake = null;

async function comenca(simula) { $('#reprendre').hidden = true; $('#informa').hidden = true;
  if (!prev?.rt) return;
  const rt = prev.rt;
  if (!simula) registraViatge(prev.lloc, jo ? [jo.lon, jo.lat] : rt.pts[0]);
  tancaProposta(); apagaXip();
  nav = { rt, lloc: prev.lloc, pr: null, dits: new Set(), idx: -1, fora: 0, radars: AJ.radars ? NAV.radarsRuta(rt, RADARS) : [], radarsDits: new Set(), tram: null, recalc: 0, arribat: false, simula,
    avisos: rt.avisos || [], avisosDits: new Set(), zones: NAV.zonesRuta(rt, ZBE), zonesDits: new Set(), exclou: (prev.exclou || []).slice(), parada: null,
    ultimFix: 0, alFix: 0, velFix: 0, tunel: false, directe: null, directeT: 0,
    meteo: rt.meteo || [], meteoDits: new Set(),
    t0: Date.now(), condZero: 0, aturatDes: 0, descansDit: false, aparcaDit: false, aPeu: null,
    bat: AJ.combustible === 'electric' ? autonomia() * AJ.bateria / 100 : null, batRt: null, batAl: 0, carregaDit: false };
  pintaAvisosMapa(nav.avisos);
  if (nav.radars.some((r) => r.t === 'tram')) console.info('Trams a la ruta:', nav.radars.filter((r) => r.t === 'tram').map((r) => r.id + (r.fiTram ? ' (final)' : ' (inici)') + ' a ' + Math.round(r.al) + ' m').join(', '));
  $('#previsio').hidden = true; document.body.classList.remove('previsio-on', 'explora'); document.body.classList.add('nav');
  setTimeout(() => paraula(true), 3000);
  missatges(true);
  treuPrevMapa(); pintaRuta(rt); llocsMapa(false);
  document.querySelectorAll('.maplibregl-ctrl-attrib.maplibregl-compact-show').forEach((e) => e.classList.remove('maplibregl-compact-show'));   // el crèdit, plegat a la «i»
  $('#nav').hidden = false; $('#b-sim-vel').hidden = !simula; $('#menu-nav').hidden = true; $('#b-menu').classList.remove('obert');
  seguint = true; vistaGeneral = false; $('#b-centra').hidden = true;
  cotxe.setLngLat(rt.pts[0]).addTo(map);
  Object.assign(anima, { obj: null, al: null, pt: null, rumb: null, zoom: null, pad: null, seguia: false });
  try { wake = await navigator.wakeLock?.request('screen'); } catch {}
  if (NATIU) { NP.awake.keepAwake().catch(() => {}); NP.nav.pip({ actiu: true }).catch(() => {}); if (AJ.neural !== false) NP.neural.prepara({ idioma: idVeu() }).catch(() => {}); if (!simula) { gpsNatiu(true); configAparcat(true); } }
  // Com Apple Maps: en començar sempre diu cap on anar i, si el primer gir és a prop, «i després…» (també aturat)
  const i1 = NAV.seguent(rt, 0, true), p1 = rt.passos[i1];
  if (p1 && p1.ini < 400) for (const q of ['aprop', 'lluny', 'avisat']) nav.dits.add(i1 + ':' + q);   // ja es diu amb «i després...»
  if (p1 && p1.ini < 80) nav.dits.add(i1 + ':ara');
  diu(() => NAV.inici(rt, T_));
  if (simula) { sim = { al: 0, mult: 1, timer: setInterval(pasSim, 200) }; $('#b-sim-vel').textContent = '×1'; }
  else if (jo) posicio(jo);
  else posicio({ lon: rt.pts[0][0], lat: rt.pts[0][1], vel: 0, rumb: NAV.rumb(rt.pts[0], rt.pts[1]) });
  limits(rt);
  setTimeout(() => precarregaRuta(rt), 4000);   // primer el mapa d'on ets, després la resta de la ruta
  actualitzaAvisos();
  desaEnCurs();
}
/* Ruta en curs: si l'app es tanca o el mòbil es reinicia a mitja ruta, en tornar-la a obrir es pot continuar. */
function desaEnCurs() {
  if (!nav || nav.simula) return;
  try { localStorage.setItem('xm.enCurs', JSON.stringify({ lloc: net(nav.lloc), parada: nav.parada, mes: nav.mes || [], t: Date.now() })); } catch {}
}
function acaba() {
  modeTunel(false);
  anima.obj = null; anima.al = null; anima.seguia = false;
  localStorage.removeItem('xm.enCurs');
  tancaProposta(); senyalMeteo('');
  paraula(false); setTimeout(() => paraula(true), 1500); microGran(false);
  missatges(false);
  if (sim) { clearInterval(sim.timer); sim = null; }
  if (nav?.directe) json(API_DIRECTE + '/tanca', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ id: nav.directe.id, clau: nav.directe.clau, esborra: true }) }, 10000).catch(() => {});
  nav = null;
  marcaParada.remove(); while (marquesMes.length) marquesMes.pop().remove(); pintaAvisosMapa([]); tancaParades(); $('#informa').hidden = true; $('#obra-avis').hidden = true; $('#pas-avis').hidden = true; $('#b-treu-parada').hidden = true;
  try { wake?.release(); } catch {} wake = null;
  if (NATIU) { NP.awake.allowSleep().catch(() => {}); gpsNatiu(false); NP.nav.pip({ actiu: false }).catch(() => {}); NP.nav.tanca().catch(() => {}); notiGir.clau = ''; notiGir.idIcona = -1; }
  try { speechSynthesis.cancel(); } catch {}
  $('#nav').hidden = true; $('#passos').hidden = true; $('#via-actual').hidden = true; document.body.classList.remove('nav'); document.body.classList.add('explora');
  desti.remove(); bombolla.remove(); pintaRuta(null); segueixLliure = true; elCotxe.classList.remove('quiet'); treuPrevMapa(); prev = null; llocsMapa(true);
  map.setPadding({ top: 0, bottom: 0, left: 0, right: 0 });
  map.easeTo({ pitch: 0, bearing: 0, zoom: 13, duration: 600 });
  estatCotxeBuit();
}
$('#b-acaba').addEventListener('click', acaba);
$('#b-fi').addEventListener('click', () => {   // un toc sense voler no fa perdre la ruta: 6 s per desfer-ho
  const n = nav; if (!n) return;
  const { lloc, simula } = n, par = [n.parada, ...(n.mes || [])].filter(Boolean);
  acaba();
  if (simula || !lloc) return;
  const b = $('#desfes'); b.hidden = false; b.textContent = '↩ ' + T_('Reprèn la ruta'); clearTimeout(desfesT); desfesT = setTimeout(() => { b.hidden = true; }, 6000);
  b.onclick = async () => { b.hidden = true; if (nav) return; if (!(await vesDirecte(lloc))) return; if (nav && par.length) { nav.parada = par[0]; nav.mes = par.slice(1); pintaParades(); desaEnCurs(); recalcula(posActual(), true, ''); } };
});
let desfesT = 0;
// Menú de la ruta (la fletxa de la targeta d'arribada, com CarPlay)
$('#b-menu').addEventListener('click', () => { const m = $('#menu-nav'); m.hidden = !m.hidden; $('#b-menu').classList.toggle('obert', !m.hidden); menuObert(); });
// Amb el menú obert, el nom del carrer i els botons de la dreta s'amaguen (no el tapen)
const menuObert = () => document.body.classList.toggle('menu-obert', !$('#menu-nav').hidden);
new MutationObserver(menuObert).observe($('#menu-nav'), { attributes: true, attributeFilter: ['hidden'] });
$('#b-casa-nav').addEventListener('click', () => {
  $('#menu-nav').hidden = true; $('#b-menu').classList.remove('obert');
  if (!LLOCS.casa) { toast(T_('Encara no has desat {n}.', { n: T_('Casa') }), 4000); return; }
  if (nav?.lloc && mateix(nav.lloc, LLOCS.casa)) { toast(T_('Ja vas cap a casa.'), 3000); return; }
  const aqui = posActual();
  if (aqui && NAV.dist([aqui.lon, aqui.lat], [LLOCS.casa.lon, LLOCS.casa.lat]) < 150) { toast(T_('Ja ets a casa.'), 3000); return; }
  vesDirecte(LLOCS.casa);
});
/* Apagar i encendre la veu: botó de l'altaveu a la dreta (com Apple Maps) i també al menú de la ruta. Es recorda. */
const ICONA_VEU = '<svg viewBox="0 0 24 24"><path d="M4 9h4l5-4v14l-5-4H4z" fill="currentColor"/><path d="M16 8.5a5 5 0 0 1 0 7M18.5 6a8.5 8.5 0 0 1 0 12" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"/></svg>';
const ICONA_MUT = '<svg viewBox="0 0 24 24"><path d="M4 9h4l5-4v14l-5-4H4z" fill="currentColor"/><path d="M16 9.5l5 5M21 9.5l-5 5" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"/></svg>';
/** Callada: amb l'altaveu tancat o amb «Què diu: Res» als ajustos (l'altaveu ho ha de mostrar igual). */
const callada = () => silenci || AJ.parla === 'res';
function pintaVeu() {
  const m = callada();
  $('#b-veu').innerHTML = m ? ICONA_MUT : ICONA_VEU;
  $('#b-veu').classList.toggle('mut', m);
  $('#b-veu').setAttribute('aria-pressed', String(m));
  $('#b-veu').setAttribute('aria-label', m ? T_('Activa la veu') : T_('Silencia la veu'));
  $('#b-silenci').textContent = m ? T_('Activa la veu') : T_('Silencia la veu');
}
function callaAra() {
  try { speechSynthesis.cancel(); } catch {}
  if (NATIU) NP.veu.calla().catch(() => {});   // VeuRadarPlugin.calla (propi de Mapes)
}
function canviaVeu() {
  if (callada()) {
    silenci = false;
    if (AJ.parla === 'res') { AJ.parla = 'tot'; $('#a-parla').value = 'tot'; }
  } else silenci = true;
  AJ.silenci = silenci; desaAj(); pintaVeu();
  if (silenci) callaAra(); else toast(T_('Veu activada'));
}
$('#b-veu').addEventListener('click', canviaVeu);
$('#b-ajustos-nav').addEventListener('click', () => { $('#menu-nav').hidden = true; $('#b-menu').classList.remove('obert'); $('#b-ajustos').click(); });
$('#b-silenci').addEventListener('click', () => { canviaVeu(); $('#menu-nav').hidden = true; $('#b-menu').classList.remove('obert'); });
pintaVeu();
$('#b-general').addEventListener('click', () => {
  if (!nav) return;
  seguint = false; vistaGeneral = true; clearTimeout(tornaT); $('#b-centra').hidden = false; $('#menu-nav').hidden = true; $('#b-menu').classList.remove('obert');
  const b = new maplibregl.LngLatBounds(); for (const p of nav.rt.pts) b.extend(p);
  map.fitBounds(b, { padding: { top: 60, bottom: 60, left: innerWidth > 640 ? 440 : 40, right: 90 }, bearing: 0, pitch: 0, duration: 700 });
});
/* -------------------- Indicacions: tots els girs de la ruta (com Apple Maps) -------------------- */
function textPas(p, rt) {
  if (p.tipus === 'arrive') return p.parada ? (nav?.parada?.nom || T_('Parada')) : ((nav || prev)?.lloc?.nom || '');
  const r = (p.dest.refs[0] || (p.ref || '').split(';')[0] || '');
  if (p.dest.llocs.length) return (r ? r + ' · ' : '') + T_('En direcció a {lloc}', { lloc: p.dest.llocs.slice(0, 2).join(', ') });
  return (r ? r + ' · ' : '') + (nomNet(p.nom, r) || '');
}
function obrePassos() {
  const rt = nav?.rt || prev?.rt;
  if (!rt) return;
  const ara = nav ? (nav.idx ?? 0) + 1 : -1;
  const files = [];
  rt.passos.forEach((p, i) => {
    if (i === 0 || p.mut) return;
    const ant = rt.passos.slice(0, i).reverse().find((x) => !x.mut) || rt.passos[0];
    const d = NAV.distText(Math.max(0, p.ini - ant.ini), LOC());
    const cls = nav && i < ara ? ' fet' : i === ara ? ' ara' : '';
    files.push(`<button class="pas${cls}" data-i="${i}"><span class="pas-ic">${iconaPas(p, BLAU_FLETXA)}</span><span class="pas-txt">`
      + `<span class="pas-dist">${esc(d)} · ${esc(NAV.accio(p, T_))}</span><span class="pas-cap">${esc(textPas(p, rt))}</span></span></button>`);
  });
  const a = NAV.arribada(rt, nav ? nav.pr?.al || 0 : 0);
  $('#passos-sub').textContent = T_('{n} girs', { n: files.length }) + ' · ' + NAV.distText(a.m, LOC()) + ' · ' + Math.round(a.s / 60) + ' min';
  $('#passos-llista').innerHTML = files.join('');
  $('#passos').hidden = false;
  if (!nav) $('#previsio').hidden = true;
  $('#menu-nav').hidden = true; $('#b-menu').classList.remove('obert');
  $('#passos-llista .ara')?.scrollIntoView({ block: 'center' });
}
$('#b-passos').addEventListener('click', obrePassos);
$('#b-passos-prev').addEventListener('click', obrePassos);
/* Obre fora de Mapes el telèfon, la web del lloc o Booking (a l'app que toca o al navegador). */
function obreExtern(url) {
  if (NATIU) location.href = url;   // Capacitor obre les adreces externes amb l'app que toca
  else window.open(url, '_blank', 'noopener');
}

const tancaPassos = () => { $('#passos').hidden = true; if (prev && !nav) $('#previsio').hidden = false; };
$('#b-tanca-passos').addEventListener('click', tancaPassos);
$('#passos-llista').addEventListener('click', (e) => {
  const b = e.target.closest('.pas'); if (!b) return;
  const rt = nav?.rt || prev?.rt, p = rt?.passos[+b.dataset.i];
  if (!p?.loc) return;
  tancaPassos();
  if (nav) { seguint = false; vistaGeneral = true; clearTimeout(tornaT); $('#b-centra').hidden = false; }
  map.flyTo({ center: p.loc, zoom: 17, pitch: 0, bearing: 0, duration: 900 });
});
$('#b-centra').addEventListener('click', () => { seguint = true; vistaGeneral = false; clearTimeout(tornaT); $('#b-centra').hidden = true; });
let tornaT;
function deixaDeSeguir() {
  seguint = false; $('#b-centra').hidden = false;
  clearTimeout(tornaT);
  // al cap de 8 s sense tocar el mapa, la càmera torna al cotxe (si no s'ha triat «Vista general»)
  tornaT = setTimeout(() => { if (nav && !seguint && !vistaGeneral) { seguint = true; $('#b-centra').hidden = true; } }, 8000);
}
let vistaGeneral = false;
for (const ev of ['dragstart', 'rotatestart', 'pitchstart']) map.on(ev, (e) => { if (nav && e.originalEvent) deixaDeSeguir(); });
map.on('zoomstart', (e) => { if (nav && e.originalEvent) deixaDeSeguir(); });
$('#b-sim-vel').addEventListener('click', () => { if (!sim) return; sim.mult = sim.mult >= 8 ? 1 : sim.mult * 2; $('#b-sim-vel').textContent = '×' + sim.mult; });

/* -------------------- Parada a mig camí: gasolineres (amb preu), carregadors, àrees de descans i cafès al llarg de la ruta -------------------- */
const URL_CARB = 'https://energia.serviciosmin.gob.es/ServiciosRESTCarburantes/PreciosCarburantes/EstacionesTerrestres/FiltroProvincia/';
let PROVINCIES = null;
const gasMem = {};
/** Gasolineres d'una província (es desen 3 h: el Ministeri actualitza els preus cada mitja hora però canvien poc). */
async function gasProvincia(id) {
  const k = 'xm.gas.' + id, ara = Date.now();
  if (gasMem[id] && ara - gasMem[id].t < 3 * 3600e3) return gasMem[id].l;
  try { const c = JSON.parse(localStorage.getItem(k) || 'null'); if (c && ara - c.t < 3 * 3600e3) { gasMem[id] = c; return c.l; } } catch {}
  const l = DADES.gasolineres(await json(URL_CARB + id, { headers: { Accept: 'application/json' } }, 30000));
  gasMem[id] = { t: ara, l };
  try { localStorage.setItem(k, JSON.stringify(gasMem[id])); } catch {}
  return l;
}
async function gasolineresZona(bb) {
  PROVINCIES ||= await (await fetch('provincies.json')).json();
  const ids = Object.entries(PROVINCIES).filter(([, b]) => b[0] < bb[2] && b[2] > bb[0] && b[1] < bb[3] && b[3] > bb[1]).map(([k]) => k).slice(0, 5);
  const ll = await Promise.all(ids.map((id) => gasProvincia(id).catch(() => [])));
  return ll.flat();
}
/** Llocs d'OpenStreetMap (Nominatim) al llarg de la ruta: trossos de ~12 km, 1 petició per segon (normes de Nominatim). */
async function nominatimRuta(amenities, pts, cancel) {
  const out = [], vistos = new Set();
  for (let i = 0; i < pts.length - 1; i += 24) {
    const [w, s2, e, n] = caixa(pts.slice(i, i + 25)), mg = 0.012;
    for (const am of amenities) {
      if (cancel()) return out;
      const vb = [w - mg, n + mg, e + mg, s2 - mg].map((x) => x.toFixed(4)).join(',');
      try {
        for (const r of await json(`https://nominatim.openstreetmap.org/search?amenity=${am}&viewbox=${vb}&bounded=1&limit=40&format=jsonv2&accept-language=${I18N.llengua}`, {}, 12000)) {
          if (vistos.has(r.osm_id)) continue;
          vistos.add(r.osm_id);
          out.push({ nom: r.name || '', lon: +r.lon, lat: +r.lat, lloc: (r.display_name || '').split(',').slice(1, 3).join(',').trim(), tipus: r.type });
        }
      } catch {}
      await espera(1100);
    }
  }
  return out;
}
const CAT_PARADA = {
  gas: { nom: 'Gasolinera', fins: 80000, desvi: 2000 },
  carrega: { nom: 'Carregador', fins: 50000, desvi: 1500, amenity: ['charging_station'] },
  descans: { nom: 'Àrea de descans', fins: 80000, desvi: 400, amenity: ['rest_area'] },
  menjar: { nom: 'Cafè o restaurant', fins: 24000, desvi: 1200, amenity: ['cafe', 'restaurant'] },
};
const NOM_COMB = { g95: 'Gasolina 95', g98: 'Gasolina 98', diesel: 'Gasoil', dieselPlus: 'Gasoil prèmium', glp: 'GLP' };
let marquesParades = [], parCat = '', parN = 0;
function obreParades() {
  if (!nav) return;
  $('#menu-nav').hidden = true; $('#b-menu').classList.remove('obert');
  $('#parades').hidden = false; document.body.classList.add('parades-on');
  cercaParades(AJ.combustible === 'electric' ? 'carrega' : 'gas');
}
function tancaParades() {
  if (!$('#parades').hidden && nav) { seguint = true; vistaGeneral = false; $('#b-centra').hidden = true; }
  parN++; parCat = '';
  for (const m of marquesParades) m.remove(); marquesParades = [];
  $('#parades').hidden = true; document.body.classList.remove('parades-on'); $('#parades-llista').innerHTML = '';
}
/** Llocs d'una categoria al llarg de la ruta, d'aquí a `fins` metres, els més propers primer (null: no queda prou ruta). */
async function candidatsParada(cat, rt, al, fins, cancel) {
  const c = CAT_PARADA[cat];
  const pts = NAV.trosDavant(rt, al, fins, 500);
  if (pts.length < 2) return null;
  const [w, s2, e, nn] = caixa(pts), mg = 0.03;
  let cands;
  if (cat === 'gas') {
    cands = (await gasolineresZona([w - mg, s2 - mg, e + mg, nn + mg])).filter((g) => g.preus[AJ.combustible])
      .map((g) => ({ nom: g.nom || T_('Gasolinera'), lon: g.lon, lat: g.lat, lloc: g.poble, preu: g.preus[AJ.combustible], horari: g.horari }));
  } else cands = await nominatimRuta(c.amenity, pts, cancel);
  return cands.filter((x) => x.lon > w - mg && x.lon < e + mg && x.lat > s2 - mg && x.lat < nn + mg)
    .map((x) => { const pr = NAV.progres(rt, [x.lon, x.lat]); return { ...x, al: pr.al, desvi: pr.d }; })
    .filter((x) => x.al > al + 300 && x.al < al + fins && x.desvi < c.desvi)
    .sort((a, b) => a.al - b.al).slice(0, 30);
}
/** Minuts que es perden anant-hi i tornant a la ruta: anar i tornar a uns 35 km/h pels carrers i, si on és la ruta es va
 *  ràpid (autovia), un minut més per sortir i tornar a entrar. */
function minDesvi(desvi, rt, al) {
  const rapid = NAV.limitA(rt, al) >= 100;
  return Math.max(1, Math.round((2 * desvi / 9.7 + (rapid ? 60 : 15)) / 60));
}
async function cercaParades(cat) {
  if (!nav) return;
  const n = ++parN, c = CAT_PARADA[cat], rt = nav.rt, al = nav.pr?.al || (sim ? sim.al : 0);
  parCat = cat;
  document.querySelectorAll('#parades .pestanya').forEach((b) => b.setAttribute('aria-selected', String(b.dataset.pc === cat)));
  for (const m of marquesParades) m.remove(); marquesParades = [];
  const box = $('#parades-llista');
  box.innerHTML = `<div class="buit">${esc(T_('Buscant al llarg de la ruta…'))}</div>`;
  if (cat === 'gas' && AJ.combustible === 'electric') { box.innerHTML = `<div class="buit">${esc(T_('El teu cotxe és elèctric: mira els carregadors.'))}</div>`; return; }
  let l;
  try { l = await candidatsParada(cat, rt, al, c.fins, () => n !== parN); }
  catch { if (n === parN) box.innerHTML = `<div class="buit">${esc(T_('No es pot cercar ara (sense connexió?).'))}</div>`; return; }
  if (n !== parN) return;
  if (!l) { box.innerHTML = `<div class="buit">${esc(T_('Ja quasi hi som: no queda prou ruta per buscar-hi res.'))}</div>`; return; }
  if (!l.length) { box.innerHTML = `<div class="buit">${esc(T_('No n\'he trobat cap a prop de la ruta.'))}</div>`; return; }
  const barats = cat === 'gas' ? l.map((x) => x.preu).sort((a, b) => a - b).slice(0, 3) : [];
  const ic = { gas: 'gas', carrega: 'carrega', descans: 'descans', menjar: 'menjar' }[cat];
  box.innerHTML = (cat === 'gas' ? `<div class="par-nota">${esc(T_('Preus de {c} d\'avui (Ministeri)', { c: T_(NOM_COMB[AJ.combustible] || 'Gasolina 95') }))}</div>` : '')
    + l.map((x, i) => {
      const det = [T_('a {d}', { d: NAV.distText(x.al - al, LOC()) }), x.desvi > 150 ? T_('+{m} min de desviament', { m: minDesvi(x.desvi, rt, x.al) }) : T_('A la ruta'), x.lloc].filter(Boolean).join(' · ');
      const preu = x.preu ? `<span class="preu${barats.includes(x.preu) ? ' barat' : ''}">${x.preu.toLocaleString(LOC(), { minimumFractionDigits: 3 })} €</span>` : '';
      return `<div class="lloc" data-i="${i}"><span class="poi-ic ${ic}"></span><div class="l-text"><b>${esc(x.nom || T_(c.nom))}</b><small>${esc(det)}</small></div>${preu}<button class="ves mes" data-i="${i}" aria-label="${esc(T_('Afegeix'))}">+</button></div>`;
    }).join('');
  marquesParades = l.map((x, i) => {
    const el = document.createElement('div'); el.className = `poi-ic poi-marca ${ic}`; el.title = x.nom;
    el.addEventListener('click', (ev) => { ev.stopPropagation(); box.children[i + (cat === 'gas' ? 1 : 0)]?.scrollIntoView({ block: 'nearest', behavior: 'smooth' }); });
    return new maplibregl.Marker({ element: el }).setLngLat([x.lon, x.lat]).addTo(map);
  });
  // El mapa ensenya on som i els llocs trobats (fins que es tanca el panell no torna a seguir el cotxe)
  seguint = false; vistaGeneral = true; clearTimeout(tornaT); $('#b-centra').hidden = false;
  const bb = new maplibregl.LngLatBounds(); const aqui = posActual(); bb.extend([aqui.lon, aqui.lat]);
  for (const x of l.slice(0, 12)) bb.extend([x.lon, x.lat]);
  map.setPadding({ top: 0, bottom: 0, left: 0, right: 0 });
  map.fitBounds(bb, { padding: paddingPanellNav(), bearing: 0, pitch: 0, duration: 600, maxZoom: 15 });
  box.querySelectorAll('.lloc').forEach((el) => el.addEventListener('click', (ev) => {
    const x = l[+el.dataset.i];
    if (ev.target.closest('.ves')) afegeixParada({ nom: x.nom || T_(c.nom), lon: x.lon, lat: x.lat });
    else { seguint = false; vistaGeneral = true; map.easeTo({ center: [x.lon, x.lat], zoom: 15, pitch: 0, padding: paddingPanellNav(), duration: 500 }); }
  }));
  return l;
}
function paddingPanellNav() {
  const w = $('#parades').offsetWidth || 380;
  return innerWidth >= 700 ? { top: 50, bottom: 50, left: w + 50, right: 80 } : { top: 60, bottom: Math.round(innerHeight * 0.62) + 20, left: 40, right: 40 };
}
/* Diverses parades: nav.parada és la propera i nav.mes les que vénen després (com a Apple Maps, «Afegeix una parada»). */
const marquesMes = [];
function pintaParades() {
  if (!nav) return;
  if (nav.parada) marcaParada.setLngLat([nav.parada.lon, nav.parada.lat]).addTo(map); else marcaParada.remove();
  while (marquesMes.length) marquesMes.pop().remove();
  (nav.mes || []).forEach((x, i) => {
    const el = document.createElement('div'); el.className = 'parada-mes'; el.textContent = String(i + 2);
    marquesMes.push(new maplibregl.Marker({ element: el }).setLngLat([x.lon, x.lat]).addTo(map));
  });
  $('#b-treu-parada').hidden = !nav.parada;
  $('#b-ordena').hidden = !(nav.mes || []).length;
}
async function afegeixParada(l) {
  if (!nav) return;
  const x = { nom: l.nom, lon: l.lon, lat: l.lat };
  nav.mes ||= [];
  if (nav.parada) nav.mes.push(x); else nav.parada = x;
  tancaParades();
  pintaParades();
  seguint = true; $('#b-centra').hidden = true;
  toast(T_('Parada afegida: {n}', { n: l.nom }));
  desaEnCurs();
  await recalcula(posActual(), true, '');
}
$('#b-parada').addEventListener('click', obreParades);
$('#b-tanca-parades').addEventListener('click', tancaParades);
document.querySelectorAll('#parades .pestanya').forEach((b) => b.addEventListener('click', () => cercaParades(b.dataset.pc)));
$('#b-treu-parada').addEventListener('click', () => {
  if (!nav) return;
  nav.parada = (nav.mes || []).shift() || null; pintaParades(); $('#menu-nav').hidden = true; $('#b-menu').classList.remove('obert');
  desaEnCurs();
  recalcula(posActual(), true, '');
});

/** Ordena les parades pel camí més curt (fins a 7, totes les combinacions; amb més, la més propera cada vegada). */
async function ordenaParades() {
  $('#menu-nav').hidden = true; $('#b-menu').classList.remove('obert');
  if (!nav?.parada || !(nav.mes || []).length) return;
  const aqui = posActual(), ini = [aqui.lon, aqui.lat], fi = [nav.lloc.lon, nav.lloc.lat];
  const totes = [nav.parada, ...nav.mes], d = (a, b) => NAV.dist(a, b);
  const llarg = (o) => { let s = 0, ant = ini; for (const x of o) { s += d(ant, [x.lon, x.lat]); ant = [x.lon, x.lat]; } return s + d(ant, fi); };
  let millor = totes, best = llarg(totes);
  if (totes.length <= 7) {
    const perm = (v, k = 0) => {
      if (k === v.length) { const l = llarg(v); if (l < best - 1) { best = l; millor = v.slice(); } return; }
      for (let i = k; i < v.length; i++) { [v[k], v[i]] = [v[i], v[k]]; perm(v, k + 1); [v[k], v[i]] = [v[i], v[k]]; }
    };
    perm(totes.slice());
  } else {
    const resta = totes.slice(), o = []; let ant = ini;
    while (resta.length) { let j = 0; resta.forEach((x, i) => { if (d(ant, [x.lon, x.lat]) < d(ant, [resta[j].lon, resta[j].lat])) j = i; }); o.push(resta[j]); ant = [resta[j].lon, resta[j].lat]; resta.splice(j, 1); }
    if (llarg(o) < best - 1) { millor = o; best = llarg(o); }
  }
  const abans = llarg(totes);
  if (millor === totes || abans - best < 200) { toast(T_('Les parades ja estan en el millor ordre.'), 4000); return; }
  const vell = { parada: nav.parada, mes: nav.mes, m: nav.rt.m - (nav.pr?.al || 0) };
  nav.parada = millor[0]; nav.mes = millor.slice(1); pintaParades(); desaEnCurs();
  await recalcula(posActual(), true, '');
  if (!nav) return;
  // Amb la distància de veritat per carretera: si no hi guanya, es deixa com estava
  const guany = vell.m - nav.rt.m;
  if (guany < 200) { nav.parada = vell.parada; nav.mes = vell.mes; pintaParades(); desaEnCurs(); await recalcula(posActual(), true, ''); toast(T_('Les parades ja estan en el millor ordre.'), 4000); return; }
  const t = () => T_('He ordenat les parades: {d} menys.', { d: NAV.distVeu(Math.round(guany / 100) * 100, T_, LOC()) });
  toast(t(), 5000); diu(t, 'radar');
}
$('#b-ordena').addEventListener('click', ordenaParades);

/* -------------------- Propostes: descansar als trajectes llargs, aparcar a l'arribada i els trajectes de cada dia -------------------- */
let propActiva = null, propT = 0;
function proposta(o) {
  propActiva = o;
  $('#prop-titol').textContent = (o.gran && ordreDita ? '«' + ordreDita + '» · ' : '') + o.titol; $('#prop-nom').textContent = o.nom; $('#prop-det').textContent = o.det || '';
  $('#prop-si').textContent = o.si || T_('Ves-hi'); $('#prop-no').textContent = T_('No');
  $('#proposta').classList.toggle('gran', !!o.gran);
  if (o.gran) { clearTimeout(respT); $('#resposta').hidden = true; }
  $('#proposta').hidden = false;
  if (COTXE) try { window.XMCotxe.proposta(JSON.stringify({ titol: o.titol, text: [o.nom, o.det].filter(Boolean).join(' · '), si: $('#prop-si').textContent, no: T_('No'), ms: o.ms || 30000 })); } catch {}
  clearTimeout(propT); if (o.ms !== 0) propT = setTimeout(tancaProposta, o.ms || 30000);
}
function tancaProposta() { clearTimeout(propT); if (COTXE && propActiva) try { window.XMCotxe.tancaProposta(); } catch {} propActiva = null; const el = document.getElementById('proposta'); if (el) el.hidden = true; }
$('#prop-no').addEventListener('click', () => { const o = propActiva; tancaProposta(); o?.no?.(); });
$('#resposta').addEventListener('click', () => { clearTimeout(respT); $('#resposta').hidden = true; });
$('#prop-si').addEventListener('click', () => { const o = propActiva; tancaProposta(); o?.fer(); });

/** Cada posició de la ruta: quan toca, proposa descansar (cap a les 2 h de conduir) o un aparcament (quan falten 5 min). */
function propostes(al, a, vel, p) {
  if (!nav) return;
  // Aturat més de 10 minuts: ja has descansat (es torna a comptar)
  if (!p.sim) {
    if (vel < 1) { if (!nav.aturatDes) nav.aturatDes = Date.now(); else if (Date.now() - nav.aturatDes > 600000) { nav.t0 = Date.now(); nav.descansDit = false; } }
    else nav.aturatDes = 0;
  }
  bateriaNav(al);
  if (propActiva) return;
  if (nav.bat != null && !nav.carregaDit && !nav.parada && a.m / 1000 > nav.bat - autonomia() * 0.1 && nav.bat < Math.max(80, autonomia() * 0.3)) {
    nav.carregaDit = true; proposaCarrega(al, a); return;
  }
  if (AJ.descans && !nav.descansDit && !nav.parada && a.s > 1200) {
    const cond = nav.simula ? NAV.arribada(nav.rt, 0).s - a.s - nav.condZero : (Date.now() - nav.t0) / 1000;
    if (cond > 6600) { nav.descansDit = true; proposaDescans(al); return; }
  }
  // L'aparcament es proposa a uns 2 km (o 5 minuts) de la destinació: hi ha temps de decidir-ho
  if (AJ.aparcaDesti && !nav.aparcaDit && !nav.aPeu && (a.m < 2000 || a.s < 300) && a.m > 400) { nav.aparcaDit = true; proposaAparcament(); }
}
/** Una àrea de descans (o, si no n'hi ha, un cafè o una gasolinera) dels propers 30 km. */
async function proposaDescans(al) {
  const rt = nav.rt, cats = ['descans', 'menjar', AJ.combustible === 'electric' ? 'carrega' : 'gas'];
  let x = null, cat = '';
  for (const k of cats) {
    let l = null;
    try { l = await candidatsParada(k, rt, al, 30000, () => !nav || nav.rt !== rt); } catch {}
    if (!nav || nav.rt !== rt) return;
    x = (l || []).find((y) => y.al > al + 1500);
    if (x) { cat = k; break; }
  }
  if (!x) {
    toast(T_('Portes gairebé 2 hores conduint: quan puguis, para a descansar.'), 8000);
    diu(() => T_('Portes gairebé dues hores conduint. Quan puguis, para a descansar.'), 'info');
    return;
  }
  const nom = x.nom || T_(CAT_PARADA[cat].nom), dm = x.al - al;
  // Amb pregunta(): es pot respondre «sí» o «no» de veu, sense dir «Ei Xavi»
  pregunta({ titol: T_('Portes gairebé 2 hores conduint'), nom, det: [x.nom ? T_(CAT_PARADA[cat].nom) : '', T_('a {d}', { d: NAV.distText(dm, LOC()) }), x.lloc || ''].filter(Boolean).join(' · '),
    si: T_('Para-hi'), fer: () => afegeixParada({ nom, lon: x.lon, lat: x.lat }) },
    () => T_('Portes gairebé dues hores conduint. {n} és a {d}. Vols parar-hi?', { n: nom, d: NAV.distVeu(dm, T_, LOC()) }));
}
/** Aparcaments públics a menys de `radi` metres d'un punt (OpenStreetMap), els més a prop primer. */
async function aparcamentsA(lon, lat, radi = 600) {
  const dg = radi / 111000, dl = dg / Math.cos(lat * Math.PI / 180);
  const vb = [lon - dl, lat + dg, lon + dl, lat - dg].map((x) => x.toFixed(5)).join(',');
  const r = await json(`https://nominatim.openstreetmap.org/search?amenity=parking&viewbox=${vb}&bounded=1&limit=40&format=jsonv2&extratags=1&accept-language=${I18N.llengua}`, {}, 10000);
  return r.map((x) => {
    const e = x.extratags || {};
    return { nom: x.name || '', lon: +x.lon, lat: +x.lat, d: NAV.dist([lon, lat], [+x.lon, +x.lat]), gratis: e.fee === 'no', pagament: e.fee === 'yes',
      priv: /private|customers|permit|^no$|delivery/.test(e.access || ''), sota: /underground|multi-storey/.test(e.parking || '') };
  }).filter((x) => !x.priv && x.d <= radi).sort((a, b) => (a.d + (a.nom ? 0 : 150)) - (b.d + (b.nom ? 0 : 150)));
}
async function proposaAparcament() {
  const lloc = nav.lloc;
  let l;
  try { l = await aparcamentsA(lloc.lon, lloc.lat); } catch { return; }
  if (!nav || nav.lloc !== lloc || !l.length || l.some((x) => x.d < 40)) return;   // la destinació ja és un aparcament
  const x = l[0], nom = x.nom || T_('Aparcament');
  const det = [T_('a {d} de la destinació', { d: NAV.distText(x.d, LOC()) }), x.gratis ? T_('gratuït') : x.pagament ? T_('de pagament') : '', x.sota ? T_('soterrani') : ''].filter(Boolean).join(' · ');
  pregunta({ titol: T_('Aparcament a prop de la destinació'), nom, det, si: T_('Ves-hi'), fer: () => anaAparcament(x, nom) },
    () => T_('Hi ha un aparcament a {d} de la destinació. Vols anar-hi?', { d: NAV.distVeu(x.d, T_, LOC()) }));
}
/** La destinació passa a ser l'aparcament; en arribar et diu quant et queda a peu. */
function anaAparcament(x, nom, motiu) {
  if (!nav) return;
  nav.aPeu = { nom: nav.lloc.nom, lon: nav.lloc.lon, lat: nav.lloc.lat };
  nav.lloc = { nom, lon: x.lon, lat: x.lat, lloc: T_('Aparcament') };
  desti.setLngLat([x.lon, x.lat]);
  desaEnCurs();
  recalcula(posActual(), true, motiu || (() => T_('Canvio la destinació: {n}.', { n: nom })));
}

/* Trajectes de cada dia: Mapes recorda on vas i a quina hora. Si obres l'app a l'hora d'un trajecte habitual (o, els feiners,
   al matí a casa o a la tarda a la feina), et diu quant trigaràs i si hi ha retencions, sense haver de posar la destinació. */
const viatges = () => { try { return JSON.parse(localStorage.getItem('xm.viatges') || '[]'); } catch { return []; } };
function registraViatge(lloc, o) {
  if (!lloc || NAV.dist(o, [lloc.lon, lloc.lat]) < 1000) return;
  const v = viatges(), ara = new Date();
  v.push({ lloc: net(lloc), o: [+o[0].toFixed(5), +o[1].toFixed(5)], dia: ara.getDay(), min: ara.getHours() * 60 + ara.getMinutes(), t: Date.now() });
  try { localStorage.setItem('xm.viatges', JSON.stringify(v.slice(-200))); } catch {}
}
const feiner = (d) => d >= 1 && d <= 5;
function destiHabitual(aqui, ara = new Date()) {
  const min = ara.getHours() * 60 + ara.getMinutes(), dia = ara.getDay(), cands = [], on = [aqui.lon, aqui.lat];
  const dist = (l) => (l ? NAV.dist(on, [l.lon, l.lat]) : Infinity);
  // Après: el mateix destí, sortint d'aquí, en un dia del mateix tipus (feiner o festiu) i a la mateixa hora (±1 h), en 2 dies diferents
  // o més (provar la mateixa ruta dos cops seguits no és un costum) i a menys de 150 km (un viatge llarg no és de cada dia)
  const grups = new Map();
  for (const v of viatges()) {
    const dm = Math.abs(v.min - min);
    if (feiner(v.dia) !== feiner(dia) || Math.min(dm, 1440 - dm) > 60 || NAV.dist(v.o, on) > 700) continue;
    const k = v.lloc.lat.toFixed(3) + ',' + v.lloc.lon.toFixed(3), g = grups.get(k) || { lloc: v.lloc, n: 0, dies: new Set() };
    g.dies.add(new Date(v.t).toDateString()); g.n = g.dies.size; g.lloc = v.lloc; grups.set(k, g);
  }
  for (const g of grups.values()) if (g.n >= 2) cands.push(g);
  // Casa i Feina, des del primer dia: els feiners, al matí de casa a la feina i a la tarda de la feina a casa
  if (feiner(dia) && LLOCS.casa && LLOCS.feina) {
    if (min >= 330 && min <= 630 && dist(LLOCS.casa) < 400) cands.push({ lloc: LLOCS.feina, n: 1, nom: T_('Feina') });
    if (min >= 900 && min <= 1260 && dist(LLOCS.feina) < 400) cands.push({ lloc: LLOCS.casa, n: 1, nom: T_('Casa') });
  }
  return cands.filter((c) => dist(c.lloc) > 1000 && dist(c.lloc) < 150000).sort((a, b) => b.n - a.n)[0] || null;
}
let habitualMirat = 0;
let habitualCotxe = false;   // s'ha obert en pujar al cotxe: proposa el trajecte encara que ja s'hagi dit fa poc
async function comprovaHabitual(forca = false) {
  if (!AJ.habitual || nav || prev || !jo || !$('#reprendre').hidden || propActiva) return;
  if (!forca && Date.now() - habitualMirat < 30 * 60000) return;
  habitualMirat = Date.now();
  const c = destiHabitual(jo);
  if (!c) return;
  const k = 'xm.habDit:' + c.lloc.lat.toFixed(3) + ',' + c.lloc.lon.toFixed(3);
  if (!forca && Date.now() - (+localStorage.getItem(k) || 0) < 6 * 3600000) return;   // com a molt un cop cada 6 h
  let rt;
  try { rt = await calcula([jo.lon, jo.lat], [c.lloc.lon, c.lloc.lat], opc, null, 0); } catch { return; }
  if (AJ.obres) { try { const l = await carregaAvisos(caixa([rt.pts[0], rt.pts[rt.pts.length - 1]])); rt.avisos = NAV.avisosRuta(rt, l); rt.transit = NAV.transitRuta(rt, rt.avisos); } catch {} }
  if (nav || prev || propActiva) return;
  try { localStorage.setItem(k, String(Date.now())); } catch {}
  const retard = NAV.retardDes(rt, 0), av = (rt.avisos || [])[0];
  const estat = retard >= 120 ? T_('+{m} min per retencions', { m: Math.round(retard / 60) })
    : av ? titolAvis(av) + (av.via ? ' · ' + av.via : '') : T_('Sense retencions conegudes');
  proposta({ titol: T_('El teu trajecte de cada dia'), nom: c.nom || c.lloc.nom,
    det: durada(tempsRuta(rt)) + ' · ' + T_('Arribada {h}', { h: hora(NAV.arribada(rt, 0).hora) }) + ' · ' + estat,
    si: T_('Ves-hi'), fer: () => vesDirecte({ ...c.lloc }), ms: 60000 });
}
document.addEventListener('visibilitychange', () => { if (!document.hidden) setTimeout(() => comprovaHabitual(), 2000); });

/* -------------------- Compartir l'hora d'arribada (amb un enllaç per veure on ets en directe) -------------------- */
// El seguiment en directe és el de Xoriguer Senderisme (api.xoriguer.dev, la pàgina dura 24 h). Cada mòbil té un codi secret.
const API_DIRECTE = 'https://api.xoriguer.dev/api/sender/directe';
function codiSecret() {
  let c = localStorage.getItem('xm.codi');
  if (!/^[0-9A-Z]{20}$/.test(c || '')) {
    const A = '0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZ';
    c = [...crypto.getRandomValues(new Uint8Array(20))].map((x) => A[x % 36]).join('');
    localStorage.setItem('xm.codi', c);
  }
  return c;
}
const postJson = (u, o) => json(u, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(o) }, 10000);
function enviaDirecte(p) {
  if (!nav?.directe || !p || Date.now() - nav.directeT < 60000) return;
  nav.directeT = Date.now();
  postJson(API_DIRECTE + '/posa', { id: nav.directe.id, clau: nav.directe.clau, lat: p.lat, lon: p.lon, acc: p.acc || 10 }).catch(() => {});
}
async function comparteixText(t, titol) {
  if (NATIU) { try { await NP.comparteix.text({ text: t, titol }); return; } catch (e) { console.warn('Comparteix:', e); } }
  if (navigator.share) { try { await navigator.share({ text: t }); return; } catch (e) { if (e && e.name === 'AbortError') return; } }
  try { await navigator.clipboard.writeText(t); toast(T_('Copiat: enganxa-ho on vulguis.')); } catch { prompt(titol, t); }
}
$('#b-comparteix').addEventListener('click', async () => {
  $('#menu-nav').hidden = true; $('#b-menu').classList.remove('obert');
  if (!nav) return;
  const a = NAV.arribada(nav.rt, nav.pr?.al || 0), pos = posActual();
  if (!nav.directe) {
    try { nav.directe = await postJson(API_DIRECTE + '/obre', { s: codiSecret(), nom: '' }); nav.directeT = 0; enviaDirecte(pos); }
    catch (e) { console.warn('Directe:', e); }
  }
  if (!nav) return;
  const u = nav.directe ? 'https://xoriguer.dev/xoriguer-senderisme/directe.html#' + nav.directe.id
    : `https://www.openstreetmap.org/?mlat=${pos.lat.toFixed(5)}&mlon=${pos.lon.toFixed(5)}#map=14/${pos.lat.toFixed(5)}/${pos.lon.toFixed(5)}`;
  const t = T_('Arribo a {lloc} cap a les {h} (d\'aquí a {min}).', { lloc: nav.lloc.nom, h: hora(a.hora), min: durada(a.s) }) + ' '
    + (nav.directe ? T_('Mira on soc en directe: {u}', { u }) : T_('Ara soc aquí: {u}', { u }));
  comparteixText(t, T_('Comparteix l\'arribada'));
});

function pasSim() {
  if (!nav || !sim) return;
  const rt = nav.rt, p = rt.passos[NAV.pasActual(rt, sim.al)];
  const lim = NAV.limitA(rt, sim.al);
  const v = Math.min(lim ? lim / 3.6 : 40, Math.max(6, NAV.velPas(p) * 1.05));
  sim.al = Math.min(rt.m, sim.al + v * 0.2 * sim.mult);
  const q = NAV.puntA(rt, sim.al);
  posicio({ lon: q.pt[0], lat: q.pt[1], vel: v, rumb: q.rumb, acc: 5, t: Date.now(), sim: true }, 200);
}

/** Marge de la càmera perquè el cotxe quedi sempre a la vista, a la part de baix de l'espai lliure de targetes, i el
 *  recorregut del davant (cap amunt) no quedi tapat. Es mesura cada cop: les targetes canvien d'alçada. */
let areaCotxe = null;   // { l, t, r, b } en px CSS: la part del mapa que no tapen les targetes d'Android Auto
function padding() {
  if (COTXE) {
    const a = areaCotxe || { l: 0, t: 0, r: innerWidth, b: innerHeight }, alt = a.b - a.t;
    return { left: a.l, right: Math.max(0, innerWidth - a.r), top: Math.round(a.t + alt * 0.44), bottom: Math.max(0, innerHeight - a.b) };
  }
  const H = innerHeight, W = innerWidth, r = (sel) => { const el = $(sel); return el && !el.hidden && el.offsetParent ? el.getBoundingClientRect() : null; };
  if (W > 640) {
    // Targetes a l'esquerra: el cotxe va a l'espai de la dreta, al 70 % de l'alçada (per sobre del nom de la via)
    const esq = Math.round(($('.nav-esq').offsetWidth || 390) + 24), via = r('#via-actual');
    const baix = via ? Math.round(H - via.top + 10) : 0;
    const lliure = H - baix;
    return { top: Math.round(lliure * 0.4), bottom: baix, left: esq, right: 70 };
  }
  // Vertical: entre la targeta de gir (i l'avís de radar) de dalt i la d'arribada / nom de la via de baix
  let dalt = 0, baix = H;
  for (const sel of ['#maniobra', '#radar-avis']) { const b = r(sel); if (b) dalt = Math.max(dalt, b.bottom); }
  for (const sel of ['#arribada', '#via-actual', '#menu-nav']) { const b = r(sel); if (b) baix = Math.min(baix, b.top); }
  dalt += 8; baix -= 12;
  const lliure = Math.max(120, baix - dalt);
  // el centre del marge queda al 72 % de l'espai lliure: molt recorregut al davant i el cotxe ben visible
  return { top: Math.round(dalt + lliure * 0.44), bottom: Math.round(H - baix), left: 0, right: 0 };
}

/** Zoom segons la velocitat (com Google Maps i Apple): a l'autovia s'allunya per veure més tros endavant i a ciutat s'acosta.
 *  Abans d'un gir el mapa s'acosta sol, perquè es vegi bé per on s'ha d'entrar (i a l'autovia, la sortida). */
const ZOOM_VEL = [[30, 16.8], [50, 16.2], [80, 15.6], [100, 15.2], [120, 14.8]];
function zoomVel(kmh) {
  if (kmh <= ZOOM_VEL[0][0]) return ZOOM_VEL[0][1];
  for (let i = 1; i < ZOOM_VEL.length; i++) {
    const [k1, z1] = ZOOM_VEL[i - 1], [k2, z2] = ZOOM_VEL[i];
    if (kmh <= k2) return z1 + (z2 - z1) * (kmh - k1) / (k2 - k1);
  }
  return ZOOM_VEL[ZOOM_VEL.length - 1][1];
}
function zoomNav(vel, rt, al) {
  let z = zoomVel(vel * 3.6);
  if (rt && al != null) {
    const idx = NAV.seguent(rt, NAV.pasActual(rt, al)) - 1, seg = rt.passos[idx + 1];
    const m = seg ? seg.ini - al : Infinity;
    // A prop del gir (uns 12 s abans i, com a mínim, 250 m): s'acosta; a l'autovia, menys (a 120 km/h es veu poc tros)
    if (seg && seg.tipus !== 'continue' && !seg.mut && m < Math.max(250, vel * 12)) z = Math.max(z, vel > 22 ? 16 : 16.8);
  }
  return z;
}
/** Cada posició nova (GPS o simulació). */
/* Sense ruta: el cotxe (o el punt, si està aturat) surt igualment i el mapa el segueix, com Apple Maps.
   Si es mou el mapa amb el dit, deixa de seguir fins que es toca «On soc». */
let segueixLliure = true;
function posicioLliure(p) {
  const mou = (p.vel || 0) > 2.5 && p.rumb != null;
  elCotxe.classList.toggle('quiet', !mou);
  if (!(mou && !estalvi()) || !anima.obj) cotxe.setLngLat([p.lon, p.lat]).setRotation(mou ? p.rumb : 0);
  if (!cotxe._map) cotxe.addTo(map);
  if (!segueixLliure || prev || xipActiu || !$('#cerca-res').hidden) { if (mou && !estalvi()) objectiu({ al: null, pt: [p.lon, p.lat], rumb: p.rumb, vel: p.vel, nav: false, nomesCotxe: true }); return; }
  // Igual que en navegar: a prop, inclinat i amb el cotxe a la part de baix (es veu el que ve al davant)
  const v = p.vel || 0, zoom = zoomNav(v), pad = { top: Math.round(innerHeight * 0.32), bottom: 0, left: 0, right: 0 };
  if (mou && !estalvi()) objectiu({ al: null, pt: [p.lon, p.lat], rumb: p.rumb, vel: p.vel, zoom, pitch: 55, pad, nav: false });
  else { anima.obj = null; map.easeTo({ center: [p.lon, p.lat], bearing: mou ? p.rumb : map.getBearing(), zoom: mou ? zoom : Math.max(map.getZoom(), 16), padding: pad, duration: 600 }); }
}
for (const ev of ['dragstart', 'rotatestart', 'pitchstart', 'zoomstart']) map.on(ev, (e) => { if (!nav && e.originalEvent) segueixLliure = false; });

/* -------------------- Moviment fluid: cotxe i càmera a cada fotograma --------------------
   El GPS dona una posició per segon (i no sempre puntual). Abans, a cada lectura el cotxe saltava al punt nou i la càmera
   s'hi movia en 1 s; si la lectura següent arribava abans o després, l'animació es tallava i el mapa feia estrebades.
   Ara, entre lectura i lectura, el cotxe avança per la ruta a la velocitat que porta (com Apple i Google) i, quan arriba la
   lectura nova, la diferència es corregeix a poc a poc. La càmera va enganxada al cotxe amb jumpTo (sense animacions). */
const anima = { obj: null, al: null, pt: null, rumb: null, zoom: null, pad: null, ult: 0, cap: 0, bloq: 0, seguia: false };
function objectiu(o) {
  o.t = performance.now();
  if (anima.obj && anima.obj.nav !== o.nav) { anima.al = null; anima.pt = null; }
  anima.obj = o;
  if (!anima.id) anima.id = requestAnimationFrame(fotograma);
}
const angle = (a, b, f) => { let d = ((b - a + 540) % 360) - 180; return (a + d * f + 360) % 360; };
/* Amb un dit a la pantalla, la càmera no es mou: cada jumpTo cancel·la el gest, i mentre se seguia el cotxe el mapa no es
   podia arrossegar ni ampliar amb els dits (27/12/2026). */
let dits = 0;
for (const ev of ['touchstart', 'touchend', 'touchcancel']) addEventListener(ev, (e) => { dits = map.getCanvasContainer().contains(e.target) ? e.touches.length : 0; }, { capture: true, passive: true });
let camAra = null;   // l'última càmera pintada
/** Es mou prou perquè es vegi? Aturat en un semàfor es pintava el mateix mapa 30 cops per segon. */
function camCanvia(c) {
  const a = camAra;
  return !a || NAV.dist(a.center, c.center) > 0.05 || NAV.difAngle(a.bearing, c.bearing) > 0.05 || Math.abs(a.zoom - c.zoom) > 0.001
    || a.pitch !== c.pitch || Math.abs(a.padding.top - c.padding.top) > 0.5 || Math.abs(a.padding.bottom - c.padding.bottom) > 0.5
    || Math.abs(a.padding.left - c.padding.left) > 0.5 || Math.abs(a.padding.right - c.padding.right) > 0.5;
}
map.on('movestart', (e) => { if (e.originalEvent) camAra = null; });
addEventListener('resize', () => { camAra = null; });
function fotograma(t) {
  anima.id = 0;
  const o = anima.obj;
  if (!o || document.hidden) return;
  anima.id = requestAnimationFrame(fotograma);
  if (t - anima.ult < 28) return;   // ~30 fotogrames per segon: prou suau i gasta la meitat que 60
  const dtReal = (t - (anima.ult || t)) / 1000, dt = Math.min(0.2, dtReal); anima.ult = t;
  if (document.body.classList.contains('pip')) { camAra = null; return; }   // a la finestreta no hi ha mapa
  mira3d(dtReal);
  const ext = Math.min((t - o.t) / 1000, 1.6), v = (o.vel || 0) > 1 ? o.vel : 0;   // com a molt 1,6 s endavant sense lectura nova
  let pt, rumb;
  if (o.al != null && nav) {
    const desti = Math.min(nav.rt.m, o.al + v * ext);
    if (anima.al == null || Math.abs(desti - anima.al) > 120) anima.al = desti;
    else anima.al += (desti - anima.al) * Math.min(1, dt * 4);
    const q = NAV.puntA(nav.rt, anima.al); pt = q.pt; rumb = q.rumb;
    // el rumb de la ruta canvia de cop a cada vèrtex: es mira una mica endavant perquè giri abans, com un cotxe
    const q2 = NAV.puntA(nav.rt, Math.min(nav.rt.m, anima.al + Math.max(8, v * 1.2)));
    if (NAV.dist(pt, q2.pt) > 2) rumb = NAV.rumb(pt, q2.pt);
  } else {
    anima.al = null;
    const m = v * ext, r = (o.rumb || 0) * Math.PI / 180, cl = Math.cos(o.pt[1] * Math.PI / 180);
    const desti = [o.pt[0] + (m * Math.sin(r)) / (111320 * cl), o.pt[1] + (m * Math.cos(r)) / 110540];
    if (!anima.pt || NAV.dist(anima.pt, desti) > 120) anima.pt = desti;
    else { const f = Math.min(1, dt * 4); anima.pt = [anima.pt[0] + (desti[0] - anima.pt[0]) * f, anima.pt[1] + (desti[1] - anima.pt[1]) * f]; }
    pt = anima.pt; rumb = o.rumb ?? anima.rumb ?? 0;
  }
  if (o.al != null) anima.pt = pt;
  const ab = anima.rumb;
  anima.rumb = ab == null ? rumb : angle(ab, rumb, Math.min(1, dt * 5));
  cotxe.setLngLat(pt).setRotation(anima.rumb);
  if (o.nav && nav && anima.al != null && t - anima.cap > 120) { anima.cap = t; retallaRuta(nav.rt, anima.al, v * 0.25); }
  if (o.nomesCotxe) return;
  const segueix = o.nav ? seguint : (segueixLliure && !prev && !xipActiu && $('#cerca-res').hidden);
  if (!segueix) { anima.seguia = false; camAra = null; return; }
  if (dits) { anima.zoom = null; camAra = null; return; }
  anima.zoom = anima.zoom == null ? map.getZoom() : anima.zoom + (o.zoom - anima.zoom) * Math.min(1, dt * (o.zoom < anima.zoom ? 0.5 : 1.2));   // s'allunya a poc a poc (que no faci l'acordió)
  const pd = anima.pad || o.pad, f = Math.min(1, dt * 3);
  anima.pad = pd === o.pad ? o.pad : { top: pd.top + (o.pad.top - pd.top) * f, bottom: pd.bottom + (o.pad.bottom - pd.bottom) * f, left: pd.left + (o.pad.left - pd.left) * f, right: pd.right + (o.pad.right - pd.right) * f };
  if (!anima.seguia) {
    // torna a seguir (botó «centra» o al cap de 8 s): primer un viatge curt fins al cotxe, després enganxat
    anima.seguia = true; anima.zoom = o.zoom; anima.pad = o.pad; anima.bloq = t + 650;
    camAra = null;
    map.easeTo({ center: pt, bearing: anima.rumb, pitch: o.pitch, zoom: o.zoom, padding: o.pad, duration: 600 });
    return;
  }
  if (t < anima.bloq) return;
  const c = { center: pt, bearing: anima.rumb, pitch: o.pitch, zoom: anima.zoom, padding: anima.pad };
  if (camCanvia(c)) { map.jumpTo(c); camAra = c; }
}
document.addEventListener('visibilitychange', () => { if (!document.hidden && anima.obj && !anima.id) { anima.ult = 0; anima.id = requestAnimationFrame(fotograma); } });

function posicio(p, durada = 1000) {
  if (!nav) { posicioLliure(p); return; }
  // Sortint d'un túnel el GPS torna amb molt d'error: es continua amb la posició estimada fins que torna a ser bo
  if (!p.sim) {
    nav.lectura = Date.now();
    // Una lectura real que diu que estem aturats (pàrquing, semàfor, garatge): s'acaba l'estimació del túnel
    if (nav.tunel && p.vel != null && p.vel < 2) { nav.tunel = false; nav.ultimFix = 0; }
    else if (nav.tunel && (p.acc || 0) > 50 && Date.now() - nav.ultimFix < 180000) return;
  }
  const rt = nav.rt, pt = [p.lon, p.lat];
  const vel = Math.max(0, p.vel || 0);
  const pr = NAV.progres(rt, pt, nav.pr, vel > 3 && p.rumb != null ? p.rumb : null);
  // Fora de la ruta: 3 posicions seguides a més de 45 m → es recalcula.
  // (només compten les posicions precises: una d'imprecisa no fa recalcular)
  if (!p.sim && pr.d > Math.max(45, (p.acc || 0) * 1.2)) { if ((p.acc || 0) <= 35) nav.fora++; } else nav.fora = 0;
  // Gir perdut: encara som a menys de 45 m, però ens allunyem de la ruta (altre rumb, o la ruta no avança). Tres vegades seguides
  // i es recalcula; mentrestant no es diu cap gir, que seria el del carrer on no hem entrat.
  const ab = nav.abans;
  if (!p.sim && ab && vel > 3 && (p.acc || 0) <= 35 && pr.d > Math.max(15, p.acc || 0) && pr.d > ab.d + 2
    && ((p.rumb != null && NAV.difAngle(p.rumb, pr.rumb) > 30) || pr.al - ab.al < 0.4 * NAV.dist(ab.pt, pt))) nav.dubte = (nav.dubte || 0) + 1;
  else nav.dubte = 0;
  nav.abans = { pt, d: pr.d, al: pr.al };
  nav.pr = pr.d < 60 || p.sim ? pr : nav.pr;
  // A poc a poc (sortint d'un aparcament, embussos), el GPS balla més: cal estar fora més estona abans de recalcular.
  // A la prova del 16/12 recalculava cada 12 s i tornava a dir «Recalculant» i el mateix gir una vegada i una altra.
  if (nav.fora >= (vel < 5 ? 6 : 3) || nav.dubte >= 3) recalcula(p);
  sortidaPerduda(p, pr, vel);
  paradaAProp(p, vel);
  const enRuta = nav.fora === 0 && pr.d < 60;
  if (!p.sim && enRuta) { nav.ultimFix = Date.now(); nav.alFix = pr.al; nav.velFix = vel; nav.tunel = false; }
  if (nav.directe) enviaDirecte(p);
  const on = enRuta ? pr.pt : pt, rumb = enRuta ? pr.rumb : (p.rumb ?? map.getBearing());
  modeTunel(nav.tunel || (enRuta && rt.tunels?.some(([a, b]) => pr.al > a - 40 && pr.al < b + 20)));
  const zoom = zoomNav(vel, rt, enRuta ? pr.al : null);
  if (estalvi()) {
    // Mode estalvi: sense animació, el mapa es mou cada 2 s (el que gasta és pintar-lo 60 vegades per segon)
    anima.obj = null;
    cotxe.setLngLat(on).setRotation(rumb);
    if (enRuta) retallaRuta(rt, pr.al);
    if (seguint && !dits && (Date.now() - (nav.camT || 0) >= 2000 || p.sim)) { nav.camT = Date.now(); map.jumpTo({ center: on, bearing: rumb, pitch: 45, zoom, padding: padding() }); }
  } else {
    // El cotxe i la càmera es mouen a cada fotograma (bucle de sota), entre una lectura del GPS i la següent
    objectiu({ al: enRuta ? pr.al : null, pt: on, rumb, vel: enRuta ? vel : vel, zoom, pitch: 55, pad: padding(), nav: true });
  }
  // Velocitat i límit
  const kmh = Math.round(vel * 3.6), lim = enRuta ? NAV.limitA(rt, pr.al) : 0;
  // Com CarPlay: només el senyal del límit; la velocitat surt (en vermell) només si te'l passes
  $('#vel').hidden = !(lim && kmh > lim + 3); $('#vel-n').textContent = kmh;
  $('#limit').hidden = !lim; $('#limit-n').textContent = lim || '';
  if (!(p.sim && sim)) avisVel(kmh, lim);
  if (!enRuta) return;
  const al = pr.al;
  // Arribada
  const a = NAV.arribada(rt, al);
  $('#arr-hora').textContent = hora(a.hora); $('#arr-min').textContent = Math.round(a.s / 60);
  $('#arr-km').textContent = (a.m < 10000 ? Math.round(a.m / 100) / 10 : Math.round(a.m / 1000)).toLocaleString(LOC());
  if (a.m < 3000 && !nav.arribat) costatPorta(rt, nav.lloc);
  if (a.m < 25 && !nav.arribat) {
    nav.arribat = true;
    if (!nav.simula && AJ.aparca) desaAparcat(p.lon, p.lat, 'arribada');
    const aPeu = nav.aPeu, dPeu = aPeu ? NAV.dist([p.lon, p.lat], [aPeu.lon, aPeu.lat]) : 0;
    // «Has arribat» ja l'ha pogut dir l'avís del darrer pas: no es repeteix
    const jaDit = nav.dits.has(rt.passos.length - 1 + ':ara');
    for (const q of ['ara', 'aprop', 'lluny']) nav.dits.add(rt.passos.length - 1 + ':' + q);   // i la lectura següent del GPS tampoc la torna a dir
    diu(() => ((jaDit ? '' : NAV.accio(rt.passos[rt.passos.length - 1], T_) + '. ') + (aPeu ? T_('{n} és a {d} a peu.', { n: aPeu.nom, d: NAV.distVeu(dPeu, T_, LOC()) }) : '')).trim());
    setTimeout(() => { if (nav?.arribat) acaba(); }, 6000);
    return;
  }
  // Maniobra següent
  // ic: el pas on som; idx + 1: el proper gir de debò (els canvis de nom de la carretera no compten)
  const ic = NAV.pasActual(rt, al), idx = NAV.seguent(rt, ic) - 1, seg = rt.passos[idx + 1];
  // Parada feta: ja no es torna a passar per allà si cal recalcular
  if (nav.parada) { const ip = rt.passos.findIndex((x) => x.parada); if (ip >= 0 && ic >= ip) { nav.condZero = NAV.arribada(rt, 0).s - a.s; paradaFeta(); if (nav.parada) recalcula(posActual(), true, ''); } }
  zbeNav(al); avisosNav(al, vel); propostes(al, a, vel, p); if (AJ.meteo) meteoNav(al, a); else senyalMeteo('');
  if (!seg) return;
  const m = seg.ini - al;
  if (ic !== nav.ic || idx !== nav.idx) {
    nav.ic = ic;
    const cur = rt.passos[ic], via = (cur.nom || '').split(';')[0].trim() || (cur.ref || '').split(';')[0];
    $('#via-actual').hidden = !via; $('#via-actual').innerHTML = cur.nom ? esc(via) : refHtml(via);   // sense nom: la placa, amb el color de debò
  }
  if (idx !== nav.idx) { nav.idx = idx; pintaManiobra(rt, idx); if (m > 4000 && rt.passos[ic].tipus !== 'depart') segueix(rt.passos[ic], m); }
  $('#man-dist').textContent = NAV.distText(m, LOC());
  // Als darrers 2 km d'una sortida d'autovia: a quin carril cal posar-se, en gran
  const posat = NAV.frasePosat(seg, m, NAV.velPas(rt.passos[idx]), T_), eP = $('#man-posat');
  if (eP.textContent !== posat) eP.textContent = posat;
  if (eP.hidden !== !posat) { eP.hidden = !posat; $('#maniobra').classList.toggle('posat', !!posat); }
  if (COTXE) estatCotxe(rt, idx, seg, m, a, lim);
  if (NATIU) notificaGir(idx, seg, m, a);
  // Veu
  // La veu natural tarda 1-2 s a començar: s'avisa una mica abans perquè la frase arribi a temps
  // (i la posició del GPS arriba ~1 s tard: a la prova del 18/12/2026 els girs arribaven tard)
  const retard = veuNat() ? vel * 1.5 : vel * 1;   // les frases ja solen estar fetes (0.8.37); abans, 2,5 s
  // La veu mira el proper gir que es diu
  const iv = NAV.seguent(rt, ic, true) - 1, segV = rt.passos[iv + 1], mV = segV.ini - al;
  const vPrev = Math.max(vel, NAV.velPas(rt.passos[iv]) * 0.9);
  let quan = NAV.avisToca(segV, iv + 1, Math.max(0, mV - retard), vPrev, nav.dits, Math.min(vPrev, vel + 3));   // + 3 m/s: per si s'accelera
  if (nav.dubte >= 2) quan = null;
  // La indicació espera que acabi la broma (2-3 s), tret que el gir ja sigui a tocar
  if (quan && Date.now() < (nav.bromaFins || 0) && mV > vel * 4) quan = null;
  // Mode tranquil: el primer avís de lluny només a les sortides d'autovia; a la resta, només «a prop» i «ara»
  if (quan === 'lluny' && (AJ.parla === 'tranquil' || AJ.parla === 'girs') && !NAV.esSortida(segV)) { nav.dits.add(iv + 1 + ':lluny'); quan = null; }
  if (quan) {
    nav.dits.add(iv + 1 + ':' + quan);
    // «avisat»: la frase curta de la rotonda («Agafa la segona sortida») només val si ja s'ha dit que ve una rotonda
    if (quan !== 'ara') nav.dits.add(iv + 1 + ':avisat');
    else { const k = rt.passos.findIndex((x, n) => n > iv + 1 && !x.mut); if (k > 0 && (NAV.rotEnganxada(segV, rt.passos[k]) || (rt.passos[k].ini - segV.ini < 150 && !/^(roundabout|rotary)/.test(segV.tipus)))) nav.dits.add(k + ':avisat'); }   // a la rotonda no es diu «i després...», tret que l'altra hi vagi enganxada
    if (quan === 'ara') nav.dits.add(iv + 1 + ':aprop'), nav.dits.add(iv + 1 + ':mig'), nav.dits.add(iv + 1 + ':lluny');
    if (quan === 'aprop') nav.dits.add(iv + 1 + ':lluny'), nav.dits.add(iv + 1 + ':mig');
    if (quan === 'mig') nav.dits.add(iv + 1 + ':lluny');
    diu(() => fraseGir(rt, iv, quan, mV, vel, al));
  }
  // La veu natural: deixa preparades les frases que vindran (així sonen a l'instant, sense esperar). Es miren cada 40 m: poden
  // canviar (la velocitat, i els semàfors i les sortides, que arriben uns segons després de començar).
  if (veuNat() && (nav.prepGir !== iv || Math.abs(al - (nav.prepAl ?? -1e9)) >= 40)) {
    nav.prepGir = iv; nav.prepAl = al;
    const textos = enVeu(() => frasesQueVenen(rt, iv, al, vel, retard)), clau = textos.join('|');
    if (clau && clau !== nav.prepTxt) { nav.prepTxt = clau; preparaFrases(textos); }
  }
  // A punt de passar una sortida que no és la bona: «Aquesta no, és la següent» (uns 6 s abans, com a mínim 120 m)
  const falsa = NAV.esSortida(segV) ? NAV.sortidaFalsa(segV, al, Math.max(120, vel * 6)) : null;
  if (falsa && !nav.dits.has('falsa:' + Math.round(falsa.al))) {
    nav.dits.add('falsa:' + Math.round(falsa.al));
    const t = () => (falsa.queden ? T_('Aquesta sortida no: continueu.') : T_('Aquesta sortida no: és la següent.'));
    toast(t(), 5000);
    diu(t);
  }
  radars(al, vel);
  passosNav(rt, al, vel);
  avisLimit(rt, al, vel, lim);
}
/** Les frases que es diran aviat, per ordre: les del gir que ve, les dels dos següents (en girs seguits no hi ha temps de fer-les
 *  entre l'un i l'altre) i la del proper radar. Cada una, tal com sonarà al punt on s'ha de dir. */
function frasesQueVenen(rt, iv, al, vel, retard) {
  const out = [];
  let j = iv + 1, des = al, abans = null, abansRot = false, pAbans = null;
  while (rt.passos[j]?.mut) j++;   // «surt de la rotonda» no es diu
  for (let n = 0; n < 3 && j < rt.passos.length; n++) {
    const p = rt.passos[j], v = Math.max(n ? 0 : vel, NAV.velPas(rt.passos[j - 1]) * 0.9), pa = NAV.puntsAvis(v), lloc = p.ini - des;
    const dit = (q) => nav.dits.has(j + ':' + q);
    const lluny = (AJ.parla === 'tranquil' || AJ.parla === 'girs') && !NAV.esSortida(p) ? [] : ['lluny'];
    for (const q of n ? ['aprop', 'ara'] : [...lluny, 'mig', 'aprop', 'ara']) {
      if (!pa[q] || dit(q) || (q !== 'ara' && lloc < Math.max(pa.ara * 1.5, n ? 0 : pa[q]))) continue;
      if (q === 'mig' && !NAV.esSortida(p) && !p.carrils) continue;
      const m = Math.min(pa[q], lloc), avisat = dit('avisat') || lloc > pa.ara * 1.5 || (abans != null && p.ini - abans < 150 && (!abansRot || NAV.rotEnganxada(pAbans, p)));
      out.push(fraseGir(rt, j - 1, q, m, v, Math.max(des, p.ini - pa[q] - (n ? v * 1.5 : retard)), avisat));
    }
    abans = p.ini; des = p.ini; pAbans = p; abansRot = /^(roundabout|rotary)/.test(p.tipus);
    do j++; while (rt.passos[j]?.mut);
  }
  const r = AJ.radars && nav.radars.find((x) => x.al > al && x.al - al < 5000 && !(x.t === 'tram' && x.fiTram) && !nav.radarsDits.has(x.id));
  if (r) out.splice(2, 0, fraseRadar(r));
  if (AJ.humor) out.push(T_(broma(nav)));
  return out;
}
/** Frase d'un gir. Com Apple, diu la distància rodona de l'avís («D'aquí a 600 metres»), no la que hi ha just en aquell moment. */
function fraseGir(rt, idx, quan, m, vel, al, avisat = nav.dits.has(idx + 1 + ':avisat')) {
  const seg = rt.passos[idx + 1];
  // (l'avís del carril, a 1 km, porta sempre els carrils: sense, a les bifurcacions deia «posa't a la dreta per sortir»)
  const p2 = quan === 'mig' || AJ.parla === 'tot' || ((AJ.parla === 'tranquil' || AJ.parla === 'girs') && NAV.esSortida(seg)) ? seg : { ...seg, carrils: null };
  const pa = NAV.puntsAvis(Math.max(vel, NAV.velPas(rt.passos[idx]) * 0.9));
  const lim = quan === 'ara' ? 0 : pa[quan];
  // sempre la distància rodona de l'avís: així la frase és la mateixa que s'ha deixat preparada i sona a l'instant
  // (si ja s'és força més a prop, la de debò: deia «a 600 metres» quan en faltaven 400)
  const d = lim && m > lim * 0.85 ? lim : m;
  // «i després...»: el pas següent que es diu (no el «surt de la rotonda» ni els canvis de nom, que no es diuen)
  return NAV.frase({ ...p2, avisat }, d, quan, T_, LOC(), rt.passos.slice(idx + 2).find((x) => !x.mut), NAV.ordreSemafor(rt, al, seg), NAV.sortidesPerPassar(seg, al));
}
/* -------------------- Avís de velocitat: xiulet (o veu) si es passa el límit més del marge durant 3 s; cada 30 s com a molt -------------------- */
let excesDes = 0, excesDit = 0;
function avisVel(kmh, lim) {
  const marge = +AJ.margeVel || 0;
  $('#limit').classList.toggle('passat', !!lim && kmh > lim + marge);
  if (!lim || AJ.avisVel === 'no' || kmh <= lim + marge) { excesDes = 0; return; }
  const ara = Date.now();
  if (!excesDes) excesDes = ara;
  if (ara - excesDes < 3000 || ara - excesDit < 30000) return;
  excesDit = ara;
  if (AJ.avisVel === 'veu') diu(() => T_('Aneu massa de pressa: el límit és {l}.', { l: lim }), 'radar');
  else xiulet();
}
function xiulet() {
  if (silenci || AJ.parla === 'res') return;
  if (COTXE) { window.XMCotxe.xiulet(); return; }
  if (NATIU) { NP.veu.avisa({ text: '', sortida: AJ.sortida || 'auto', idioma: llVeu(), xiulets: 2, vibra: false, volumMax: true }).catch(() => {}); return; }
  try {
    const ac = xiulet.ac || (xiulet.ac = new (window.AudioContext || window.webkitAudioContext)());
    for (let i = 0; i < 2; i++) {
      const o = ac.createOscillator(), g = ac.createGain(), t = ac.currentTime + i * 0.26;
      o.frequency.value = 1320; o.connect(g); g.connect(ac.destination);
      g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(0.5, t + 0.02); g.gain.exponentialRampToValueAtTime(0.0001, t + 0.16);
      o.start(t); o.stop(t + 0.18);
    }
  } catch {}
}
function segueix(p, m) {
  const via = (p.ref || '').split(';')[0] || p.nom;
  if (via) setTimeout(() => diu(() => T_('Continueu {d} per {via}.', { via, d: NAV.distVeu(m, T_, LOC()) }), 'info'), 2500);
}

/** Color del cartell de cada carretera, com a la carretera de veritat: autopistes i autovies en blau, nacionals en
 *  vermell, carreteres de la Generalitat (C-) en taronja, comarcals (T-, B-, L-, GI-) en verd i les de la Diputació en groc. */
const AUTOVIES_C = new Set(['C-16', 'C-17', 'C-25', 'C-32', 'C-33', 'C-58', 'C-60']);
function colorRef(r) {
  r = String(r || '').trim().toUpperCase();
  const pre = r.split('-')[0];
  if (['A', 'AP', 'E'].includes(pre) || /^B-[1-4]\d$/.test(r) || AUTOVIES_C.has(r)) return 'blau';
  if (pre === 'N') return 'vermell';
  if (pre === 'C') return 'taronja';
  if (['T', 'B', 'L', 'GI'].includes(pre)) return 'verd';
  if (/^[A-Z]{1,2}[VP]$/.test(pre)) return 'groc';
  return 'blanc';
}
function refHtml(r) {
  const c = colorRef(r);
  return `<span class="ref ${c}">${esc(r)}</span>`;
}
/** Nom de la via sense el codi al davant, quan ja es mostra la placa del codi («C-37 Variant de Valls» → «Variant de Valls»). */
function nomNet(nom, ref) {
  const r = (ref || '').split(';')[0].trim();
  const n = (nom || '').split(';')[0].trim();   // OSM: «Carretera Bilbao; Tarragona» → només el primer nom
  if (!n || !r) return n;
  if (n === r) return '';
  if (n.toLowerCase().startsWith(r.toLowerCase())) return n.slice(r.length).replace(/^[\s\-–·:,]+/, '');
  return n;
}
/* El gir fora de l'app (com Google Maps): a la notificació i a la pantalla de bloqueig, amb la fletxa, la distància,
   el carrer i l'hora d'arribada. Només s'envia quan canvia el que es veu (la distància arrodonida) o cada 10 s. */
const notiGir = { clau: '', t: 0, icona: null, idIcona: -1 };
async function notificaGir(idx, seg, m, a) {
  const dist = NAV.distText(m, LOC()), clau = idx + '|' + dist;
  if (clau === notiGir.clau && Date.now() - notiGir.t < 10000) return;
  notiGir.clau = clau; notiGir.t = Date.now();
  if (notiGir.idIcona !== idx) { notiGir.idIcona = idx; notiGir.icona = await pngIcona(iconaPas(seg, '#FFFFFF')); }
  const cap = textNet($('#man-cap').innerHTML) || NAV.accio(seg, T_);
  NP.nav.gir({ titol: dist + ' · ' + NAV.accio(seg, T_), text: cap,
    sub: T_('Arribada {h}', { h: hora(a.hora) }) + ' · ' + Math.round(a.s / 60) + ' min', icona: notiGir.icona }).catch(() => {});
}
/** Una fletxa SVG en PNG (per a la notificació): blanca sobre un cercle gris fosc, com la targeta del gir. */
function pngIcona(svg) {
  return new Promise((res) => {
    const img = new Image(), mida = 128;
    img.onload = () => {
      const c = document.createElement('canvas'); c.width = c.height = mida;
      const x = c.getContext('2d');
      x.fillStyle = '#444D51'; x.beginPath(); x.arc(mida / 2, mida / 2, mida / 2, 0, Math.PI * 2); x.fill();
      x.drawImage(img, mida * 0.2, mida * 0.2, mida * 0.6, mida * 0.6);
      try { res(c.toDataURL('image/png')); } catch { res(null); }
    };
    img.onerror = () => res(null);
    const s = svg.includes('xmlns') ? svg : svg.replace('<svg', '<svg xmlns="http://www.w3.org/2000/svg"');
    img.src = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(s);
  });
}
/* Finestra flotant (imatge sobre imatge): en sortir de Mapes amb una ruta en marxa, només queda el gir, en gran. */
window.XM_pip = (dins) => {
  document.body.classList.toggle('pip', !!dins);
  if (!dins && nav) setTimeout(() => map.resize(), 300);
};
function pintaManiobra(rt, idx) {
  // «Després»: la maniobra següent de veritat (no els canvis de nom, que no es diuen)
  const p = rt.passos[idx + 1], p2 = rt.passos.slice(idx + 2).find((x) => !x.mut);
  $('#man-icona').innerHTML = iconaPas(p, BLAU_FLETXA);
  $('#man-semafor').hidden = !p.semafor;
  const ex = p.exit ? p.exit.split(';')[0] : '';
  $('#man-sortida').hidden = !ex; $('#man-sortida').textContent = ex ? T_('Sortida {n}', { n: ex }) : '';
  let cap = '';
  if (p.tipus === 'arrive') cap = esc(p.parada ? (nav.parada?.nom || T_('Parada')) : nav.lloc.nom);
  // Com Apple Maps: si el cartell diu cap on va, només «En direcció a León»; si només hi ha el codi, el codi.
  else if (p.dest.llocs.length) cap = esc(T_('En direcció a {lloc}', { lloc: p.dest.llocs.slice(0, 2).join(', ') }));
  else if (p.dest.refs.length) cap = p.dest.refs.slice(0, 2).map(refHtml).join('');
  else cap = (p.ref ? refHtml(p.ref.split(';')[0]) : '') + esc(p.ref ? nomNet(p.nom, p.ref) : (nomNet(p.nom, '') || NAV.accio(p, T_)));
  $('#man-cap').innerHTML = cap;
  // Carrils, com Apple Maps: una fletxa per carril (si en serveix per a dues direccions, les dues, amb la bona en clar),
  // els carrils bons en blanc, els altres apagats, i separadors entre carril i carril.
  let c = p.carrils;
  // Sortida d'autovia sense dades de carrils: el cartell com Apple, amb els carrils que segueixen recte apagats i la
  // sortida en blanc al costat de la sortida (↑ ↑ ↗)
  if ((!c || c.length < 2 || !c.some((x) => !x.bo)) && NAV.esSortida(p) && NAV.velPas(rt.passos[idx]) >= 22) {   // només des d'autovia/autopista
    const esq = /left/.test(p.mod || ''), surt = { dir: [esq ? 'slight left' : 'slight right'], bo: true, usa: esq ? 'slight left' : 'slight right' };
    const recte = [{ dir: ['straight'], bo: false }, { dir: ['straight'], bo: false }];
    c = esq ? [surt, ...recte] : [...recte, surt];
  }
  if (c && c.length > 1 && c.some((x) => !x.bo)) {
    $('#carrils').innerHTML = c.map((l) => `<div class="carril${l.bo ? ' bo' : ''}">${carrilSvg(l)}</div>`).join('');
    $('#carrils').hidden = false;
  } else $('#carrils').hidden = true;
  // Bombolla de la sortida sobre el mapa («Sortida 22»), al punt on comença el ramal
  if (ex && p.loc) { elBombolla.textContent = T_('Sortida {n}', { n: ex }); bombolla.setLngLat(p.loc).addTo(map); } else bombolla.remove();
  // Franja de baix, com Apple Maps: la maniobra que ve després (si és a menys d'1 km), amb la fletxa, el codi de la carretera
  // i «en direcció a...»; si no té cartell, el nom del carrer.
  if (p2 && p2.ini - p.ini < 1000) {
    let t;
    if (p2.tipus === 'arrive') t = esc(nav.lloc.nom);
    else if (p2.dest.llocs.length) t = p2.dest.refs.slice(0, 1).map(refHtml).join('') + esc(T_('en direcció a {lloc}', { lloc: p2.dest.llocs.slice(0, 2).join(', ') }));
    else if (p2.dest.refs.length || p2.ref) { const r2 = p2.dest.refs[0] || p2.ref.split(';')[0]; t = refHtml(r2) + esc(nomNet(p2.nom, r2)); }
    else t = esc(p2.nom || NAV.accio(p2, T_));
    $('#seg-icona').innerHTML = iconaPas(p2, BLAU_FLETXA); $('#seg-text').innerHTML = t; $('#seguent').hidden = false;
  } else $('#seguent').hidden = true;
}

/** En canviar de ruta (recàlcul), els avisos ja dits d'un gir que la ruta nova també fa (al mateix lloc, a menys de 40 m)
 *  es mantenen: abans es tornaven a dir tots («D'aquí a 300 m, gira a la dreta» dues vegades seguides).
 *  Ha de ser el mateix gir (mateix sentit, sortida i carrer per on s'hi arriba): si no, un gir a l'esquerra a la cruïlla on
 *  s'havia de girar a la dreta quedava callat. I l'«ara» només val si hi som al damunt. */
function ditsHerets(vella, dits, nova) {
  const out = new Set();
  if (!vella || !dits?.size) return out;
  for (const k of dits) {
    const [i, quan] = k.split(':'); const pv = vella.passos[+i];
    if (!pv?.loc || !quan) continue;
    if (quan === 'ara' && !nova.passos.some((x) => x.loc && x.ini < 60 && NAV.dist(x.loc, pv.loc) < 40)) continue;
    nova.passos.forEach((pn, j) => {
      if (pn.loc && pn.tipus === pv.tipus && (pn.mod || '') === (pv.mod || '') && (pn.sortida || 0) === (pv.sortida || 0) && NAV.dist(pn.loc, pv.loc) < 40
        && (quan !== 'ara' || pn.ini < 60) && NAV.difAngle(entrada(vella, pv), entrada(nova, pn)) < 45) out.add(j + ':' + quan);
    });
  }
  return out;
}
/** Rumb amb què s'arriba a un gir. */
const entrada = (rt, p) => NAV.rumb(NAV.puntA(rt, Math.max(0, p.ini - 25)).pt, NAV.puntA(rt, Math.max(1, p.ini)).pt);
/** Posa una ruta nova al viatge en curs (recàlcul o camí alternatiu), que comença on som. Es conserva el que ja s'ha dit i, si
 *  som dins d'un tram de velocitat mitjana, els metres i l'hora d'entrada (abans sortia «Mitjana de -43»). */
function canviaRuta(rt, avisos) {
  const fet = nav.tram ? (nav.pr ? nav.pr.al : nav.tram.al0) - nav.tram.al0 : 0;
  nav.dits = ditsHerets(nav.rt, nav.dits, rt); nav.rt = rt; nav.pr = null; nav.idx = -1; nav.ic = -1; nav.fora = 0; nav.ultimFix = 0;
  nav.abans = null; nav.dubte = 0; nav.costat = null; nav.limDits = null; nav.prepGir = -1; nav.prepTxt = '';
  nav.radars = AJ.radars ? NAV.radarsRuta(rt, RADARS) : [];
  const dits = nav.radarsDits; nav.radarsDits = new Set(nav.radars.filter((r) => r.al < 1500 && dits.has(r.id)).map((r) => r.id));   // els que s'acaben de dir, no es repeteixen
  if (nav.tram) {
    const del = nav.radars.filter((r) => r.g === nav.tram.g);
    if (del.length) { for (const r of del) r.fiTram = true; nav.tram.al0 = -fet; } else nav.tram = null;   // la ruta nova surt del tram
  }
  nav.avisos = avisos; rt.transit = NAV.transitRuta(rt, avisos); nav.zones = NAV.zonesRuta(rt, ZBE); pintaAvisosMapa(avisos);
  if (sim) sim.al = 0;   // la ruta nova surt d'on som
  setTimeout(() => { if (nav?.rt === rt) precarregaRuta(rt, true); }, 4000);
}
/** Sortida o bifurcació perduda a l'autovia: el ramal pot anar centenars de metres a 8 m de la calçada i no es nota per la
 *  distància (a Tarragona, a l'A-7, trigava 30 s i mentrestant deia els girs del ramal). Es compara com de lluny de la línia
 *  anàvem abans de la bifurcació i després; si ens n'hem separat, es demana la ruta en silenci (si és la mateixa, no es nota). */
const mitjana = (l) => [...l].sort((x, y) => x - y)[l.length >> 1];
function sortidaPerduda(p, pr, vel) {
  if (p.sim || sim || vel < 14 || (p.acc || 0) > 12 || pr.d > 60) return;
  const rt = nav.rt, ic = NAV.pasActual(rt, pr.al), cur = rt.passos[ic], fet = pr.al - cur.ini;
  const l = nav.costat ||= { abans: [], ara: [], ic: -1, fet: -1 };
  if (!/ramp|fork/.test(cur.tipus)) { l.ara = []; l.abans.push(pr.d); if (l.abans.length > 10) l.abans.shift(); return; }
  if (l.ic !== ic) { l.ic = ic; l.ara = []; }
  if (fet < 60 || fet > 900 || l.fet === ic || l.abans.length < 5) return;
  l.ara.push(pr.d); if (l.ara.length > 6) l.ara.shift();
  if (l.ara.length === 6 && mitjana(l.ara) > Math.max(6.5, mitjana(l.abans) + 4)) { l.fet = ic; recalcula(p, false, ''); }
}
/** La parada que tocava ja s'ha fet: la següent (si n'hi ha). */
function paradaFeta() {
  nav.t0 = Date.now(); nav.descansDit = false; nav.parada = (nav.mes || []).shift() || null; nav.paradaDes = 0;
  pintaParades(); desaEnCurs();
}
/** Parada feta encara que no s'hagi passat pel punt exacte (l'aparcament del costat, l'altra entrada): un minut aturats a menys
 *  de 100 m. Sense això, en sortir per un altre costat, la ruta hi volia tornar una vegada i una altra. */
function paradaAProp(p, vel) {
  if (!nav.parada || p.sim || sim) return;
  if (vel > 1.5 || NAV.dist([p.lon, p.lat], [nav.parada.lon, nav.parada.lat]) > 100) { nav.paradaDes = 0; return; }
  if (!nav.paradaDes) nav.paradaDes = Date.now();
  if (Date.now() - nav.paradaDes < 60000) return;
  paradaFeta(); recalcula(p, true, '');
}
/* En sortir de la ruta, una frase amb humor en lloc de «Recalculant la ruta.» (que surt escrit). Les de BROMES_MES només es diuen
   a partir del segon cop del viatge. La broma es diu quan ja hi ha la ruta nova i només si el proper
   gir és a 7 s o més (si no, només es diu el gir): així ni es talla a mitges ni fa arribar tard cap indicació. */
const BROMES = ['No t\'agrada la ruta que he fet per a tu?', 'M\'ho vols posar difícil, eh?', 'Que saps una altra drecera?', 'Sort de mi, que si no et perdries!', 'Deixa\'m conduir a mi, que tu et perds!'];
const BROMES_MES = ['Un altre cop t\'has equivocat?', 'Un altre cop t\'has perdut?'];
let bromaUlt = '';
/** La broma que toca (es tria abans per tenir-la preparada amb la veu natural). */
function broma(n) {
  if (!n.broma) { const v = [...BROMES, ...(n.bromes ? [...BROMES_MES, ...BROMES_MES] : [])].filter((x) => x !== bromaUlt); n.broma = v[Math.floor(Math.random() * v.length)]; }
  return n.broma;
}
const RECALCULANT = () => T_('Recalculant la ruta.');
async function recalcula(p, forca = false, motiu = RECALCULANT) {
  if (!nav || (!forca && Date.now() - nav.recalc < 10000)) return;
  // Un de demanat (parada nova, carretera tallada) mentre se'n fa un altre no es perd: es fa tot seguit
  if (nav.recalculant) { if (forca) nav.pendent = motiu || ''; return; }
  const n = nav;
  nav.recalculant = true; nav.recalc = Date.now();
  let ambBroma = false;
  // «Recalculant la ruta» com a molt un cop per minut (si se'n surt una altra vegada, es recalcula en silenci)
  if (motiu && (forca || Date.now() - (nav.recalcDit || 0) > 60000)) {
    if (motiu === RECALCULANT && !forca && AJ.humor) {
      toast(T_('Recalculant la ruta.'), 3000); ambBroma = true;
      // Si la ruta triga (poca cobertura), es diu normal i sense broma
      setTimeout(() => { if (nav === n && ambBroma && n.recalculant) { ambBroma = false; n.recalcDit = Date.now(); diu(motiu); } }, 2500);
    } else { nav.recalcDit = Date.now(); diu(motiu); }
  }
  try {
    const ex = { llocs: nav.exclou.slice(-20), parada: nav.parada, mes: nav.mes || [] };
    const rt = await calcula([p.lon, p.lat], [nav.lloc.lon, nav.lloc.lat], opc, p.rumb, 0, ex);
    if (nav !== n) return;   // mentrestant s'ha acabat el viatge o se n'ha començat un altre
    canviaRuta(rt, NAV.avisosRuta(rt, [...(AJ.obres ? [...AV.sct.l, ...AV.dgt.l] : []), ...(AJ.gent ? gentCau.l : [])]));
    if (ambBroma) {
      ambBroma = false;
      const gir = rt.passos.find((x, i) => i > 0 && !x.mut);
      if (gir && gir.ini > Math.max(posActual().vel || 0, 5) * 7) {
        const b = broma(n), t = enVeu(() => T_(b)); bromaUlt = b; n.broma = ''; n.bromes = (n.bromes || 0) + 1;
        n.recalcDit = Date.now(); n.bromaFins = Date.now() + 700 + t.length * 70 / (+AJ.ritme || 1); diu(() => T_(b));
      }
    }
    nav.meteo = []; nav.meteoDits = new Set();
    if (AJ.meteo) meteoRuta(rt).then((m) => { if (nav?.rt === rt) nav.meteo = m; }).catch(() => {});
    pintaRuta(rt); limits(rt);
  } catch { ambBroma = false; if (nav === n) toast(T_('No s\'ha pogut recalcular la ruta.')); }
  n.recalculant = false;
  if (nav === n && n.pendent != null) { const m = n.pendent; n.pendent = null; recalcula(posActual(), true, m); }
}
/** On som ara (GPS, simulació o el darrer punt conegut de la ruta). */
function posActual() {
  if (sim && nav) { const q = NAV.puntA(nav.rt, sim.al); return { lon: q.pt[0], lat: q.pt[1], rumb: q.rumb, vel: 15, acc: 5 }; }
  if (jo) return jo;
  const q = nav?.pr?.pt || nav?.rt.pts[0];
  return { lon: q[0], lat: q[1], rumb: nav?.pr?.rumb, acc: 30 };
}

document.addEventListener('visibilitychange', () => { if (!document.hidden && nav) { nav.ultimFix = 0; nav.tunel = false; } });
/* -------------------- Túnels: sense GPS, el cotxe continua per la ruta a la darrera velocitat (com Apple i Google) -------------------- */
setInterval(() => {
  if (!nav || sim || !nav.ultimFix || document.hidden) return;
  const dt = (Date.now() - nav.ultimFix) / 1000;
  // Només quan el GPS calla del tot (un túnel de veritat) i anàvem de pressa: si encara arriben lectures,
  // encara que siguin dolentes (garatge, ciutat), no s'inventa cap moviment
  if (dt < 3 || dt > 180 || nav.velFix < 8 || Date.now() - (nav.lectura || 0) < 4000) return;
  const al = nav.alFix + nav.velFix * dt;
  if (al - nav.alFix > 3000 || al >= nav.rt.m - 30) return;
  nav.tunel = true;
  const q = NAV.puntA(nav.rt, al);
  posicio({ lon: q.pt[0], lat: q.pt[1], vel: nav.velFix, rumb: q.rumb, acc: 10, t: Date.now(), sim: true }, 1000);
}, 1000);

/* -------------------- Zones de baixes emissions i avisos de trànsit mentre es condueix -------------------- */
function zbeNav(al) {
  const e = AJ.etiqueta;
  if (ETIQ_POT[e]) return;
  for (const z of nav.zones) {
    const m = z.al - al;
    if (m > 1500 || m < -100 || nav.zonesDits.has(z.zona.nom)) continue;
    nav.zonesDits.add(z.zona.nom);
    const t = () => (m > 100 ? T_('D\'aquí a {d} entreu a: {z}.', { d: NAV.distVeu(m, T_, LOC()), z: z.zona.nom }) : T_('Entreu a: {z}.', { z: z.zona.nom }));
    toast(t(), 6000);
    if (e === 'A' || !e) diu(t, 'info');
  }
}
function avisosNav(al, vel) {
  const el = $('#obra-avis');
  // (fins a 150 m després de passar-lo, per poder marcar-lo com a passat i preguntar si encara hi és)
  const a = (nav.avisos || []).find((x) => x.fi > al - 150 && !nav.avisosDits.has(x.id + ':passat'));
  if (Date.now() - (nav.votant || 0) < 9000) return;   // la pregunta «Encara hi és?» es queda uns segons
  if (!a) { el.hidden = true; return; }
  const m = a.al - al;
  if (a.fi < al - 10) {
    nav.avisosDits.add(a.id + ':passat');
    if (a.gent && !nav.simula) {   // com Waze: «Encara hi és?» durant uns segons
      el.hidden = false;
      el.innerHTML = `<span class="r-icona">${AVIS_SVG('#FF9F0A')}</span><div style="flex:1"><b>${esc(titolAvis(a))}</b><small>${esc(T_('Encara hi és?'))}</small>`
        + `<div class="vot"><button class="si">${esc(T_('Sí'))}</button><button class="no">${esc(T_('Ja no hi és'))}</button></div></div>`;
      el.querySelector('.si').onclick = () => votaGent(a, true);
      el.querySelector('.no').onclick = () => votaGent(a, false);
      nav.votant = Date.now();
      setTimeout(() => { if (nav && Date.now() - nav.votant >= 9000) el.hidden = true; }, 9000);
    } else el.hidden = true;
    return;
  }
  if (m > 3000) { el.hidden = true; return; }
  el.hidden = false;
  el.innerHTML = `<span class="r-icona">${AVIS_SVG(a.tall ? '#FF3B30' : '#FF9F0A')}</span><div><b>${esc(titolAvis(a))} · ${esc(m > 0 ? NAV.distText(m, LOC()) : T_('ara'))}</b><small>${esc([a.via, descAvis(a)].filter(Boolean).join(' · '))}</small></div>`;
  if (m <= (vel >= 22 ? 2000 : 700) && !nav.avisosDits.has(a.id)) {
    nav.avisosDits.add(a.id);
    if (a.tall && m > 300 && !nav.exclou.some((x) => x.id === a.id)) {
      for (const q of a.pts) nav.exclou.push({ id: a.id, lat: q[1], lon: q[0] });
      recalcula(posActual(), true, () => T_('Carretera tallada més endavant: busco un altre camí.'))
        .then(() => { if (nav?.rt.senseEvitar) { const t = () => T_('No he trobat cap altre camí: seguiu els senyals de desviament.'); toast(t(), 6000); diu(t, 'radar'); } });
      return;
    }
    diu(() => m > 80 ? T_('{que} d\'aquí a {d}.', { que: titolAvis(a), d: NAV.distVeu(m, T_, LOC()) }) : T_('Atenció: {que}.', { que: titolAvis(a) }), 'radar');
  }
}
/** Pas a nivell davant: la targeta amb el senyal i la distància, i la veu un sol cop. Els ressalts només es veuen al mapa. */
function passosNav(rt, al, vel) {
  const el = $('#pas-avis'), avis = Math.max(250, vel * 15);
  const p = AJ.passos && (rt.passosV || []).find((x) => x.t === 't' && x.al > al - 10 && x.al - al <= avis);
  el.hidden = !p;
  if (!p) return;
  const m = p.al - al, txt = `${T_('Pas a nivell')} · ${m > 20 ? NAV.distText(m, LOC()) : T_('ara')}`;
  if (el.dataset.txt !== txt) { el.dataset.txt = txt; el.innerHTML = `<span class="r-icona">${PAS_SVG('t')}</span><div><b>${esc(txt)}</b></div>`; }
  nav.passosDits ||= new Set();
  if (m > 40 && !nav.passosDits.has(p.id)) { nav.passosDits.add(p.id); if (Date.now() - (nav.pasDit || 0) > 20000) diu(() => T_('Atenció, pas a nivell.'), 'radar'); nav.pasDit = Date.now(); }   // dos de seguits: un sol avís
}
async function actualitzaAvisos() {
  if (!nav || (!AJ.obres && !AJ.gent)) return;
  const rt = nav.rt, jo0 = posActual() || { lon: rt.pts[0][0], lat: rt.pts[0][1] };
  let l;
  try {
    const [of, gent] = await Promise.all([AJ.obres ? carregaAvisos(caixa(rt.pts.filter((_, i) => i % 50 === 0).concat([rt.pts[rt.pts.length - 1]]))) : [],
      carregaGent(jo0.lon, jo0.lat)]);
    l = [...of, ...gent];
  } catch { return; }
  if (!nav || nav.rt !== rt) return;
  const nous = NAV.avisosRuta(rt, l), alAra = nav.pr ? nav.pr.al : 0;
  for (const v of nav.avisos || []) if (v.al <= alAra + 3000 && v.fi > alAra - 150 && !nous.some((x) => x.id === v.id)) nous.push(v);
  nous.sort((x, y) => x.al - y.al);
  nav.avisos = nous; rt.transit = NAV.transitRuta(rt, nav.avisos); pintaAvisosMapa(nav.avisos); pintaTransit(rt);
  provaAlternativa(l);
}
/** Amb retencions per davant (més de 8 min), es mira si hi ha un camí prou més ràpid (5 min) i s'hi canvia, avisant. */
async function provaAlternativa(l) {
  if (!nav || nav.provantAlt || nav.parada || Date.now() - (nav.altMirat || 0) < 4 * 60000) return;
  const rt = nav.rt, al = nav.pr ? nav.pr.al : 0;
  if (NAV.retardDes(rt, al) < 480) return;
  nav.provantAlt = true; nav.altMirat = Date.now();
  try {
    const p = posActual();
    const rts = await calcula([p.lon, p.lat], [nav.lloc.lon, nav.lloc.lat], opc, p.rumb, 2, { llocs: nav.exclou.slice(-20) });
    if (!nav || nav.rt !== rt) return;
    const ara = NAV.arribada(rt, nav.pr ? nav.pr.al : al).s;
    for (const x of rts) { x.avisos = NAV.avisosRuta(x, l); x.transit = NAV.transitRuta(x, x.avisos); }
    const millor = rts.reduce((m, x) => (tempsRuta(x) < tempsRuta(m) ? x : m), rts[0]);
    const guany = ara - tempsRuta(millor);
    if (guany < 300) return;
    // Com demana la gent: no es canvia sol. S'explica per on i quant es guanya, i decideix el conductor.
    const canvia = () => {
      if (!nav || nav.rt !== rt) return;
      canviaRuta(millor, millor.avisos);
      pintaRuta(millor); limits(millor);
      diu(() => T_('D\'acord, canvio de camí.'), 'radar');
    };
    const per = (millor.resum || '').split(',').slice(0, 2).join(', ');
    const min = Math.round(guany / 60);
    if (propActiva) return;
    proposta({ titol: T_('Retencions: hi ha un camí {m} min més ràpid', { m: min }), nom: per ? T_('Per {via}', { via: per }) : T_('Camí alternatiu'),
      det: T_('Arribaries a les {h}', { h: hora(NAV.arribada(millor, 0).hora) }), si: T_('Canvia'), ms: 25000, fer: canvia });
    diu(() => (per ? T_('Hi ha retencions. Per {via} guanyes {m} minuts. Vols canviar de camí?', { via: per, m: min })
      : T_('Hi ha retencions. Hi ha un camí {m} minuts més ràpid. Vols canviar?', { m: min })), 'radar');
  } catch {} finally { if (nav) nav.provantAlt = false; }
}
setInterval(() => { if (nav && (AJ.obres || AJ.gent)) actualitzaAvisos(); }, 5 * 60000);   // cada 5 min: 12 peticions per hora de cotxe

/** Com demana la gent: avisar abans que baixi el límit de velocitat («Atenció: a 300 metres, 50»). Només quan baixa. */
function avisLimit(rt, al, vel, lim) {
  if (!lim || !rt.limits || AJ.parla === 'res' || AJ.avisVel === 'no') return;
  const fins = Math.max(250, vel * 12);
  for (let d = 50; d <= fins; d += 25) {
    const l2 = NAV.limitA(rt, al + d);
    if (!l2 || l2 >= lim) continue;
    if (lim - l2 < 20 && l2 > 50) return;   // canvis petits a les vies ràpides (120 → 110): no cal
    const clau = 'lim:' + Math.round((al + d) / 100);
    nav.limDits ||= new Set();
    if (nav.limDits.has(clau)) return;
    nav.limDits.add(clau); nav.limDits.add('lim:' + (Math.round((al + d) / 100) - 1)); nav.limDits.add('lim:' + (Math.round((al + d) / 100) + 1));
    if (vel * 3.6 < l2 + 3) return;   // ja hi vas per sota: no cal dir res
    diu(() => T_('Atenció: d\'aquí a {d}, límit de {v}.', { d: NAV.distVeu(Math.round(d / 50) * 50, T_, LOC()), v: l2 }), 'info');   // espera que acabi la frase del gir
    return;
  }
}
/** Curt, com va demanar l'usuari: «Radar 80.» (la distància ja surt a la pantalla). */
function fraseRadar(r) {
  const v = r.v;
  if (r.c === 'FR') return v ? T_('Zona de control {v}.', { v }) : T_('Zona de control.');
  if (r.t === 'tram') return v ? T_('Tram de control {v}.', { v }) : T_('Tram de control.');
  return v ? T_('Radar {v}.', { v }) : T_('Radar.');
}
function radars(al, vel) {
  if (!AJ.radars || !nav.radars.length) { $('#radar-avis').hidden = true; return; }
  const avis = vel >= 22 ? 1000 : 500;
  // Tram de velocitat mitjana en curs: la mitjana que portes (verda o vermella), el que queda, i fins a quina velocitat pots anar
  if (nav.tram) {
    const tr = nav.tram, fi = nav.radars.find((r) => r.g === tr.g && r.fiTram);
    const dt = (Date.now() - tr.t0) / 1000, mitj = dt > 5 ? Math.round(((al - tr.al0) / dt) * 3.6) : 0;
    if (!fi) nav.tram = null;
    else if (al > fi.al + 20) {
      nav.tram = null;
      diu(() => (mitj ? T_('Fi del tram de control. Mitjana de {v} quilòmetres per hora.', { v: mitj }) : T_('Fi del tram de control.')), 'radar');
    } else {
      const v = fi.v, queda = fi.al - al;
      // Per acabar el tram amb la mitjana dins del límit: la velocitat màxima per a la resta del tram
      const tMin = v ? (fi.al - tr.al0) / (v / 3.6) : 0, resta = tMin - dt, pots = v && resta > 0 ? Math.round(queda / resta * 3.6) : 0;
      const massa = v && mitj > v;
      const consell = !v || !mitj ? '' : massa ? (pots > 0 && pots < v ? T_('afluixeu a {p} km/h', { p: pots }) : T_('afluixeu')) : '';
      $('#radar-avis').hidden = false;
      $('#radar-avis').innerHTML = `<span class="r-icona">${RADAR_SVG}</span><div><b class="${massa ? 'tram-massa' : mitj ? 'tram-be' : ''}">${mitj ? esc(T_('Mitjana {v} km/h', { v: mitj })) : esc(T_('Tram de control'))}</b>`
        + `<small>${esc([v ? T_('Límit {v}', { v }) : '', T_('queden {d}', { d: NAV.distText(queda, LOC()) }), consell].filter(Boolean).join(' · '))}</small></div>`;
      // Massa ràpid: s'avisa, i es torna a dir cada minut mentre la mitjana sigui massa alta
      if (massa && Date.now() - (tr.dit || 0) > 60000) {
        tr.dit = Date.now();
        diu(() => (pots > 0 && pots < v ? T_('La mitjana és de {m}. Afluixeu a {p} per acabar el tram dins del límit.', { m: mitj, p: pots })
          : T_('La mitjana és de {m}: aneu massa de pressa per al tram.', { m: mitj })), 'radar');
      }
      // Un radar fix dins del tram també s'avisa
      const rf = nav.radars.find((x) => x.t !== 'tram' && x.al > al && x.al - al <= avis && !nav.radarsDits.has(x.id));
      if (rf) { nav.radarsDits.add(rf.id); diu(() => fraseRadar(rf), 'radar'); }
      return;
    }
  }
  // L'acabem de passar (d'una posició a la següent es poden fer 30 m o més: no n'hi ha prou de mirar els darrers metres)
  const ps = nav.radars.find((x) => x.al <= al - 10 && x.al > al - 2000 && !(x.t === 'tram' && x.fiTram) && !nav.radarsDits.has(x.id + ':passat'));
  if (ps) {
    const r = ps;
    nav.radarsDits.add(r.id + ':passat');
    if (r.t === 'tram' && nav.radars.some((x) => x.g === r.g && x.fiTram && x.al > al)) {
      // L'hora d'entrada al tram: la d'ara menys el que s'ha trigat a fer els metres des del radar
      nav.tram = { g: r.g, al0: r.al, t0: Date.now() - ((al - r.al) / Math.max(vel, 5)) * 1000 };
      diu(() => (r.v ? T_('Comença el tram de control. Mitjana màxima {v}.', { v: r.v }) : T_('Comença el tram de control.')), 'radar');
    }
    $('#radar-avis').hidden = true; return;
  }
  const r = nav.radars.find((x) => x.al - al > -10 && !(x.t === 'tram' && x.fiTram) && !nav.radarsDits.has(x.id + ':passat'));
  if (!r) { $('#radar-avis').hidden = true; return; }
  const m = r.al - al;
  if (m > avis) { $('#radar-avis').hidden = true; return; }
  const fr = r.c === 'FR';
  const nom = fr ? T_('Zona de control') : r.t === 'tram' ? T_('Tram de control') : T_('Radar');
  $('#radar-avis').hidden = false;
  $('#radar-avis').innerHTML = `<span class="r-icona">${RADAR_SVG}</span><div><b>${esc(nom)} · ${esc(NAV.distText(Math.max(0, m), LOC()))}</b></div>${r.v ? `<span class="lim-mini" aria-label="${esc(T_('Límit {v}', { v: r.v }))}">${esc(r.v)}</span>` : ''}`;
  if (!nav.radarsDits.has(r.id)) {
    nav.radarsDits.add(r.id);
    diu(() => fraseRadar(r), 'radar');
  }
}

/* ---------------------------------------- Botons i ajustos ---------------------------------------- */
$('#b-jo').addEventListener('click', () => {
  segueixLliure = true;
  if (jo) map.easeTo({ center: [jo.lon, jo.lat], zoom: Math.max(map.getZoom(), 14), duration: 600 });
  else toast(T_('Encara no sé on ets. Mira que la ubicació estigui activada.'));
});
const NOM_PAIS = { ES: 'Espanya', FR: 'França', GB: 'Regne Unit', US: 'Estats Units', AU: 'Austràlia', IN: 'Índia', CA: 'Canadà', MX: 'Mèxic', BE: 'Bèlgica', CH: 'Suïssa', AD: 'Andorra' };
/** Veus de l'idioma de la veu. Al navegador, les de speechSynthesis; a l'APK, les del motor de veu del mòbil (Google). */
async function omplenaVeus() {
  const s = $('#a-veu');
  $('#a-llveu').value = AJ.llVeu || '';
  const millor = `<option value="">${esc(T_('La millor disponible'))}</option>`;
  if (NATIU) {
    $('#l-veu').hidden = false;
    try {
      const r = await NP.veu.veus({ idioma: llVeu() });
      const vs = (r.veus || []).sort((a, b) => (b.local - a.local) || (b.qualitat - a.qualitat));
      const n = {};
      s.innerHTML = millor + vs.map((v) => {
        const k = (v.pais || '') + (v.local ? '' : '*'); n[k] = (n[k] || 0) + 1;
        const nom = [T_('Veu {n}', { n: n[k] }), T_(NOM_PAIS[v.pais] || v.pais || ''), v.local ? '' : T_('amb internet')].filter(Boolean).join(' · ');
        return `<option value="${esc(v.nom)}">${esc(nom)}</option>`;
      }).join('');
      s.value = vs.some((v) => v.nom === AJ.veuNativa) ? AJ.veuNativa : '';
      $('#veu-falta').hidden = !r.preparat || !!r.disponible;
    } catch { s.innerHTML = millor; }
    return;
  }
  const vs = veus();
  s.innerHTML = millor + vs.map((v) => `<option value="${esc(v.name)}">${esc(v.name)}</option>`).join('');
  s.value = AJ.veu;
  $('#veu-falta').hidden = vs.length > 0;
}
$('#a-llveu').addEventListener('change', (e) => { AJ.llVeu = e.target.value; AJ.veu = ''; AJ.veuNativa = ''; desaAj(); omplenaVeus(); pintaNeural(); });

/* -------------------- Veus naturals sense connexió (Piper, dins el mòbil): es baixen quan es volen -------------------- */
const CRED_NEURAL = { ca: 'Ona (UPC, Festcat · CC BY-SA)', es: 'davefx (CC0)', fr: 'SIWIS (CC BY)', en: 'Cori (domini públic)',
  'ca-h': 'Pau (UPC, Festcat · CC BY-SA)', 'es-d': 'Sharvard (Universitat d\'Edimburg · CC BY)', 'fr-h': 'Tom (AGPL-3.0)', 'en-h': 'Northern English Male (OpenSLR · CC BY-SA)' };
let neuralEstat = {}, neuralBaixant = null;
if (NATIU) NP.neural.estat().then((r) => { neuralEstat = r || {}; }).catch(() => {});
async function pintaNeural() {
  if (!NATIU) return;
  const ll = idVeu(), box = $('#neural');
  box.hidden = false;
  try { neuralEstat = await NP.neural.estat(); } catch { neuralEstat = {}; }
  const x = neuralEstat[ll];
  $('#l-genere').hidden = !VEUS_NAT[llVeu()];
  $('#a-genere').value = genereVeu();
  $('#neural-cred').textContent = x ? T_('Veu: {v}. Motor: sherpa-onnx i espeak-ng (GPL-3.0).', { v: CRED_NEURAL[ll] }) : '';
  $('#b-neural-esb').hidden = !x?.instalada || !!neuralBaixant;
  $('#l-neural').hidden = !x?.instalada;
  $('#a-neural').checked = AJ.neural !== false;
  $('#b-neural').hidden = !x || x.instalada;
  if (!x) { $('#neural-text').textContent = T_('Encara no hi ha cap veu natural en aquest idioma: es fa servir la del mòbil.'); return; }
  if (neuralBaixant === ll) return;
  $('#neural-text').textContent = x.instalada ? T_('Instal·lada. Sona molt més natural que la del mòbil i funciona sense internet.')
    : T_('Sona molt més natural que la del mòbil i funciona sense internet. Ocupa uns 21 MB.');
  $('#b-neural').textContent = T_('Baixa-la (21 MB)');
}
$('#b-neural').addEventListener('click', async () => {
  if (neuralBaixant) { NP.neural.atura().catch(() => {}); return; }
  const ll = idVeu();
  neuralBaixant = ll;
  $('#b-neural').textContent = T_('Atura');
  $('#neural-text').textContent = T_('Baixant…');
  const h = await NP.neural.addListener('progres', (p) => {
    if (p.idioma !== ll) return;
    $('#neural-text').textContent = p.descomprimint ? T_('Preparant la veu…') : T_('Baixant… {p} %', { p: p.total > 0 ? Math.round(p.fet / p.total * 100) : 0 });
  });
  try {
    await NP.neural.baixa({ idioma: ll });
    AJ.neural = true; desaAj();
    neuralBaixant = null; await pintaNeural();
    toast(T_('Veu natural a punt.'));
    $('#b-prova-veu').click();
  } catch (e) {
    neuralBaixant = null; await pintaNeural();
    if (!/aturat/.test(String(e?.message || e))) toast(T_('No s\'ha pogut baixar la veu. Mira la connexió.'), 5000);
  } finally { h?.remove?.(); }
});
$('#b-neural-esb').addEventListener('click', async () => { await NP.neural.esborra({ idioma: idVeu() }).catch(() => {}); pintaNeural(); });
$('#a-neural').addEventListener('change', (e) => { AJ.neural = e.target.checked; desaAj(); });
$('#a-genere').addEventListener('change', async (e) => {
  AJ.genere = { ...(AJ.genere || {}), [llVeu()]: e.target.value }; desaAj();
  await pintaNeural();
  if (neuralEstat[idVeu()]?.instalada) $('#b-prova-veu').click();   // perquè la sentis de seguida
});
$('#b-instala-veu').addEventListener('click', () => {
  if (NATIU) NP.veu.instalaVeu().catch(() => {});
  else toast(T_('Instal·la la veu als ajustos de veu de l\'ordinador i torna a obrir l\'app.'), 6000);
});
if ('speechSynthesis' in window) speechSynthesis.addEventListener?.('voiceschanged', omplenaVeus);
$('#b-ajustos').addEventListener('click', () => {
  $('#a-parla').value = AJ.parla; $('#a-ritme').value = AJ.ritme; $('#a-volum').value = AJ.volum;
  $('#a-peatges').checked = AJ.peatges; $('#a-radars').checked = AJ.radars; $('#a-aparca').checked = AJ.aparca; $('#a-mode').value = AJ.mode; $('#a-3d').checked = AJ.edificis3d !== false; $('#a-idioma').value = AJ.idioma;
  $('#a-vehicle').value = AJ.vehicle; $('#a-etiqueta').value = AJ.etiqueta; $('#a-combustible').value = AJ.combustible;
  $('#a-meteo').checked = AJ.meteo; $('#a-humor').checked = AJ.humor; $('#a-passos').checked = AJ.passos; $('#a-descans').checked = AJ.descans; $('#a-aparcadesti').checked = AJ.aparcaDesti; $('#a-habitual').checked = AJ.habitual; $('#a-obrecotxe').checked = AJ.obreCotxe;
  $('#a-whatsapp').checked = AJ.whatsapp; $('#a-warespon').checked = AJ.waRespon; $('#a-waaudios').checked = AJ.waAudios;
  $('#a-consum').value = AJ.consum; $('#a-consumkwh').value = AJ.consumKwh; $('#a-autonomia').value = AJ.autonomia;
  $('#a-alcada').value = AJ.alcada; $('#a-pes').value = AJ.pes; $('#a-llarg').value = AJ.llarg; pintaConsum();
  $('#a-principals').checked = AJ.principals !== false; $('#a-estalvi').value = AJ.estalvi || 'auto'; $('#a-asfalt').checked = AJ.asfalt; $('#a-ferris').checked = AJ.ferris; $('#a-obres').checked = AJ.obres; $('#a-gent').checked = AJ.gent !== false;
  $('#a-paraula').checked = AJ.paraula; $('#a-avisvel').value = AJ.avisVel; $('#a-margevel').value = String(AJ.margeVel);
  omplenaVeus(); pintaNeural(); pintaPaquets(); pintaPaqRutes(); pintaWA(); configCotxe(); $('#ajustos').hidden = false;
});
$('#b-tanca-ajustos').addEventListener('click', () => { $('#ajustos').hidden = true; });
/* Sortir de l'app (només a l'APK): atura la ruta, el GPS i la veu, i tanca. */
function surt() {
  if (nav) acaba();
  try { NP.veu.calla().catch(() => {}); } catch {}
  NP.sistema.surt().catch(() => {});
}
if (NATIU) document.body.classList.add('natiu');
$('#b-surt').addEventListener('click', surt);
// Botó enrere del mòbil (MainActivity): 'fet' si l'ha tractat la web, 'fons' perquè l'app passi a segon pla.
window.XM_enrere = () => {
  const obert = (id) => !$(id).hidden;
  if (obert('#ajustos')) { $('#ajustos').hidden = true; return 'fet'; }
  if (obert('#desa-full')) { $('#desa-full').hidden = true; return 'fet'; }
  if (obert('#informa')) { $('#informa').hidden = true; return 'fet'; }
  if (obert('#aparcat-card')) { $('#apc-tanca').click(); return 'fet'; }
  if (obert('#parades')) { $('#b-tanca-parades').click(); return 'fet'; }
  if (obert('#menu-nav')) { $('#menu-nav').hidden = true; $('#b-menu').classList.remove('obert'); return 'fet'; }
  if (nav) return 'fons';   // amb una ruta en marxa, continua guiant en segon pla
  if (obert('#previsio')) { tancaPrev(); return 'fet'; }
  if (obert('#cerca-res') || obert('#desats')) { $('#cerca-res').hidden = true; $('#desats').hidden = true; document.activeElement?.blur(); return 'fet'; }
  if (confirm(T_('Vols sortir de Mapes?'))) surt();
  return 'fet';
};
$('#b-surt-nav').addEventListener('click', () => { if (confirm(T_('Vols acabar la ruta i sortir de l\'app?'))) surt(); });
const enllaca = (id, k, conv = (x) => x) => $(id).addEventListener('change', (e) => {
  AJ[k] = conv(e.target.type === 'checkbox' ? e.target.checked : e.target.value); desaAj();
});
enllaca('#a-parla', 'parla'); $('#a-parla').addEventListener('change', pintaVeu);
$('#a-3d').addEventListener('change', (e) => { AJ.edificis3d = e.target.checked; desaAj(); capaSatelit(); });
$('#a-veu').addEventListener('change', (e) => { if (NATIU) AJ.veuNativa = e.target.value; else AJ.veu = e.target.value; desaAj(); }); enllaca('#a-sortida', 'sortida');
// A l'APK la veu és la del mòbil (VeuRadar): es tria per on surt en lloc de quina veu i el volum
if (NATIU) { $('#l-volum').hidden = true; $('#l-sortida').hidden = false; } enllaca('#a-ritme', 'ritme', Number); enllaca('#a-volum', 'volum', Number);
$('#b-idiomes-veu').addEventListener('click', () => {
  NP?.escolta?.idiomesSenseConnexio().then(() => toast(T_('Toca «Afegeix un idioma» i baixa el català (o l\'idioma que facis servir).'), 8000))
    .catch(() => toast(T_('Obre l\'app de Google → Configuració → Veu → Reconeixement de veu sense connexió.'), 8000));
});
$('#a-paraula').addEventListener('change', (e) => { AJ.paraula = e.target.checked; desaAj(); if (nav) paraula(AJ.paraula); });
enllaca('#a-passos', 'passos'); $('#a-passos').addEventListener('change', () => { if (rutaPintada) posaPassos(rutaPintada).catch(() => {}); });
enllaca('#a-peatges', 'peatges'); enllaca('#a-radars', 'radars');
enllaca('#a-vehicle', 'vehicle'); enllaca('#a-etiqueta', 'etiqueta'); enllaca('#a-combustible', 'combustible');
enllaca('#a-meteo', 'meteo'); enllaca('#a-humor', 'humor'); enllaca('#a-descans', 'descans'); enllaca('#a-aparcadesti', 'aparcaDesti'); enllaca('#a-habitual', 'habitual');
const pintaConsum = () => {
  const e = AJ.combustible === 'electric'; $('#l-consum').hidden = e; $('#l-consumkwh').hidden = !e; $('#l-autonomia').hidden = !e;
  const g = AJ.vehicle === 'furgoneta' || AJ.vehicle === 'camio'; $('#l-mides').hidden = !g;
  if (g) { const c = AJ.vehicle === 'camio'; $('#a-alcada').placeholder = c ? '4' : '2,6'; $('#a-pes').placeholder = c ? '18' : '3,5'; $('#a-llarg').placeholder = c ? '12' : '6'; }
};
enllaca('#a-autonomia', 'autonomia', (x) => Math.min(1500, Math.max(50, +x || 400)));
const numMida = (max) => (x) => { const v = +String(x).replace(',', '.'); return v > 0 ? Math.min(max, v) : ''; };
enllaca('#a-alcada', 'alcada', numMida(6)); enllaca('#a-pes', 'pes', numMida(60)); enllaca('#a-llarg', 'llarg', numMida(25));
$('#a-vehicle').addEventListener('change', pintaConsum);
enllaca('#a-consum', 'consum', (x) => Math.min(30, Math.max(2, +x || 6.5))); enllaca('#a-consumkwh', 'consumKwh', (x) => Math.min(40, Math.max(8, +x || 17)));
$('#a-combustible').addEventListener('change', pintaConsum);
enllaca('#a-principals', 'principals'); $('#a-estalvi').addEventListener('change', (e) => { AJ.estalvi = e.target.value; desaAj(); capaSatelit(); });
enllaca('#a-asfalt', 'asfalt'); enllaca('#a-ferris', 'ferris'); enllaca('#a-obres', 'obres'); enllaca('#a-gent', 'gent');
enllaca('#a-avisvel', 'avisVel'); enllaca('#a-margevel', 'margeVel', Number);

/* -------------------- Mapes sense connexió: els paquets .pmtiles de Xoriguer Radars (per regions o tota Espanya) -------------------- */
const MAPES_URL = 'https://xoriguer.dev/xoriguer-radars/mapes.json';
const instal = () => { try { return JSON.parse(localStorage.getItem('xm.paquets') || '[]'); } catch { return []; } };
let pmLib = null, manifest = null, pkgOcupat = null;
function carregaPmtiles() {
  pmLib ||= new Promise((ok, ko) => { const sc = document.createElement('script'); sc.src = 'vendor/pmtiles.js'; sc.onload = () => ok(window.pmtiles); sc.onerror = ko; document.head.appendChild(sc); });
  return pmLib;
}
const b64 = (x) => { const bin = atob(x), u = new Uint8Array(bin.length); for (let i = 0; i < bin.length; i++) u[i] = bin.charCodeAt(i); return u.buffer; };
async function posaPaquets() {
  const l = instal();
  if (!NATIU || !l.length) { paquets = []; return; }
  const lib = await carregaPmtiles();
  paquets = l.map((p) => ({ id: p.id, bounds: p.bounds, pm: new lib.PMTiles({ getKey: () => p.fitxer,
    getBytes: async (offset, length) => ({ data: b64((await NP.mapes.llegeix({ fitxer: p.fitxer, offset, length })).data) }) }) }));
}
const mb = (b) => (b >= 1e9 ? (b / 1e9).toLocaleString(LOC(), { maximumFractionDigits: 1 }) + ' GB' : Math.round(b / 1e6) + ' MB');
async function pintaPaquets() {
  const box = $('#paquets');
  if (!NATIU) { box.innerHTML = `<p class="suau petit">${esc(T_('Els mapes sense connexió es baixen a l\'app d\'Android.'))}</p>`; return; }
  if (!manifest) {
    box.innerHTML = `<p class="suau petit">${esc(T_('Buscant…'))}</p>`;
    try { manifest = await json(MAPES_URL, {}, 15000); } catch { box.innerHTML = `<p class="suau petit">${esc(T_('No es pot cercar ara (sense connexió?).'))}</p>`; return; }
  }
  const inst = new Map(instal().map((p) => [p.id, p])), paisos = new Map();
  for (const p of manifest.paquets || []) { if (!paisos.has(p.pais)) paisos.set(p.pais, []); paisos.get(p.pais).push(p); }
  box.innerHTML = [...paisos].map(([pais, l]) => `<details${pais === 'Espanya' ? ' open' : ''}><summary>${esc(T_(pais))}</summary>`
    + l.map((p) => {
      const i = inst.get(p.id), f = p.id + '.pmtiles';
      const b = pkgOcupat === f ? `<button data-atura="${esc(f)}">${esc(T_('Atura'))}</button>`
        : i && !(p.data > i.data) ? `<button data-esborra="${esc(p.id)}">${esc(T_('Esborra'))}</button>`
        : `<button class="pri" data-baixa="${esc(p.id)}"${pkgOcupat ? ' disabled' : ''}>${esc(i ? T_('Actualitza') : T_('Descarrega'))}</button>`;
      return `<div class="paquet"><span><b>${esc(T_(p.nom))}</b><small>${mb(p.bytes)}${i ? ' · ' + esc(T_('al mòbil')) : ''}</small></span>${b}</div>`;
    }).join('') + '</details>').join('');
  const busca = (id) => manifest.paquets.find((p) => p.id === id);
  box.querySelectorAll('[data-baixa]').forEach((b) => b.addEventListener('click', () => baixaPaquet(busca(b.dataset.baixa))));
  box.querySelectorAll('[data-esborra]').forEach((b) => b.addEventListener('click', () => esborraPaquet(busca(b.dataset.esborra))));
  box.querySelectorAll('[data-atura]').forEach((b) => b.addEventListener('click', () => NP.mapes.atura({ fitxer: b.dataset.atura }).catch(() => {})));
}
async function baixaPaquet(p) {
  if (!p || pkgOcupat) return;
  try { const { lliure } = await NP.mapes.espai(); if (lliure < p.bytes * 1.2) { alert(T_('No hi ha prou espai al mòbil (cal {cal}).', { cal: mb(p.bytes) })); return; } } catch {}
  if (!confirm(T_('Baixar el mapa de {nom} ({mida})? Fes-ho amb WiFi: pot trigar una estona.', { nom: T_(p.nom), mida: mb(p.bytes) }))) return;
  pkgOcupat = p.id + '.pmtiles'; pintaPaquets();
  try {
    await NP.mapes.descarrega({ url: p.url, fitxer: pkgOcupat, versio: p.data });
    localStorage.setItem('xm.paquets', JSON.stringify([...instal().filter((x) => x.id !== p.id), { id: p.id, fitxer: pkgOcupat, bounds: p.bounds, data: p.data }]));
    $('#paquets-info').textContent = T_('{nom}: descarregat.', { nom: T_(p.nom) });
    posaPaquets();
  } catch (e) { $('#paquets-info').textContent = /aturat/.test(String(e?.message || e)) ? T_('Descàrrega aturada.') : T_('No s\'ha pogut descarregar (sense connexió?).'); }
  pkgOcupat = null; pintaPaquets();
}
async function esborraPaquet(p) {
  if (!p || !confirm(T_('Vols esborrar el mapa de {nom}?', { nom: T_(p.nom) }))) return;
  try { await NP.mapes.esborra({ fitxer: p.id + '.pmtiles' }); } catch {}
  localStorage.setItem('xm.paquets', JSON.stringify(instal().filter((x) => x.id !== p.id)));
  posaPaquets(); pintaPaquets();
}
if (NATIU) NP.mapes.addListener('progres', (e) => {
  $(rutesOcupat ? '#rutes-info' : '#paquets-info').textContent = (rutesOcupat && rutesPart ? rutesPart + ' ' : '') + (e.total > 0 ? T_('Descarregant: {mida} de {total} ({p}%)', { mida: mb(e.bytes), total: mb(e.total), p: Math.round((e.bytes / e.total) * 100) })
    : T_('Descarregant: {mida}', { mida: mb(e.bytes) }));
});
posaPaquets().catch((e) => console.warn('Paquets:', e));
let manifestRutes = null, rutesOcupat = null;
async function pintaPaqRutes() {
  const box = $('#rutes-paq');
  if (!NATIU) { box.innerHTML = `<p class="suau petit">${esc(T_('Les rutes sense connexió van a l\'app d\'Android.'))}</p>`; return; }
  if (!manifestRutes) {
    box.innerHTML = `<p class="suau petit">${esc(T_('Buscant…'))}</p>`;
    try { manifestRutes = JSON.parse(await text(RUTES_URL, 15000)); } catch { box.innerHTML = `<p class="suau petit">${esc(T_('No es pot cercar ara (sense connexió?).'))}</p>`; return; }
  }
  const inst = new Map(instalRutes().map((p) => [p.id, p]));
  box.innerHTML = (manifestRutes.paquets || []).map((p) => {
    const i = inst.get(p.id), mida = p.rutes.bytes + (p.cerca?.bytes || 0);
    const b = rutesOcupat === p.id ? `<button data-atura="${esc(p.id)}">${esc(T_('Atura'))}</button>`
      : i && !(p.data > i.data) ? `<button data-esborra="${esc(p.id)}">${esc(T_('Esborra'))}</button>`
      : `<button class="pri" data-baixa="${esc(p.id)}"${rutesOcupat ? ' disabled' : ''}>${esc(i ? T_('Actualitza') : T_('Descarrega'))}</button>`;
    return `<div class="paquet"><span><b>${esc(T_(p.nom))}</b><small>${mb(mida)}${i ? ' · ' + esc(T_('al mòbil')) : ''}</small></span>${b}</div>`;
  }).join('') || `<p class="suau petit">${esc(T_('Encara no n\'hi ha cap.'))}</p>`;
  const busca = (id) => manifestRutes.paquets.find((p) => p.id === id);
  box.querySelectorAll('[data-baixa]').forEach((b) => b.addEventListener('click', () => baixaRutes(busca(b.dataset.baixa))));
  box.querySelectorAll('[data-esborra]').forEach((b) => b.addEventListener('click', () => esborraRutes(busca(b.dataset.esborra))));
  box.querySelectorAll('[data-atura]').forEach((b) => b.addEventListener('click', () => {
    const p = busca(b.dataset.atura); for (const f of [p.id + '.tar', p.id + '.cerca.tsv']) NP.mapes.atura({ fitxer: f }).catch(() => {});
  }));
}
let rutesPart = '';
// «de Espanya» → «d'Espanya» (en català, davant de vocal o hac)
const elideix = (t) => (I18N.llengua === 'ca' ? t.replace(/ de (?=[AEIOUÀÈÉÍÒÓÚaeiouàèéíòóúHh])/g, " d'") : t);
async function baixaRutes(p) {
  if (!p || rutesOcupat) return;
  const mida = p.rutes.bytes + (p.cerca?.bytes || 0);
  // En unir els trossos, un tros i el fitxer sencer conviuen un moment
  const cal = mida + Math.max(0, ...(p.rutes.parts || []).map((t) => t.bytes));
  try { const { lliure } = await NP.mapes.espai(); if (lliure < cal * 1.1) { alert(T_('No hi ha prou espai al mòbil (cal {cal}).', { cal: mb(cal) })); return; } } catch {}
  if (!confirm(elideix(T_('Baixar les rutes i la cerca de {nom} ({mida})? Fes-ho amb WiFi: pot trigar una estona.', { nom: T_(p.nom), mida: mb(mida) })))) return;
  rutesOcupat = p.id; pintaPaqRutes();
  const info = (t) => { $('#rutes-info').textContent = t; };
  try {
    await NP.rutes.tanca().catch(() => {});
    if (p.rutes.parts) {
      // Paquets de més de 2 GB: trossos (GitHub no admet fitxers més grans) que s'uneixen al mòbil.
      // Un tros que ja hi és sencer (d'un intent anterior) no es torna a baixar.
      const ja = await NP.mapes.llista().then((r) => r.fitxers || []).catch(() => []);
      const noms = p.rutes.parts.map((_, i) => `${p.id}.tar.${i}`);
      for (let i = 0; i < p.rutes.parts.length; i++) {
        const t = p.rutes.parts[i];
        if (ja.some((f) => f.fitxer === noms[i] && f.bytes === t.bytes)) continue;
        rutesPart = T_('Part {n} de {total} ·', { n: i + 1, total: p.rutes.parts.length });
        info(rutesPart);
        await NP.mapes.descarrega({ url: t.url, fitxer: noms[i], versio: p.data });
      }
      rutesPart = ''; info(T_('Preparant les rutes…'));
      await NP.mapes.uneix({ fitxers: noms, desti: p.id + '.tar' });
    } else await NP.mapes.descarrega({ url: p.rutes.url, fitxer: p.id + '.tar', versio: p.data });
    if (p.cerca) await NP.mapes.descarrega({ url: p.cerca.url, fitxer: p.id + '.cerca.tsv', versio: p.data });
    localStorage.setItem('xm.rutes', JSON.stringify([...instalRutes().filter((x) => x.id !== p.id),
      { id: p.id, bounds: p.bounds, data: p.data, tar: p.id + '.tar', cerca: p.cerca ? p.id + '.cerca.tsv' : null }]));
    info(T_('{nom}: descarregat.', { nom: T_(p.nom) }));
  } catch (e) { info(/aturat/.test(String(e?.message || e)) ? T_('Descàrrega aturada.') : T_('No s\'ha pogut descarregar (sense connexió?).')); }
  rutesOcupat = null; pintaPaqRutes();
}
async function esborraRutes(p) {
  if (!p || !confirm(elideix(T_('Vols esborrar les rutes sense connexió de {nom}?', { nom: T_(p.nom) })))) return;
  await NP.rutes.tanca().catch(() => {});
  for (const f of [p.id + '.tar', p.id + '.cerca.tsv']) { try { await NP.mapes.esborra({ fitxer: f }); } catch {} }
  localStorage.setItem('xm.rutes', JSON.stringify(instalRutes().filter((x) => x.id !== p.id)));
  pintaPaqRutes();
}
$('#a-peatges').addEventListener('change', () => { opc.peatges = AJ.peatges; });
$('#a-mode').addEventListener('change', (e) => { AJ.mode = e.target.value; desaAj(); const m = modeAra(map.getCenter()); if (m !== modeMapa) { modeMapa = m; pintaNit(); map.setStyle(estilX(m, I18N.llengua)); } });
$('#a-idioma').addEventListener('change', (e) => { AJ.idioma = e.target.value; desaAj(); localStorage.setItem('idioma', e.target.value); location.reload(); });
/* -------------------- Còpia de seguretat: els llocs desats i els ajustos en un fitxer -------------------- */
const copiaTxt = (t) => { const e = $('#copia-txt'); e.textContent = t; e.hidden = !t; };
/** El codi secret de la comunitat, els mapes baixats i on és aparcat el cotxe no hi van. */
const fesCopia = () => JSON.stringify({ app: 'xoriguer-mapes', copia: 1, versio: VERSIO, data: new Date().toISOString(), llocs: LLOCS, semafors: SEMS, ajustos: AJ, viatges: viatges() }, null, 1);
/** Desa un text en un fitxer (al mòbil, l'usuari tria on). Fals si ho cancel·la. */
async function desaText(nom, text) {
  if (NATIU) return !!(await NP.sistema.desaFitxer({ nom, text })).desat;
  const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([text], { type: 'application/json' })); a.download = nom; a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 10000);
  return true;
}
async function desaCopia() {
  const d = new Date(), nom = `Mapes-copia-${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}.json`, text = fesCopia();
  try {
    if (!await desaText(nom, text)) return;
    copiaTxt(T_('Còpia desada: {n}', { n: nom }));
  } catch { copiaTxt(T_('No s\'ha pogut desar la còpia.')); }
}
/** Recupera una còpia. El fitxer ve de fora: NAV.llegeixCopia només en deixa passar el que té la forma que toca. Els llocs que
 *  ja hi ha al mòbil no es perden: s'hi afegeixen els de la còpia (Casa i Feina, si la còpia en porta, són les de la còpia). */
async function recuperaCopia(text) {
  let c = null;
  try { c = NAV.llegeixCopia(text, { ...AJ_DEF, neural: true, edificis3d: true, veuNativa: '' }); } catch {}
  if (!c) { copiaTxt(T_('Aquest fitxer no és una còpia de Mapes.')); return; }
  for (const l of c.llocs.pref) if (!Object.hasOwn(CATS_DESA, l.cat)) delete l.cat;
  const n = c.llocs.pref.length + (c.llocs.casa ? 1 : 0) + (c.llocs.feina ? 1 : 0);
  if (!confirm(T_('La còpia porta {n} llocs desats. Vols recuperar-los, amb els ajustos? Els llocs que ja tens no s\'esborren.', { n }))) return;
  const uneix = (a, b) => [...a, ...b].filter((x, i, v) => v.findIndex((y) => igual(x, y)) === i);
  LLOCS = { ...LLOCS, casa: c.llocs.casa || LLOCS.casa, feina: c.llocs.feina || LLOCS.feina, pref: uneix(LLOCS.pref, c.llocs.pref), rec: uneix(LLOCS.rec, c.llocs.rec).slice(0, 10) };
  desaLlocs();
  localStorage.setItem('xm.semafors', JSON.stringify([...SEMS, ...c.semafors.filter((s) => !SEMS.some((x) => NAV.dist(x, s) < 25))].slice(-500)));
  if (!viatges().length && c.viatges.length) localStorage.setItem('xm.viatges', JSON.stringify(c.viatges));
  AJ = { ...AJ, ...c.ajustos }; desaAj(); localStorage.setItem('idioma', AJ.idioma);
  try { sessionStorage.setItem('xm.recuperat', String(n)); } catch {}
  location.reload();
}
$('#b-copia').addEventListener('click', desaCopia);
const noLlegit = () => copiaTxt(T_('No s\'ha pogut llegir el fitxer.'));
$('#b-recupera').addEventListener('click', async () => {
  if (!NATIU) { $('#f-copia').value = ''; $('#f-copia').click(); return; }
  let r; try { r = await NP.sistema.obreFitxer(); } catch { noLlegit(); return; }
  if (r.text != null) recuperaCopia(r.text);
});
$('#f-copia').addEventListener('change', async (e) => {
  const f = e.target.files[0]; if (!f) return;
  let t; try { t = f.size < 3e6 ? await f.text() : ''; } catch { noLlegit(); return; }
  recuperaCopia(t);
});
try { const n = sessionStorage.getItem('xm.recuperat'); if (n != null) { sessionStorage.removeItem('xm.recuperat'); setTimeout(() => toast(T_('Còpia recuperada: {n} llocs i els ajustos.', { n }), 6000), 1200); } } catch {}
$('#b-prova-veu').addEventListener('click', () => {
  const s = silenci, pa = AJ.parla; silenci = false; if (pa === 'res') AJ.parla = 'tot';
  const p = { tipus: 'off ramp', mod: 'slight right', exit: '22', nom: '', ref: '', dest: { refs: [], llocs: ['Pla de Palau'] },
    carrils: [{ bo: false }, { bo: true }, { bo: true }] };
  diu(() => NAV.frase(p, 800, 'lluny', T_, LOC()), 'radar');
  silenci = s; AJ.parla = pa;
  if (pa === 'res') toast(T_('A «Què diu» hi tens «Res»: durant la ruta no parlarà.'), 5000);
});
$('#versio').textContent = T_('Versió {v}', { v: VERSIO });
// «Busca actualitzacions»: el mateix que es fa sol en obrir l'app, però ara i dient-ne el resultat (si n'hi ha, surt l'avís)
$('#b-actualitza').addEventListener('click', async () => {
  const b = $('#b-actualitza'), txt = $('#actualitza-txt');
  if (!window.XActualitza?.natiu) return;
  b.disabled = true;
  try { await window.XActualitza.comprova(true, (s) => { txt.hidden = !s; txt.textContent = s || ''; }); } finally { b.disabled = false; }
});
// Proves: 7 tocs a la versió per fer servir un altre manifest de rutes sense connexió (p. ex. l'ordinador per «adb reverse»)
let tocsVersio = 0;
$('#versio').addEventListener('click', () => {
  if (++tocsVersio < 7) return;
  tocsVersio = 0;
  const u = prompt('Manifest de rutes (buit = el normal):', localStorage.getItem('xm.rutesProves') || '');
  if (u === null) return;
  if (u.trim()) localStorage.setItem('xm.rutesProves', u.trim()); else localStorage.removeItem('xm.rutesProves');
  location.reload();
});

/* -------------------- Cerca per veu (micròfon de la cerca): «casa», «feina», «gasolinera» o qualsevol lloc -------------------- */
async function escolta() {
  if (NATIU) { const r = await NP.sistema.escolta({ idioma: LOC() }); return r?.text || ''; }
  const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
  if (!SR) throw new Error('sense');
  return await new Promise((ok, ko) => {
    const r = new SR(); r.lang = LOC(); r.interimResults = false; r.maxAlternatives = 1;
    r.onresult = (e) => ok(e.results[0][0].transcript); r.onerror = (e) => ko(e.error); r.onend = () => ok('');
    r.start();
  });
}
const sensAccents = (t) => t.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[.,!?¿¡]/g, '').trim();
/** Va a un lloc sense passar per la previsió (veu, Android Auto): calcula la ruta i comença a navegar. */
async function vesDirecte(l) {
  if (nav) acaba();
  await previsio({ ...l });
  for (let i = 0; i < 60 && !(prev?.rt); i++) await new Promise((r) => setTimeout(r, 250));
  if (prev?.rt) { comenca(false); return true; }
  toast(T_('No he trobat cap ruta fins a {n}.', { n: l.nom || '' }), 5000);
  return false;
}
const respon = (f) => { resposta(f()); diu(f, 'radar'); };
/* L'última llista que s'ha dit per veu (hotels, parades, aparcaments, contactes): per «el segon», «una altra»… */
let LLISTA = null;
const llista = (tipus, items, idx = -1, extra = {}) => { LLISTA = { tipus, items, idx, t: Date.now(), ...extra }; };
async function triaLlista(o, respon) {
  const L = LLISTA && Date.now() - LLISTA.t < 180000 ? LLISTA : null;
  if (!L || !L.items.length) { respon(() => T_('No t\'he entès.')); return; }
  if (o.n === 'millor') {
    if (L.tipus !== 'hotels') { respon(() => T_('No t\'he entès.')); return; }
    const amb = L.items.filter((x) => x.estrelles);
    if (!amb.length) { respon(() => T_('No tinc la valoració d\'aquests hotels. Per anar-hi, digues «el primer», «el segon» o el nom.')); return; }
    const m = amb.reduce((a, b) => (b.estrelles > a.estrelles ? b : a));
    L.idx = L.items.indexOf(m); L.t = Date.now();
    respon(() => T_('El que té més estrelles és {n}: {e} estrelles, a {d}. Vols anar-hi? Digues «Ei Xavi, aquest».', { n: m.nom, e: m.estrelles, d: NAV.distVeu(m.d, T_, LOC()) }));
    return;
  }
  const i = o.n === -1 ? L.idx + 1 : o.n === 'aquest' ? Math.max(0, L.idx) : o.n;
  const x = L.items[i];
  if (!x) { respon(() => T_('No n\'hi ha cap altre.')); return; }
  L.t = Date.now();
  if (L.tipus === 'truca') { L.idx = i; return ordreSenseRuta({ accio: 'truca', q: x }); }
  if (L.tipus === 'avisa') { L.idx = i; return ordreSenseRuta({ accio: 'avisa', q: x, text: L.text }); }
  if (L.tipus === 'hotels') {
    L.idx = i;
    if (nav) { respon(() => T_('Canvio la destinació: {n}.', { n: x.nom })); vesDirecte({ nom: x.nom, lon: x.lon, lat: x.lat, lloc: x.lloc || '' }); }
    else previsio({ nom: x.nom, lon: x.lon, lat: x.lat, lloc: x.lloc || '' });
    return;
  }
  if (L.tipus === 'aparca') {
    L.idx = i;
    if (nav) anaAparcament(x, x.nom || T_('Aparcament'), () => T_('Et porto a {n}, a {d} de la destinació.', { n: x.nom || T_('Aparcament'), d: NAV.distVeu(x.d, T_, LOC()) }));
    else previsio({ nom: x.nom || T_('Aparcament'), lon: x.lon, lat: x.lat, lloc: T_('Aparcament') });
    return;
  }
  if (L.tipus === 'parada' && nav) {
    // Treu la parada d'abans (si encara hi és) i posa la nova
    const vell = L.items[L.idx], igual = (a) => a && vell && Math.abs(a.lon - vell.lon) < 1e-6 && Math.abs(a.lat - vell.lat) < 1e-6;
    if (vell) {
      if (nav.mes?.length && igual(nav.mes[nav.mes.length - 1])) nav.mes.pop();
      else if (igual(nav.parada)) nav.parada = nav.mes?.length ? nav.mes.shift() : null;
    }
    L.idx = i;
    const al = nav.pr?.al || (sim ? sim.al : 0), nom = x.nom || T_(L.nomCat);
    respon(() => T_('Canvio la parada: {n}, a {d}.', { n: nom, d: NAV.distVeu(Math.max(0, x.al - al), T_, LOC()) }));
    afegeixParada({ nom, lon: x.lon, lat: x.lat });
  }
}

/** Pregunta per veu i escolta la resposta sense haver de dir «Ei Xavi» (amb el botó a la pantalla, per si de cas). */
async function pregunta(o, text) {
  proposta(o);
  await parlaIEspera(text);
  if (NATIU && NP.escolta && propActiva === o) { microGran(true); NP.escolta.escoltaOrdre({ idioma: llVeu() }).catch(() => microGran(false)); }
}

/** Llocs per a un nom dit per veu (com el cercador; sense connexió, els baixats). */
async function cercaLlocs(q0) {
  const c = jo ? { lat: jo.lat, lng: jo.lon } : map.getCenter(), q = netejaNum(q0);
  let l = [];
  if (!navigator.onLine) { try { l = await cercaLocal(q, c); } catch {} }
  else { try { l = await cercaPhoton(q, c); } catch { try { l = await cercaNominatim(q, c); } catch { try { l = await cercaLocal(q, c); } catch {} } } l = await ambPortals(q, c, l); }
  return ambOverture(q, c, l);
}
/** L'hora dita, la propera vegada que arriba: «a les 9» a les 15 h vol dir les 21 h; si ja ha passat, demà. */
function dataHora(o) {
  const ara = Date.now();
  let h = o.h;
  if (o.part === 'tarda' && h < 12) h += 12;
  if (o.part === 'mati' && h === 12) h = 0;
  for (const x of o.part || h >= 12 ? [h] : [h, h + 12]) { const c = new Date(); c.setHours(x, o.m, 0, 0); if (c.getTime() > ara + 60000) return c; }
  const d = new Date(); d.setDate(d.getDate() + 1); d.setHours(h, o.m, 0, 0); return d;
}
/** «Vull ser a Lleida a les 9»: a quina hora has de sortir (amb el trànsit) i, si vols, t'ho recorda.
 *  Amb ruta i sense lloc («vull arribar a les 9»): si hi arribes a temps. */
async function arribarA(o) {
  const quan = dataHora(o);
  if (!o.q || (nav && nav.lloc && sensAccents(nav.lloc.nom || '').includes(sensAccents(o.q)))) {
    if (!nav) { respon(() => T_('On vols arribar? Pots dir, per exemple, «vull ser a Lleida a les 9».')); return; }
    const pr = nav.pr || { al: sim ? sim.al : 0 }, a = NAV.arribada(nav.rt, pr.al), dif = Math.round((quan - a.hora) / 60000);
    respon(() => (dif >= 0 ? T_('Arribaràs a les {h}, {m} minuts abans de les {o}.', { h: hora(a.hora), m: dif, o: hora(quan) })
      : T_('Arribaràs a les {h}, {m} minuts tard.', { h: hora(a.hora), m: -dif })));
    return;
  }
  if (nav) { respon(() => T_('Quan acabis aquesta ruta, torna-m\'ho a demanar i et diré a quina hora has de sortir.')); return; }
  const qn = sensAccents(o.q);
  let l = /^(casa|a casa|casa meva|home|maison|etxe|etxea)$/.test(qn) ? LLOCS.casa
    : /^(feina|la feina|trabajo|el trabajo|travail|work|office|oficina|lana|traballo)$/.test(qn) ? LLOCS.feina
    : LLOCS.pref.find((x) => sensAccents(x.nom || '') === qn);
  if (!l) { try { l = (await cercaLlocs(o.q))[0]; } catch {} }
  if (!l) { respon(() => T_('No he trobat {q}.', { q: o.q })); return; }
  await previsio({ ...l });
  if (!prev?.rt) { respon(() => T_('No s\'ha pogut calcular la ruta.')); return; }
  horaMode = 'arr';
  $('#hm-arr').setAttribute('aria-checked', 'true'); $('#hm-surt').setAttribute('aria-checked', 'false'); $('#hora-etq').textContent = T_('Arribada');
  $('#hora-arr').value = String(quan.getHours()).padStart(2, '0') + ':' + String(quan.getMinutes()).padStart(2, '0');
  $('#hora-cos').hidden = false;
  pintaHora();
  const txt = $('#hora-txt').textContent;
  if ($('#b-recorda').hidden) { respon(() => txt); return; }
  pregunta({ titol: T_('Vols que t\'avisi a l\'hora de sortir?'), nom: l.nom, det: txt, si: T_('Avisa\'m'), gran: true, ms: 0, fer: () => $('#b-recorda').click() },
    () => txt + ' ' + T_('Vols que t\'avisi a l\'hora de sortir?'));
}
/** Ordres de veu que també valen sense ruta (i les que, sense ruta, només poden dir-ho). */
async function ordreSenseRuta(o) {
  const respon = (f) => { resposta(f()); diu(f, 'radar'); };
  switch (o.accio) {
    case 'onSoc': {
      const p = posActual();
      if (!p) { respon(() => T_('Encara no sé on ets: espera que el GPS trobi la posició.')); return; }
      const via = nav ? $('#via-actual').textContent.trim() : '';
      let lloc = '';
      try {
        const j = await json(`https://photon.komoot.io/reverse?lat=${p.lat.toFixed(5)}&lon=${p.lon.toFixed(5)}&limit=1`, {}, 6000);
        const q = j?.features?.[0]?.properties || {};
        const carrer = [q.street || (q.osm_key === 'highway' ? q.name : ''), q.housenumber].filter(Boolean).join(' ');
        lloc = [via && !carrer ? '' : carrer, q.city || q.town || q.village || q.locality || q.district || q.county].filter(Boolean).join(', ');
      } catch {}
      if (via && lloc) respon(() => T_('Ets a {via}, a prop de {lloc}.', { via, lloc }));
      else if (lloc || via) respon(() => T_('Ets a {lloc}.', { lloc: lloc || via }));
      else respon(() => T_('Ara no puc saber el nom del lloc: em cal internet.'));
      return;
    }
    case 'avisa': {
      if (!NATIU) { respon(() => T_('Això només es pot fer a l\'app del mòbil.')); return; }
      let r;
      try { r = await NP.sistema.truca({ nom: o.q, nomes: true }); } catch { respon(() => T_('No he pogut enviar el missatge.')); return; }
      if (r.permis === false) { respon(() => T_('Per enviar missatges, accepta a la pantalla el permís de contactes, i torna-m\'ho a dir.')); return; }
      if (r.cap) { respon(() => T_('No he trobat {n} als contactes.', { n: o.q })); return; }
      if (r.dubte) {
        llista('avisa', r.dubte, -1, { text: o.text });
        respon(() => T_('Tens {l}. Quin vols? Digues «el primer», «el segon» o el nom complet.', { l: r.dubte.join(', ') }));
        return;
      }
      const ps = await NP.sistema.sms({}).catch(() => null);
      if (ps?.permis === false) { respon(() => T_('Per enviar missatges, accepta a la pantalla el permís, i torna-m\'ho a dir.')); return; }
      // El text: el que has dit i, si vas amb ruta, l'hora d'arribada
      let text = o.text ? o.text.charAt(0).toUpperCase() + o.text.slice(1) + '.' : '';
      if (nav) {
        const a = NAV.arribada(nav.rt, nav.pr ? nav.pr.al : 0);
        text = (text ? text + ' ' : '') + T_('Arribaré cap a les {h}.', { h: hora(a.hora) });
      }
      if (!text) text = T_('Ara condueixo. Et dic alguna cosa aviat.');
      pregunta({ titol: T_('Missatge (SMS)'), nom: r.nom, det: text, si: T_('Envia'), ms: 15000,
        fer: () => NP.sistema.sms({ num: r.num, text }).then((x) => toast(x.obert ? T_('Prem «Envia» per enviar-lo.') : T_('Missatge enviat a {n}.', { n: r.nom }), 4000)).catch(() => respon(() => T_('No he pogut enviar el missatge.'))) },
        () => T_('Envio a {n}: {t} D\'acord?', { n: r.nom, t: text }));
      return;
    }
    case 'truca': {
      if (!NATIU) { respon(() => T_('Això només es pot fer a l\'app del mòbil.')); return; }
      let r;
      try { r = await NP.sistema.truca({ nom: o.q, nomes: true }); } catch { respon(() => T_('No he pogut trucar.')); return; }
      if (r.permis === false) respon(() => T_('Per trucar, accepta a la pantalla el permís de contactes i trucades, i torna-m\'ho a dir.'));
      else if (r.cap) respon(() => T_('No he trobat {n} als contactes.', { n: o.q }));
      else if (r.dubte) {
        llista('truca', r.dubte);
        respon(() => T_('Tens {l}. Quin vols? Digues «el primer», «el segon» o el nom complet.', { l: r.dubte.join(', ') }));
      } else {
        // Confirmació: si Google entén malament un nom, no ha de trucar a qui no toca
        pregunta({ titol: T_('Trucar'), nom: r.nom, det: r.num || '', si: T_('Truca'), ms: 15000,
          fer: () => NP.sistema.truca({ num: r.num, nom: r.nom }).then(() => toast(T_('Trucant a {n}…', { n: r.nom }), 4000)).catch(() => respon(() => T_('No he pogut trucar.'))) },
          () => T_('Truco a {n}?', { n: r.nom }));
      }
      return;
    }
    case 'volum': {
      if (!NATIU) { respon(() => T_('Això només es pot fer a l\'app del mòbil.')); return; }
      const r = await NP.sistema.volum({ fes: o.fes }).catch(() => null);
      if (r) toast(T_('Volum: {v} de {m}', { v: r.nivell, m: r.max }), 2500);
      return;
    }
    case 'musica': {
      if (!NATIU) { respon(() => T_('Això només es pot fer a l\'app del mòbil.')); return; }
      const r = await NP.sistema.musica({ fes: o.fes }).catch(() => null);
      if (o.fes !== 'pausa' && r && !r.sona) respon(() => T_('No hi ha cap app de música oberta. Obre-la un cop i després ja la podré engegar.'));
      return;
    }
    case 'silenci': respon(() => T_('D\'acord, callo.')); setTimeout(() => { if (!silenci) canviaVeu(); }, 1800); return;
    case 'parla': if (silenci) canviaVeu(); respon(() => T_('Torno a parlar.')); return;
    case 'informa':
      if (await informa(o.tipus)) respon(() => T_('Avís enviat: {t}. Gràcies!', { t: T_(TITOL_GENT[o.tipus]) }));
      return;
    case 'evita': {
      opc.peatges = true; if (o.autopistes) opc.autopistes = true;
      $('#x-peatges')?.setAttribute('aria-pressed', 'true');
      respon(() => o.autopistes ? T_('D\'acord: sense autopistes ni peatges.') : T_('D\'acord: sense peatges.'));
      if (nav) { nav.recalc = 0; recalcula(posActual(), true); } else if (prev) recalculaPrev();
      return;
    }
    case 'aparca': {
      const l = nav ? nav.lloc : posActual();
      if (!l) { respon(() => T_('No sé on ets.')); return; }
      let a = [];
      try { a = await aparcamentsA(l.lon, l.lat, 900); } catch {}
      if (!a.length) { respon(() => T_('No he trobat cap aparcament a prop.')); return; }
      const x = a[0], nom = x.nom || T_('Aparcament');
      llista('aparca', a, 0);
      if (nav) {
        if (x.d < 40) { respon(() => T_('La destinació ja és un aparcament.')); return; }
        anaAparcament(x, nom, () => T_('Et porto a {n}, a {d} de la destinació.', { n: nom, d: NAV.distVeu(x.d, T_, LOC()) }));
      } else previsio({ nom, lon: x.lon, lat: x.lat, lloc: T_('Aparcament') });
      return;
    }
    default: respon(() => T_('Primer digues on vols anar.'));
  }
}

/** «Quin temps farà a la destinació?»: la previsió d'Open-Meteo a l'hora d'arribada. */
const CEL = (c) => c === 0 ? 'cel serè' : c <= 2 ? 'alguns núvols' : c === 3 ? 'ennuvolat' : c <= 48 ? 'boira' : c <= 57 ? 'plugim'
  : c <= 67 ? 'pluja' : c <= 77 ? 'neu' : c <= 82 ? 'xàfecs' : c <= 86 ? 'neu' : 'tempesta';
async function meteoDesti() {
  const l = nav.lloc, al = nav.pr?.al || (sim ? sim.al : 0), arr = NAV.arribada(nav.rt, al).hora;
  try {
    const j = await json(`https://api.open-meteo.com/v1/forecast?latitude=${l.lat.toFixed(3)}&longitude=${l.lon.toFixed(3)}&hourly=weather_code,temperature_2m,precipitation_probability&forecast_days=2&timeformat=unixtime&timezone=GMT`, {}, 10000);
    const h = j.hourly; let k = h.time.findIndex((t) => t * 1000 > +arr) - 1; if (k < 0) k = 0;
    const pp = h.precipitation_probability?.[k];
    respon(() => T_('A {n}, cap a les {h}: {cel}, {t} graus.', { n: (l.nom || '').split(',')[0], h: hora(arr), cel: T_(CEL(h.weather_code[k])), t: Math.round(h.temperature_2m[k]) })
      + (pp >= 40 ? ' ' + T_('Probabilitat de pluja: {p} per cent.', { p: pp }) : ''));
  } catch { respon(() => T_('Ara no puc saber el temps: mira la connexió.')); }
}
/** «Busca hotels»: els tres més a prop de la destinació; per anar-hi, «porta'm a» i el nom. */
/** Hotels d'OpenStreetMap a menys de `radi` metres, amb les estrelles (categoria oficial) quan les té. */
async function hotelsA(lon, lat, radi) {
  const dg = radi / 111000, dl = dg / Math.cos(lat * Math.PI / 180);
  const vb = [lon - dl, lat + dg, lon + dl, lat - dg].map((x) => x.toFixed(5)).join(',');
  const r = await json(`https://nominatim.openstreetmap.org/search?q=hotel&viewbox=${vb}&bounded=1&limit=40&format=jsonv2&extratags=1&accept-language=${I18N.llengua}`, {}, 10000);
  return r.filter((x) => x.name).map((x) => ({ nom: x.name.split(';')[0], lon: +x.lon, lat: +x.lat, d: NAV.dist([lon, lat], [+x.lon, +x.lat]),
    estrelles: parseInt((x.extratags || {}).stars, 10) || 0 }));
}
const textHotel = (x) => x.estrelles ? T_('{n}, {e} estrelles, a {d}', { n: x.nom, e: x.estrelles, d: NAV.distVeu(x.d, T_, LOC()) }) : T_('{n}, a {d}', { n: x.nom, d: NAV.distVeu(x.d, T_, LOC()) });
async function hotelsDesti() {
  const l = nav.lloc, c = { lat: l.lat, lng: l.lon };
  let r = [];
  try { r = await hotelsA(l.lon, l.lat, 5000); if (!r.length) r = await hotelsA(l.lon, l.lat, 20000); } catch {}
  if (!r.length) { try { r = await cercaPhoton('hotel', c); } catch {} r = r.map((x) => ({ ...x, d: NAV.dist([l.lon, l.lat], [x.lon, x.lat]) })).filter((x) => x.nom && x.d < 20000); }
  r = r.sort((a, b) => a.d - b.d).slice(0, 3);
  if (!r.length) { respon(() => T_('No he trobat cap hotel a prop de la destinació.')); return; }
  llista('hotels', r);
  respon(() => T_('Hotels a prop de la destinació: {l}. Per anar-hi, digues «el primer», «el segon» o el nom.', { l: r.map(textHotel).join('; ') }));
}
/** Ordres de veu (micròfon o «Ei Xavi»). Fora de la ruta, qualsevol text és una cerca; durant la ruta, les ordres. */
async function ordreVeu(t, xavi = false) {
  if (WA.dialeg) return dialegMissatge(t || '');
  if (propActiva) {
    const r = sensAccents(t);
    if (/^(si|vale|ok|okay|d'acord|dacord|endavant|anem|para|para-hi|yes|yeah|yep|sure|oui|bai|claro|clar|correcte|correcto|exacte|exacto|perfecte|perfecto|truca|trucar|llama|call|ves-hi|ves|vamos|go|venga|som-hi|of course|bien sur|ados|vale vale)\b/.test(r)) { $('#prop-si').click(); return; }
    if (/^(no|non|ez|deixa|deja)\b/.test(r)) { tancaProposta(); respon(() => T_('D\'acord.')); return; }
  }
  // La ràdio o una conversa que s'ha pres per «Ei Xavi»: es diu a la pantalla, no en veu alta, i no es fa res
  if (xavi && !LLISTA && NAV.xerrada(t)) { toast(T_('No t\'he entès.'), 3000); return; }
  let o = NAV.interpretaOrdre(t, llVeu());
  const fresca = LLISTA && Date.now() - LLISTA.t < 180000;
  if (o.accio === 'tria') return triaLlista(o, respon);
  if (fresca && LLISTA.tipus === 'parada' && o.accio === 'parada' && o.cat === LLISTA.cat && Date.now() - LLISTA.t < 90000) return triaLlista({ n: -1 }, respon);
  if (fresca && LLISTA.tipus === 'truca' && o.accio === 'desti' && !o.verb) o = { accio: 'truca', q: o.q };
  if (fresca && LLISTA.tipus === 'avisa' && o.accio === 'desti' && !o.verb) o = { accio: 'avisa', q: o.q, text: LLISTA.text };
  const desat = (l, nom) => {
    if (!l) { respon(() => T_('Encara no has desat {n}.', { n: T_(nom) })); return; }
    if (nav || xavi) { respon(() => (nav ? T_('Canvio la destinació: {n}.', { n: l.nom }) : T_('Anem a {n}.', { n: l.nom }))); vesDirecte(l); } else previsio({ ...l });
  };
  // Sense internet no es poden buscar llocs ni calcular rutes noves: millor dir-ho clar que «no he trobat…»
  if (!navigator.onLine && nav && ['desti', 'casa', 'feina', 'parada'].includes(o.accio) && (o.accio === 'parada' || !paquetRutes([[posActual().lon, posActual().lat]]))) {
    respon(() => T_('Ara no hi ha connexió: per canviar la ruta o afegir una parada em cal internet. La ruta actual continua.'));
    return;
  }
  if (o.accio === 'aparcat') { if (nav) respon(() => APARCAT ? T_('Has aparcat {t}.', { t: textAparcat() }) : T_('No sé on has aparcat.')); else mostraAparcat(true); return; }
  if (o.accio === 'casa') return desat(LLOCS.casa, 'Casa');
  if (o.accio === 'feina') return desat(LLOCS.feina, 'Feina');
  // Ordres que no depenen d'anar amb ruta: sense ruta no s'han de buscar com si fossin un lloc
  const SENSE_RUTA = ['truca', 'musica', 'volum', 'silenci', 'parla', 'informa', 'aparca', 'evita', 'queHiHa', 'recalcula', 'meteo', 'hotels', 'acaba', 'temps'];
  if (o.accio === 'arribarA') return arribarA(o);
  if (o.accio === 'onSoc' || o.accio === 'avisa') return ordreSenseRuta(o);
  if (!nav && SENSE_RUTA.includes(o.accio)) return ordreSenseRuta(o);
  // Sense ruta, amb «Ei Xavi» (al cotxe): «porta'm a…» surt directament, sense haver de tocar la pantalla
  if (!nav && !(xavi && o.accio === 'desti' && o.verb)) {
    const pref = LLOCS.pref.find((l) => sensAccents(l.nom || '') === sensAccents(o.q || t));
    if (pref) { previsio({ ...pref }); return; }
    $('#cerca').value = o.accio === 'desti' ? o.q : t; mostraDesats(); amagaDesats(); cerca(true);
    return;
  }
  switch (o.accio) {
    case 'respon': return respondreA(o.q);
    case 'missatges': {
      if (!WA.darrer) { respon(() => T_('No hi ha cap missatge de WhatsApp.')); return; }
      WA.ocupat = true; try { await llegeixMissatge(WA.darrer, true); } finally { if (!WA.dialeg) WA.ocupat = false; }
      return;
    }
    case 'audio': {
      const m = WA.recents.find((x) => x.audio);
      if (!m) { respon(() => T_('No hi ha cap àudio de WhatsApp.')); return; }
      WA.ocupat = true; try { await llegeixMissatge(m, true); } finally { if (!WA.dialeg) WA.ocupat = false; }
      return;
    }
    case 'silenci':
      respon(() => T_('D\'acord, callo.'));
      setTimeout(() => { if (!silenci) canviaVeu(); }, 1800);
      return;
    case 'parla':
      if (silenci) canviaVeu();
      respon(() => T_('Torno a parlar.'));
      return;
    case 'acaba':
      respon(() => T_('Ruta acabada.'));
      acaba();
      return;
    case 'general': $('#b-general').click(); return;
    case 'truca': case 'musica': case 'volum': case 'aparca': case 'evita': return ordreSenseRuta(o);
    case 'recalcula':
      nav.recalc = 0;
      recalcula(posActual(), true);
      return;
    case 'musica': {
      if (!NATIU) { respon(() => T_('Això només es pot fer a l\'app del mòbil.')); return; }
      // La tecla arriba quan l'avís ja ha acabat (si no, la música tornaria a baixar mentre parla)
      const r = await NP.sistema.musica({ fes: o.fes }).catch(() => null);
      if (o.fes !== 'pausa' && r && !r.sona) respon(() => T_('No hi ha cap app de música oberta. Obre-la un cop i després ja la podré engegar.'));
      return;
    }
    case 'meteo': return meteoDesti();
    case 'hotels': return hotelsDesti();
    case 'queHiHa': {
      const al = nav.pr?.al || (sim ? sim.al : 0);
      const davant = (nav.avisos || []).filter((x) => x.fi > al - 50 && x.al - al < 100000).sort((a2, b2) => a2.al - b2.al).slice(0, 3);
      if (!davant.length) { respon(() => T_('No hi ha cap avís a la ruta.')); return; }
      respon(() => davant.map((x) => T_('{t} a {d}', { t: T_(x.gent ? TITOL_GENT[x.gent] : TITOL_AVIS[x.tipus] || 'Incidència'), d: x.al - al < 50 ? T_('aquí mateix') : NAV.distVeu(x.al - al, T_, LOC()) })).join('. ') + '.');
      return;
    }
    case 'informa':
      if (nav.simula) { respon(() => T_('A la simulació no s\'envia: és només una prova.')); return; }
      if (await informa(o.tipus)) respon(() => T_('Avís enviat: {t}. Gràcies!', { t: T_(TITOL_GENT[o.tipus]) }));
      else respon(() => T_('No he pogut enviar l\'avís.'));
      return;
    case 'treuParada':
      if (nav.parada) $('#b-treu-parada').click(); else respon(() => T_('No hi ha cap parada.'));
      return;
    case 'temps': {
      const pr = nav.pr || { al: sim ? sim.al : 0 }, a = NAV.arribada(nav.rt, pr.al);
      respon(() => T_('Arribaràs a les {h}, d\'aquí a {m} minuts. Queden {d}.', { h: hora(a.hora), m: Math.max(1, Math.round(a.s / 60)), d: NAV.distVeu(a.m, T_, LOC()) }));
      return;
    }
    case 'parada': {
      const NOMS = { gas: 'gasolinera', carrega: 'carregador', descans: 'àrea de descans', menjar: 'cafè o restaurant' };
      obreParades();
      const l = await cercaParades(o.cat);
      if (!nav) return;
      if (!l || !l.length) { respon(() => T_('No he trobat cap {c} a prop de la ruta.', { c: T_(NOMS[o.cat]) })); return; }
      const al = nav.pr?.al || (sim ? sim.al : 0);
      // la més barata dels 30 km següents (o la primera), si no, la més propera
      const x = o.barata && o.cat === 'gas' ? l.filter((y) => y.al - al < 30000).sort((a2, b2) => a2.preu - b2.preu)[0] || l[0] : l[0];
      const nom = x.nom || T_(NOMS[o.cat]);
      llista('parada', l, l.indexOf(x), { nomCat: NOMS[o.cat], cat: o.cat });
      respon(() => (x.preu
        ? T_('Afegeixo {n}, a {d}: {p} euros el litre.', { n: nom, d: NAV.distVeu(x.al - al, T_, LOC()), p: x.preu.toLocaleString(LOC(), { minimumFractionDigits: 3 }) })
        : T_('Afegeixo {n}, a {d}.', { n: nom, d: NAV.distVeu(x.al - al, T_, LOC()) })));
      afegeixParada({ nom, lon: x.lon, lat: x.lat });
      return;
    }
    case 'desti': {
      if (!o.verb && xavi && t.trim().length < 6) { toast(T_('No t\'he entès.'), 3000); return; }
      if (!o.verb) { respon(() => T_('No t\'he entès. Pots dir, per exemple, «porta\'m a Tarragona».')); return; }
      const pref = LLOCS.pref.find((l) => sensAccents(l.nom || '') === sensAccents(o.q));
      if (pref) { respon(() => (nav ? T_('Canvio la destinació: {n}.', { n: pref.nom }) : T_('Anem a {n}.', { n: pref.nom }))); vesDirecte(pref); return; }
      const c = jo ? { lat: jo.lat, lng: jo.lon } : map.getCenter(), q = netejaNum(o.q);
      let l = [];
      if (!navigator.onLine) { try { l = await cercaLocal(q, c); } catch {} }
      else { try { l = await cercaPhoton(q, c); } catch { try { l = await cercaNominatim(q, c); } catch { try { l = await cercaLocal(q, c); } catch {} } } l = await ambPortals(q, c, l); } l = await ambOverture(q, c, l);
      if (!l.length) { respon(() => T_('No he trobat {q}.', { q: o.q })); return; }
      {
        // Cartell gran i fix fins que dius «sí» o «no» (o el toques): així es pot mirar amb calma si és el lloc bo
        const d = l[0], nn = [d.nom, (d.lloc || '').split(',')[0]].filter(Boolean).join(', ');
        const p = posActual(), m = p && d.lat != null ? NAV.dist([p.lon, p.lat], [d.lon, d.lat]) : null;
        const det = [d.lloc, m != null ? NAV.distText(m, LOC()) : ''].filter(Boolean).join(' · ');
        pregunta({ titol: nav ? T_('Vols canviar la destinació?') : T_('Vols anar-hi?'), nom: d.nom || nn, det, si: T_('Sí, ves-hi'), gran: true, ms: 0,
          fer: async () => { respon(() => (nav ? T_('Canvio la destinació: {n}.', { n: nn }) : T_('Anem a {n}.', { n: nn }))); if (!(await vesDirecte(d))) respon(() => T_('No s\'ha pogut calcular la ruta.')); } },
          () => (nav ? T_('He trobat {n}. Vols canviar la destinació?', { n: nn }) : T_('He trobat {n}. Hi anem?', { n: nn })));
      }
      return;
    }
    default: respon(() => T_('No t\'he entès.'));
  }
}
/* «Ei Xavi» (APK): Vosk escolta la paraula mentre es navega; l'ordre la reconeix el mòbil i la fa ordreVeu. */
let paraulaOn = false, alCotxeAra = false;
// Al cotxe (Android Auto o el Bluetooth del cotxe), «Ei Xavi» escolta encara que no hi hagi cap ruta
if (NATIU && NP.sistema?.alCotxe) {
  const miraCotxe = () => NP.sistema.alCotxe().then((r) => { alCotxeAra = !!r?.cotxe; if (!nav && !(alCotxeAra && document.hidden)) paraula(alCotxeAra); }).catch(() => {});
  setTimeout(miraCotxe, 4000); setInterval(miraCotxe, 15000);
  document.addEventListener('visibilitychange', () => { if (!document.hidden) miraCotxe(); });
}
function paraula(on) {
  if (!NATIU || !NP.escolta) return;
  on = on && AJ.paraula && (!!nav || alCotxeAra);
  if (on === paraulaOn) return;
  paraulaOn = on;
  if (on) NP.escolta.comenca({ idioma: llVeu(), titol: T_('Escoltant «Ei Xavi»'), pantallaApagada: true }).catch((e) => {
    paraulaOn = false;
    toast(String(e?.message || e).includes('permis') ? T_('Cal el permís del micròfon per escoltar «Ei Xavi».') : T_('No es pot escoltar «Ei Xavi» en aquest mòbil.'), 6000);
  });
  else NP.escolta.atura().catch(() => {});
}
if (NATIU && NP.escolta) {
  NP.escolta.addListener('paraula', () => { escoltantOrdre = true; setTimeout(() => { escoltantOrdre = false; }, 15000); try { NP.veu.calla().catch(() => {}); } catch {} microGran(true); });
  NP.escolta.addListener('ordre', (r) => {
    microGran(false);
    escoltantOrdre = false;
    if (r?.error === 'trucada') return;   // ha començat una trucada: res a dir
    if (girPendent) { const [t, tp] = girPendent; girPendent = null; setTimeout(() => diu(t, tp), r?.text ? 2500 : 0); }
    if (WA.dialeg) { dialegMissatge(r?.text || ''); return; }
    if (r?.text) { const t = propActiva || LLISTA ? r.text : NAV.millorVersio([r.text, ...(r.altres || [])], llVeu()); ordreDita = t; ordreVeu(t, true); }
    else if (nav || r?.volant) toast(T_('No t\'he sentit.'), 3000);
  });
}
$('#b-mic').addEventListener('click', async () => {
  const b = $('#b-mic'); if (b.classList.contains('escolta')) return;
  b.classList.add('escolta');
  microGran(true);
  try { const t = await escolta(); microGran(false); if (t) await ordreVeu(t); else toast(T_('No t\'he entès.')); }
  catch (e) { toast(String(e?.message || e) === 'sense' ? T_('Aquest navegador no entén la veu.') : T_('No t\'he entès.')); }
  finally { b.classList.remove('escolta'); microGran(false); }
});

/* -------------------- WhatsApp a la ruta: llegeix els missatges, fa sonar els àudios i respon dictant --------------------
   Les notificacions les llegeix MissatgesServei (cal «Accés a les notificacions»). Mai s'envia res sense un «sí» després
   d'haver llegit la resposta en veu alta. Només mentre es navega. */
const WA = { cua: [], ocupat: false, darrer: null, dialeg: null, recents: [] };
const esperesVeu = new Map();   // id de l'avís → funció a cridar quan acaba de parlar
if (NATIU) NP.veu.addListener('acabat', (e) => { const f = esperesVeu.get(e?.id); if (f) { esperesVeu.delete(e.id); f(); } });
/** Diu un text i espera que acabi (per escoltar la resposta just després). */
function parlaIEspera(f) {
  return new Promise((res) => {
    const text = typeof f === 'function' ? enVeu(f) : f;
    if (!text || silenci || AJ.parla === 'res') { res(); return; }
    let fet = false; const fi = () => { if (!fet) { fet = true; res(); } };
    setTimeout(fi, 4000 + text.length * 110);
    if (NATIU) {
      NP.veu.avisa({ text, sortida: AJ.sortida || 'auto', idioma: llVeu(), veu: AJ.veuNativa || '', neural: AJ.neural !== false ? idVeu() : '', ritme: +AJ.ritme || 1, xiulets: 0, vibra: false, volumMax: true })
        .then((r) => { if (r?.id) esperesVeu.set(r.id, fi); }).catch(fi);
      return;
    }
    if (!('speechSynthesis' in window)) { fi(); return; }
    const u = new SpeechSynthesisUtterance(text);
    u.lang = { ca: 'ca-ES', es: 'es-ES', fr: 'fr-FR', en: 'en-GB', eu: 'eu-ES', gl: 'gl-ES' }[llVeu()]; u.rate = +AJ.ritme || 1;
    u.onend = fi; u.onerror = fi;
    speechSynthesis.cancel(); speechSynthesis.speak(u);
  });
}
/** Sense emojis (el sintetitzador els diria pel nom). */
const netMissatge = (t) => String(t || '').replace(/[\u{1F000}-\u{1FAFF}\u{2600}-\u{27BF}\u{FE0F}\u{200D}]/gu, ' ').replace(/\s+/g, ' ').trim();
function missatges(on) {
  if (!on) { WA.cua = []; WA.dialeg = null; WA.ocupat = false; }
  if (!NATIU || !NP.missatges) return;
  NP.missatges.activa({ actiu: !!(on && AJ.whatsapp) }).catch(() => {});
  if (!on) NP.missatges.paraAudio().catch(() => {});
}
function missatgeNou(m) {
  if (!nav || !AJ.whatsapp || !m) return;
  WA.recents = [m, ...WA.recents.filter((x) => !(x.id === m.id && x.t === m.t))].slice(0, 20);
  WA.darrer = m;
  WA.cua.push(m);
  processaMissatges();
}
if (NATIU && NP.missatges) NP.missatges.addListener('missatge', missatgeNou);
async function processaMissatges() {
  if (WA.ocupat || WA.dialeg || !WA.cua.length || !nav) return;
  const m = WA.cua.shift();
  WA.ocupat = true;
  try { await llegeixMissatge(m, true); }
  finally { if (!WA.dialeg) { WA.ocupat = false; setTimeout(processaMissatges, 600); } }
}
async function llegeixMissatge(m, pregunta) {
  const qui = m.qui || m.xat || 'WhatsApp', enGrup = m.grup && m.xat && m.xat !== qui;
  toast(`💬 ${enGrup ? qui + ' · ' + m.xat : qui}: ${m.audio ? T_('Àudio') : netMissatge(m.text)}`, 7000);
  if (silenci || AJ.parla === 'res') return;
  if (m.audio) {
    await parlaIEspera(() => enGrup ? T_('{q} ha enviat un àudio al grup {g}.', { q: qui, g: m.xat }) : T_('{q} t\'ha enviat un àudio.', { q: qui }));
    if (AJ.waAudios && NATIU) {
      try { await NP.missatges.audio({ t: m.t, durada: m.durada || 0 }); }
      catch (e) {
        const er = String(e?.message || e);
        if (er.includes('sense-carpeta')) await parlaIEspera(() => T_('Per escoltar els àudios, tria la carpeta dels àudios de WhatsApp als Ajustos.'));
        else if (er.includes('no-trobat')) await parlaIEspera(() => T_('No he trobat l\'àudio: potser encara no s\'ha baixat.'));
      }
    }
  } else {
    const text = netMissatge(m.text);
    if (!text) return;
    await parlaIEspera(() => enGrup ? T_('{q} al grup {g}: {t}', { q: qui, g: m.xat, t: text }) : T_('Missatge de {q}: {t}', { q: qui, t: text }));
  }
  if (pregunta && m.potRespondre && AJ.waRespon && nav) {
    WA.dialeg = { fase: 'vols', m };
    await parlaIEspera(() => T_('Vols respondre?'));
    escoltaDialeg();
  }
}
function escoltaDialeg() {
  if (!WA.dialeg) return;
  if (NATIU && NP.escolta) { microGran(true); NP.escolta.escoltaOrdre({ idioma: llVeu() }).catch(() => { microGran(false); acabaDialeg(); }); return; }
  microGran(true);
  escolta().then((t) => { microGran(false); dialegMissatge(t || ''); }).catch(() => { microGran(false); dialegMissatge(''); });
}
function acabaDialeg() {
  WA.dialeg = null; WA.ocupat = false;
  setTimeout(processaMissatges, 600);
}
const SI_VEU = /^(si|sip|vale|ok|okay|d acord|dacord|endavant|clar|yes|yeah|yep|sure|oui|ouais|bai|ados|claro|venga|envia|envia l|enviar|send|send it|envoie|envoie le|bidali)\b/;
const NO_VEU = /^(no|non|nop|nope|ez|deixa|deja|deixa ho|deja lo|cancel|cancela|cancel la|res|nada|nothing|rien|ezer|ningun|non grazas)\b/;
async function dialegMissatge(text) {
  const d = WA.dialeg;
  if (!d) return;
  const r = sensAccents(text).replace(/['’]/g, ' ').replace(/\s+/g, ' ');
  const qui = d.m.qui || d.m.xat;
  if (d.fase === 'vols') {
    if (!r || NO_VEU.test(r)) return acabaDialeg();
    if (SI_VEU.test(r) && r.split(' ').length <= 3) {
      d.fase = 'dicta';
      await parlaIEspera(() => T_('Digues el missatge per a {q}.', { q: qui }));
      escoltaDialeg(); return;
    }
    d.fase = 'dicta';   // ja ha dit directament la resposta
  }
  if (d.fase === 'dicta') {
    if (!r) { await parlaIEspera(() => T_('No t\'he sentit. No responc.')); return acabaDialeg(); }
    d.text = text.trim().replace(/^./, (c) => c.toUpperCase());
    d.fase = 'confirma';
    toast(`💬 ${qui}: ${d.text}`, 9000);
    await parlaIEspera(() => T_('Envio a {q}: {t}. L\'envio?', { q: qui, t: d.text }));
    escoltaDialeg(); return;
  }
  if (d.fase === 'confirma') {
    if (r && SI_VEU.test(r) && !NO_VEU.test(r)) {
      try { await NP.missatges.respon({ id: d.m.id, text: d.text }); toast(T_('Enviat a {q}', { q: qui }), 4000); await parlaIEspera(() => T_('Enviat.')); }
      catch { await parlaIEspera(() => T_('No l\'he pogut enviar.')); }
    } else await parlaIEspera(() => T_('D\'acord, no l\'envio.'));
    return acabaDialeg();
  }
}
/** «Respon a la Marta»: el darrer missatge d'aquella persona (o, si no es diu qui, el darrer de tots). */
async function respondreA(q) {
  if (!WA.recents.length) { respon(() => T_('No hi ha cap missatge de WhatsApp per respondre.')); return; }
  let n = sensAccents(q || '').replace(/['’]/g, ' ');
  for (let i = 0; i < 3; i++) n = n.replace(/^(a|al|a la|a l|la|el|en|na|to|au|a o|o|ao|en|als|als de)\s+/, '');
  const nom = (m) => sensAccents(m.qui || m.xat || '');
  const m = (n && WA.recents.find((x) => { const a = nom(x); return a && (a.startsWith(n.split(' ')[0]) || n.startsWith(a.split(' ')[0])); })) || WA.darrer;
  if (!m.potRespondre) { respon(() => T_('Aquest xat no deixa respondre des d\'aquí.')); return; }
  WA.ocupat = true;
  WA.dialeg = { fase: 'dicta', m };
  await parlaIEspera(() => T_('Digues el missatge per a {q}.', { q: m.qui || m.xat }));
  escoltaDialeg();
}
/* Ajustos de WhatsApp: accés a les notificacions i la carpeta dels àudios */
function pintaWA() {
  if (!NATIU || !NP.missatges) return;
  NP.missatges.estat().then((e) => {
    $('#wa-sec').hidden = !e?.disponible;
    $('#b-wa-acces').hidden = !AJ.whatsapp || !!e?.acces;
    $('#b-wa-carpeta').hidden = !AJ.whatsapp || !AJ.waAudios || !!e?.carpeta;
    $('#wa-estat').textContent = !AJ.whatsapp ? '' : !e?.acces ? T_('Falta l\'accés a les notificacions.')
      : AJ.waAudios && !e?.carpeta ? T_('Falta triar la carpeta dels àudios.') : T_('Tot a punt.');
  }).catch(() => {});
}
enllaca('#a-whatsapp', 'whatsapp', Boolean); enllaca('#a-warespon', 'waRespon', Boolean); enllaca('#a-waaudios', 'waAudios', Boolean);
$('#a-whatsapp').addEventListener('change', () => {
  pintaWA(); if (nav) missatges(true);
  if (AJ.whatsapp && NATIU) NP.missatges.estat().then((e) => { if (!e?.acces) NP.missatges.obreAcces(); }).catch(() => {});
});
$('#a-waaudios').addEventListener('change', pintaWA);
$('#b-wa-acces').addEventListener('click', () => NP.missatges.obreAcces().catch(() => {}));
$('#b-wa-carpeta').addEventListener('click', async () => {
  try { const r = await NP.missatges.triaCarpeta(); if (r && !r.ok) toast(T_('Aquesta no sembla la carpeta «WhatsApp Voice Notes». Torna-ho a provar.'), 7000); }
  catch {}
  pintaWA();
});
document.addEventListener('visibilitychange', () => { if (!document.hidden && !$('#ajustos').hidden) pintaWA(); });

/* -------------------- Hora de sortida: «vull ser-hi a les 10» → a quina hora surto, i un avís -------------------- */
function pintaHora() {
  if (!prev?.rt) return;
  const v = $('#hora-arr').value, txt = $('#hora-txt');
  if (!v) { txt.textContent = ''; $('#b-recorda').hidden = true; return; }
  const [h, m] = v.split(':').map(Number);
  if (horaMode === 'surt') {
    // «Surt a les…»: a quina hora arribaràs si surts a aquella hora
    const sur = new Date(); sur.setHours(h, m, 0, 0);
    if (sur < Date.now() - 60000) sur.setDate(sur.getDate() + 1);
    const arrS = new Date(sur.getTime() + tempsRuta(prev.rt) * 1000);
    prev.surt = sur; prev.arribar = arrS;
    txt.textContent = T_('Si surts a les {s}, arribaràs cap a les {a}.', { s: hora(sur), a: hora(arrS) });
    $('#b-recorda').hidden = sur <= Date.now();
    return;
  }
  const arr = new Date(); arr.setHours(h, m, 0, 0);
  if (arr < Date.now()) arr.setDate(arr.getDate() + 1);
  const surt = NAV.horaSortida(arr, tempsRuta(prev.rt), 300);
  prev.surt = surt; prev.arribar = arr;
  if (surt <= Date.now()) {
    txt.textContent = T_('Ja hauries de ser en camí: si surts ara arribaràs a les {h}.', { h: hora(NAV.arribada(prev.rt, 0).hora) });
    $('#b-recorda').hidden = true;
  } else {
    txt.textContent = T_('Surt a les {s} per arribar a les {a} (amb 5 minuts de marge).', { s: hora(surt), a: hora(arr) });
    $('#b-recorda').hidden = false;
  }
}
$('#b-hora').addEventListener('click', () => { $('#hora-cos').hidden = !$('#hora-cos').hidden; if (!$('#hora-cos').hidden) $('#hora-arr').focus(); });
$('#hora-arr').addEventListener('change', pintaHora);
let horaMode = 'arr';
for (const [id, mode] of [['#hm-arr', 'arr'], ['#hm-surt', 'surt']]) $(id).addEventListener('click', () => {
  horaMode = mode;
  $('#hm-arr').setAttribute('aria-checked', String(mode === 'arr')); $('#hm-surt').setAttribute('aria-checked', String(mode === 'surt'));
  $('#hora-etq').textContent = mode === 'arr' ? T_('Arribada') : T_('Sortida');
  pintaHora();
});
$('#b-recorda').addEventListener('click', async () => {
  if (!prev?.surt) return;
  const l = prev.lloc, quan = prev.surt.getTime(), titol = T_('Hora de sortir cap a {n}', { n: l.nom });
  const textA = T_('Surt ara per arribar a les {a}.', { a: hora(prev.arribar) });
  const uri = `geo:${l.lat},${l.lon}?q=${l.lat},${l.lon}(${encodeURIComponent(l.nom || '')})`;
  if (NATIU) {
    try { await NP.sistema.recorda({ quan, titol, text: textA, uri }); toast(T_('T\'avisaré a les {h}.', { h: hora(prev.surt) })); }
    catch { toast(T_('No he pogut posar l\'avís.')); }
    return;
  }
  try { if (window.Notification && Notification.permission === 'default') await Notification.requestPermission(); } catch {}
  setTimeout(() => { toast(titol + '. ' + textA, 10000); diu(titol + '. ' + textA, 'radar'); try { new Notification(titol, { body: textA }); } catch {} }, Math.max(0, quan - Date.now()));
  toast(T_('T\'avisaré a les {h}.', { h: hora(prev.surt) }));
});

/* ------------- On he aparcat: el desa el mòbil en desconnectar-se del Bluetooth del cotxe o d'Android Auto (Aparcat.java),
   en arribar a la destinació, o a mà. Es veu al mapa (la «P» blava) i a la llista de llocs desats. ------------- */
let APARCAT = null;
try { APARCAT = JSON.parse(localStorage.getItem('xm.aparcat') || 'null'); } catch {}
const marcaAparcat = new maplibregl.Marker({ element: Object.assign(document.createElement('div'), { className: 'marca-aparcat', innerHTML: '<span>P</span>' }) });
marcaAparcat.getElement().addEventListener('click', (e) => { e.stopPropagation(); mostraAparcat(); });
function configAparcat(demana) {
  if (!NATIU) return;
  NP.sistema.configAparcat({ actiu: AJ.aparca, demana, titol: T_('Cotxe aparcat'), text: T_('Toca per veure on l\'has deixat.') }).catch(() => {});
}
function pintaAparcat() {
  const vell = !APARCAT || Date.now() - APARCAT.t > 3 * 86400000;
  if (vell || !AJ.aparca) { marcaAparcat.remove(); return; }
  marcaAparcat.setLngLat([APARCAT.lon, APARCAT.lat]).addTo(map);
}
function desaAparcat(lon, lat, origen) {
  APARCAT = { lon: +lon, lat: +lat, t: Date.now(), origen };
  localStorage.setItem('xm.aparcat', JSON.stringify(APARCAT));
  if (NATIU) NP.sistema.oblidaAparcat().catch(() => {});   // el del mòbil ja és vell: mana aquest
  pintaAparcat();
}
/** El del mòbil (Bluetooth / Android Auto) si és més nou que el de l'app. */
async function llegeixAparcat() {
  if (NATIU) {
    try {
      const r = await NP.sistema.aparcat();
      if (r?.t && (!APARCAT || r.t > APARCAT.t)) { APARCAT = { lon: r.lon, lat: r.lat, t: r.t, origen: r.origen }; localStorage.setItem('xm.aparcat', JSON.stringify(APARCAT)); }
    } catch {}
  }
  pintaAparcat();
}
const faTemps = (t) => {
  const m = Math.round((Date.now() - t) / 60000);
  if (m < 1) return T_('ara mateix');
  if (m < 60) return T_('fa {m} min', { m });
  const h = Math.round(m / 60);
  return h < 24 ? T_('fa {h} h', { h }) : T_('fa {d} dies', { d: Math.round(h / 24) });
};
function textAparcat() {
  if (!APARCAT) return '';
  const d = jo ? NAV.dist([jo.lon, jo.lat], [APARCAT.lon, APARCAT.lat]) : null;
  return [faTemps(APARCAT.t), d != null ? T_('a {d}', { d: NAV.distText(d, LOC()) }) : ''].filter(Boolean).join(' · ');
}
function mostraAparcat(parla) {
  if (!APARCAT) { const t = T_('No sé on has aparcat.'); toast(t); if (parla) diu(t, 'radar'); return; }
  amagaDesats(); $('#cerca').blur();
  pintaAparcat();
  $('#apc-text').textContent = textAparcat();
  $('#aparcat-card').hidden = false;
  if (!nav) {
    const bb = new maplibregl.LngLatBounds([APARCAT.lon, APARCAT.lat], [APARCAT.lon, APARCAT.lat]);
    if (jo && NAV.dist([jo.lon, jo.lat], [APARCAT.lon, APARCAT.lat]) < 5000) bb.extend([jo.lon, jo.lat]);
    map.fitBounds(bb, { padding: { top: 120, bottom: 200, left: 60, right: 60 }, maxZoom: 17, duration: 600, bearing: 0, pitch: 0 });
  }
  if (parla) diu(() => T_('Has aparcat {t}.', { t: textAparcat() }), 'radar');
}
$('#apc-tanca').addEventListener('click', () => { $('#aparcat-card').hidden = true; });
$('#apc-trobat').addEventListener('click', () => {
  $('#aparcat-card').hidden = true; APARCAT = null; localStorage.removeItem('xm.aparcat');
  if (NATIU) NP.sistema.oblidaAparcat().catch(() => {});
  pintaAparcat(); toast(T_('D\'acord, ja l\'has trobat.'));
});
$('#apc-ves').addEventListener('click', () => {
  if (!APARCAT) return;
  $('#aparcat-card').hidden = true;
  previsio({ nom: T_('Cotxe aparcat'), lloc: faTemps(APARCAT.t), lon: APARCAT.lon, lat: APARCAT.lat });
});
enllaca('#a-aparca', 'aparca', Boolean);
/* Obrir-se sola en pujar al cotxe (Aparcat.java): el mòbil la deixa obrir si té «Mostra sobre altres apps». */
function configCotxe() {
  if (!NATIU) return;
  NP.sistema.configCotxe({ obre: AJ.obreCotxe, titol: T_('Has pujat al cotxe'), text: T_('Toca per obrir Mapes amb el trajecte de cada dia.') })
    .then((r) => {
      const b = $('#b-permis-obrir');
      b.hidden = !AJ.obreCotxe || (r?.pot && !r?.xiaomi);
      b.textContent = !r?.pot ? T_("Deixa que s'obri sola") : T_('Xiaomi: permet les finestres emergents en segon pla');
    }).catch(() => {});
}
enllaca('#a-obrecotxe', 'obreCotxe', Boolean);
$('#a-obrecotxe').addEventListener('change', configCotxe);
$('#b-permis-obrir').addEventListener('click', () => { NP.sistema.permisObrir().catch(() => {}); });
document.addEventListener('visibilitychange', () => { if (!document.hidden && !$('#ajustos').hidden) configCotxe(); });
setTimeout(configCotxe, 1500);
$('#a-aparca').addEventListener('change', () => { configAparcat(AJ.aparca); pintaAparcat(); });
llegeixAparcat(); configAparcat(false);
document.addEventListener('visibilitychange', () => { if (!document.hidden) llegeixAparcat(); });

/** En obrir l'app: si hi havia una ruta a mitges (de fa menys de 3 h), pregunta si es vol continuar. */
function ofereixReprendre() {
  let e = null;
  try { e = JSON.parse(localStorage.getItem('xm.enCurs') || 'null'); } catch {}
  if (!e?.lloc || Date.now() - e.t > 3 * 3600000) { localStorage.removeItem('xm.enCurs'); return; }
  if (nav || prev) return;
  const box = $('#reprendre'), tanca = () => { box.hidden = true; };
  const si = async () => {
    tanca();
    if (nav) return;
    if (!(await vesDirecte(e.lloc))) { toast(T_('No s\'ha pogut calcular la ruta.')); return; }
    if (e.parada && nav) { nav.mes = (e.mes || []).slice(); afegeixParada(e.parada); }
  };
  const no = () => { tanca(); localStorage.removeItem('xm.enCurs'); };
  // Al cotxe el mapa no es pot tocar: la pregunta surt amb els botons d'Android Auto
  if (COTXE) { proposta({ titol: T_('Vols continuar la ruta?'), nom: e.lloc.nom, si: T_('Continua'), fer: si, no }); return; }
  $('#rep-nom').textContent = e.lloc.nom;
  box.hidden = false;
  $('#rep-si').onclick = si; $('#rep-no').onclick = no;
}
setTimeout(ofereixReprendre, 1200);

/* -------------------- Ubicacions d'altres apps (WhatsApp, correu, Google Maps, enllaços geo:) -------------------- */
async function obreUbicacio(text) {
  $('#ajustos').hidden = true;   // si no, la ruta quedava tapada a sota
  if (/^xmaparcat:/.test(text)) { await llegeixAparcat(); mostraAparcat(); return; }
  if (/^xmcasa:/.test(text)) {   // accés directe «Porta'm a casa»
    const c = LLOCS.casa;   // només la casa desada: les coordenades d'un enllaç les podria haver posat una altra app
    const aqui = posActual();
    if (c && aqui && !nav && NAV.dist([aqui.lon, aqui.lat], [c.lon, c.lat]) < 150) { toast(T_('Ja ets a casa.'), 4000); return; }
    if (c) { if (nav && !confirm(T_('Vols canviar la destinació?'))) return; vesDirecte(c); }
    return;
  }
  if (/^xmcotxe:/.test(text)) {   // s'ha obert sola en connectar-se al Bluetooth del cotxe
    if (nav || prev) return;
    if (jo && Date.now() - (jo.t || 0) < 120000) comprovaHabitual(true); else habitualCotxe = true;
    return;
  }
  let r = NAV.llegeixUbicacio(text);
  if (r?.curt) {
    // Enllaç curt de Google Maps: s'obre per saber on porta
    try {
      const H = window.Capacitor?.Plugins?.CapacitorHttp;
      if (!H) throw new Error('navegador');
      const res = await H.request({ url: r.curt, method: 'GET', responseType: 'text', connectTimeout: 10000, readTimeout: 10000 });
      r = NAV.llegeixUbicacio(res.url || '') || NAV.llegeixUbicacio((/https:\/\/www\.google\.[^"'\s]+\/maps[^"'\s]*/.exec(res.data || '') || [])[0] || '');
    } catch { r = null; }
  }
  if (!r) { toast(T_('No he entès aquesta ubicació.')); return; }
  if (nav) { if (!confirm(T_('Vols canviar la destinació?'))) return; acaba(); }
  if (prev) tancaPrev();
  if (r.q) { $('#cerca').value = r.q; amagaDesats(); cerca(true); return; }
  const nom = r.nom ? { nom: r.nom, lloc: '' } : await nomLloc(r.lon, r.lat);
  previsio({ lon: r.lon, lat: r.lat, ...nom });
}
if (NATIU) {
  accesCasa();
  NP.sistema.addListener('obre', (e) => { if (e?.text) obreUbicacio(e.text); });
  NP.sistema.pendent().then((e) => { if (e?.text) setTimeout(() => obreUbicacio(e.text), 800); }).catch(() => {});
} else {
  const q = new URLSearchParams(location.search).get('obre');
  if (q) setTimeout(() => obreUbicacio(q), 1500);
}

/* -------------------- Android Auto: estat per a la plantilla de navegació i ordres del cotxe -------------------- */
const pngs = new Map();
/** SVG → PNG (data URL) per a les icones de la plantilla (fletxa de la maniobra i carrils). */
function svgPng(svg, w, h) {
  const k = w + 'x' + h + svg;
  if (pngs.has(k)) return Promise.resolve(pngs.get(k));
  return new Promise((ok) => {
    let codi = svg.includes('xmlns=') ? svg : svg.replace('<svg', '<svg xmlns="http://www.w3.org/2000/svg"');
    codi = codi.replace('<svg', `<svg width="${w}" height="${h}"`);
    const img = new Image();
    img.onload = () => { const c = document.createElement('canvas'); c.width = w; c.height = h; c.getContext('2d').drawImage(img, 0, 0, w, h); const u = c.toDataURL('image/png'); pngs.set(k, u); ok(u); };
    img.onerror = () => ok('');
    img.src = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(codi);
  });
}
const textNet = (html) => {   // la placa de la carretera i el nom, amb un espai al mig («N-152z Carrer…»)
  html = html.replace(/<\/span>/g, '</span> '); const d = document.createElement('div'); d.innerHTML = html; return d.textContent.replace(/\s+/g, ' ').trim(); };
let cotxeSeg = null, cotxeT = 0, cotxeIdx = -1, cotxeIcona = '', cotxeCarrils = '';
async function estatCotxe(rt, idx, seg, m, a, lim) {
  if (idx !== cotxeIdx) {
    cotxeIdx = idx;
    cotxeIcona = await svgPng(iconaPas(seg, BLAU_FLETXA), 128, 128);
    const s2 = rt.passos[rt.passos.indexOf(seg) + 1];   // el mateix que ensenya el mòbil
    cotxeSeg = s2 && s2.ini - seg.ini < 400 ? { tipus: s2.tipus, mod: s2.mod, rotonda: s2.sortida || 0, accio: NAV.accio(s2, T_), icona: await svgPng(iconaPas(s2, BLAU_FLETXA), 96, 96) } : null;
    const c = seg.carrils;
    cotxeCarrils = c && c.length > 1 && c.some((x) => !x.bo)
      ? await svgPng(`<svg viewBox="0 0 ${48 * c.length} 52">${c.map((l, i) => carrilSvg(l).replace(/^<svg viewBox="([^"]+)">/, `<svg x="${48 * i}" width="48" height="52" viewBox="$1">`)).join('')}</svg>`, 40 * c.length, 44) : '';
  }
  if (Date.now() - cotxeT < 900 && m > 30) return;
  cotxeT = Date.now();
  const ex = seg.exit ? seg.exit.split(';')[0] : '';
  window.XMCotxe.estat(JSON.stringify({
    nav: true, tipus: seg.tipus, mod: seg.mod, rotonda: seg.sortida || 0, sortida: ex,
    cap: textNet($('#man-cap').innerHTML) || NAV.accio(seg, T_), accio: NAV.accio(seg, T_), icona: cotxeIcona, carrils: cotxeCarrils,
    dirs: (seg.carrils || []).map((l) => ({ dir: l.dir, bo: l.bo, usa: l.usa })),
    m: Math.round(m), resta: Math.round(a.m), s: Math.round(a.s), hora: a.hora.getTime(), limit: lim || 0, silenci, desti: nav.lloc.nom, via: $('#via-actual').textContent, seg: cotxeSeg,
  }));
}
function estatCotxeBuit() { if (COTXE) { cotxeIdx = -1; window.XMCotxe.estat(JSON.stringify({ nav: false, silenci })); } }
if (COTXE) {
  window.XM_COTXE = {
    gps: (lon, lat, acc, vel, rumb, t) => novaPosicio({ lon, lat, acc, vel: vel >= 0 ? vel : null, rumb: rumb >= 0 ? rumb : null, t: t || Date.now() }),
    area: (l, t, r, b) => { areaCotxe = { l, t, r, b }; document.body.style.setProperty('--cot-l', l + 'px'); document.body.style.setProperty('--cot-t', t + 'px'); if (nav && seguint && jo) posicio(jo, 300); },
    pan: (dx, dy) => { if (nav) deixaDeSeguir(); map.panBy([dx, dy], { duration: 0 }); },
    zoom: (f) => { if (nav) deixaDeSeguir(); map.zoomTo(map.getZoom() + Math.log2(f), { duration: 200 }); },
    centra: () => { if (nav) { seguint = true; vistaGeneral = false; if (jo) posicio(jo, 400); } else if (jo) map.easeTo({ center: [jo.lon, jo.lat], zoom: 15 }); },
    llocs: () => JSON.stringify({ casa: LLOCS.casa, feina: LLOCS.feina, pref: LLOCS.pref.slice(0, 8), rec: LLOCS.rec.slice(0, 8) }),
    cerca: async (q, id) => {
      const c = jo ? { lat: jo.lat, lng: jo.lon } : map.getCenter();
      let l = [];
      q = netejaNum(q);
      if (!navigator.onLine) { try { l = await cercaLocal(q, c); } catch {} }
      else { try { l = await cercaPhoton(q, c); } catch { try { l = await cercaNominatim(q, c); } catch { try { l = await cercaLocal(q, c); } catch {} } } l = await ambPortals(q, c, l); } l = await ambOverture(q, c, l);
      window.XMCotxe.resultats(id, JSON.stringify(l.slice(0, 8)));
    },
    ves: async (json) => { if (!(await vesDirecte(JSON.parse(json)))) window.XMCotxe.error(T_('No s\'ha pogut calcular la ruta.')); },
    acaba: () => { if (nav) acaba(); estatCotxeBuit(); },
    veu: () => { canviaVeu(); estatCotxeBuit(); if (nav) cotxeT = 0; },
    obre: (t) => obreUbicacio(t),
    resposta: (si) => $(si ? '#prop-si' : '#prop-no').click(),
    informa: (t) => informa(t),
  };
  try { neuralEstat = JSON.parse(window.XMCotxe.veus()); } catch {}
  window.XMCotxe.llest(JSON.stringify({ acaba: T_('Acaba'), cerca: T_('On vols anar?'), casa: T_('Casa'), feina: T_('Feina'), recents: T_('Recents'),
    preferits: T_('Preferits'), res: T_('No he trobat res.'), informa: T_('Què hi ha?'), control: T_('Control'), accident: T_('Accident'), aturat: T_('Cotxe aturat'), objecte: T_('Objecte a la calçada'), embus: T_('Embús'), obra: T_('Obres'),
    silencia: T_('Silencia la veu'), activa: T_('Activa la veu'), calcula: T_('Calculant la ruta…'),
    gps: T_('Cal el permís d\'ubicació per navegar.'), sortida: T_('Sortida {n}', { n: '#' }) }));
}

// Per provar al navegador: XM.posicio(lon, lat, kmh, rumb) simula una posició del GPS.
window.XM = { llegeixHorari, estatHorari, cercaLlocs, missatge: missatgeNou, get WA() { return WA; }, habitual: () => comprovaHabitual(true), destiHabitual, map, posicio: (lon, lat, kmh = 50, rumb = 0) => { jo = { lon, lat, vel: kmh / 3.6, rumb, acc: 5, t: Date.now() }; novaPosicio(jo); }, get nav() { return nav; }, get sim() { return sim; }, get prev() { return prev; },
  previsio, comenca, afegeixParada, cercaParades, AV, get ZBE() { return ZBE; }, obreUbicacio, ordreVeu, provaAlternativa, avisVel, get exces() { return { excesDes, excesDit, silenci }; } };
gps();
