// Proves sense navegador: node test.mjs (ruta real Vic → Barcelona de Valhalla, frases, radars, traduccions i sintaxi).
import { readFileSync, readdirSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import assert from 'node:assert/strict';
import vm from 'node:vm';

const ctx = vm.createContext({ console, Math, Date, JSON, URL, URLSearchParams });
for (const f of ['www/logica.js', 'www/dades.js', 'www/traduccions.js', 'www/traduccions-eu-gl.js']) vm.runInContext(readFileSync(f, 'utf8'), ctx, { filename: f });
const { NAV, TR, DADES } = ctx;
let n = 0;
const J = (x) => JSON.parse(JSON.stringify(x));   // les llistes de vm són d'un altre «realm»
const prova = (nom, fn) => { fn(); n++; console.log('  ✓', nom); };
const resp = JSON.parse(readFileSync('proves/ruta-vic-bcn.json', 'utf8'));
const edges = JSON.parse(readFileSync('proves/limits-vic-bcn.json', 'utf8')).edges;
const rt = NAV.model(resp, edges);

prova('polilínia', () => {
  const p = NAV.descodifica('_izlhA~rlgdF_{geC~ywl@_kwzCn`{nI', 6);
  assert.deepEqual(J(p.map((x) => x.map((v) => +v.toFixed(5)))), [[-120.2, 38.5], [-120.95, 40.7], [-126.453, 43.252]]);
});
prova('model de la ruta', () => {
  assert.ok(Math.abs(rt.m - 72356) < 800, rt.m);
  assert.equal(rt.passos.length, 21);
  assert.ok(Math.abs(rt.passos[rt.passos.length - 1].ini - rt.m) < 5);
  const sortida = rt.passos.find((p) => p.exit === '22');
  assert.ok(sortida && sortida.tipus === 'off ramp');
  assert.deepEqual(J(sortida.dest.llocs), ['Pla de Palau', 'Via Laietana', 'Port Vell']);
  const c33 = rt.passos.find((p) => p.dest.refs[0] === 'C-33');
  assert.ok(c33.carrils && c33.carrils.length === 3 && c33.carrils[2].bo && !c33.carrils[0].bo);
});
prova('límits de velocitat', () => {
  assert.ok(rt.limits.length > 5);
  const c17 = rt.passos.find((p) => p.ref === 'C-17');
  assert.ok([100, 120].includes(NAV.limitA(rt, c17.ini + 10000)), NAV.limitA(rt, c17.ini + 10000));
});
prova('progrés sobre la ruta', () => {
  const q = NAV.puntA(rt, 30000);
  const pr = NAV.progres(rt, [q.pt[0] + 0.0001, q.pt[1]]);
  assert.ok(Math.abs(pr.al - 30000) < 30, pr.al); assert.ok(pr.d < 15, pr.d);
  const pr2 = NAV.progres(rt, NAV.puntA(rt, 30500).pt, pr);   // buscant endavant des de l'anterior
  assert.ok(Math.abs(pr2.al - 30500) < 5, pr2.al);
  assert.equal(NAV.pasActual(rt, 0), 0);
});
prova('frases de veu, estil Apple Maps', () => {
  const c33 = rt.passos.find((p) => p.dest.refs[0] === 'C-33');
  assert.equal(NAV.frase(c33, 2000, 'lluny', null, 'ca'), 'D\'aquí a 2 quilòmetres, feu servir el carril de la dreta per agafar la sortida en direcció a Barcelona, Girona.');
  assert.equal(NAV.frase(c33, 600, 'aprop', null, 'ca'), 'D\'aquí a 600 metres, feu servir el carril de la dreta per agafar la sortida.');
  const forq = rt.passos.find((p) => p.tipus === 'fork' && p.carrils);
  assert.equal(NAV.frase(forq, 1000, 'lluny', null, 'ca'), 'D\'aquí a 1 quilòmetre, feu servir els 2 carrils de la dreta per continuar en direcció a Barcelona Rondes, Port Zal.');
  const s22 = rt.passos.find((p) => p.exit === '22');
  assert.equal(NAV.frase(s22, 800, 'lluny', null, 'ca'), 'D\'aquí a 800 metres, feu servir el carril de la dreta per agafar la sortida 22 en direcció a Pla de Palau, Via Laietana.');
  assert.equal(NAV.frase(s22, 0, 'ara', null, 'ca'), 'Agafeu la sortida 22 en direcció a Pla de Palau, Via Laietana.');
  const i = rt.passos.findIndex((p) => p.nom === 'Pla de Palau'), gir = rt.passos[i];
  assert.equal(NAV.frase(gir, 200, 'aprop', null, 'ca'), 'D\'aquí a 200 metres, gireu a la dreta.');
  assert.equal(NAV.frase(gir, 0, 'ara', null, 'ca', rt.passos[i + 1]), 'Al semàfor, gireu a la dreta cap a Pla de Palau.');
  assert.equal(NAV.frase(gir, 0, 'ara', null, 'ca', { ...rt.passos[i + 1], ini: gir.ini + 100 }), 'Al semàfor, gireu a la dreta, i després gireu a l\'esquerra.');
  assert.equal(NAV.frase(gir, 200, 'aprop', null, 'ca', null, 1), 'Al proper semàfor, gireu a la dreta.');
  assert.equal(NAV.frase(gir, 200, 'aprop', null, 'ca', null, 2), 'Al segon semàfor, gireu a la dreta.');
  assert.equal(NAV.frase(gir, 400, 'aprop', null, 'ca', null, 3), 'D\'aquí a 400 metres, gireu a la dreta.');
  assert.equal(NAV.inici(rt), 'Aneu cap a l\'oest per Plaça Major, i després gireu a l\'esquerra.');
  const rot = rt.passos.find((p) => p.tipus === 'roundabout');
  assert.match(NAV.accio(rot), /^A la rotonda, agafeu la (primera|segona|tercera|quarta|cinquena|sisena) sortida$/);
  // a la mateixa rotonda, només la sortida (curta), sense «en direcció a» ni «i després surt de la rotonda»
  assert.match(NAV.frase(rot, 0, 'ara', null, 'ca', { tipus: 'exit roundabout', mod: '', ini: rot.ini + 30, dest: { llocs: [], refs: [] } }), /^Agafeu la (primera|segona|tercera|quarta|cinquena|sisena) sortida\.$/);
  assert.match(NAV.frase(rot, 200, 'aprop', null, 'ca'), /^D'aquí a 200 metres, a la rotonda, agafeu la \w+ sortida\.$/);
  assert.equal(NAV.frase({ ...rot, sortida: 8 }, 0, 'ara', null, 'ca'), 'A la rotonda, agafeu la sortida 8.');
  assert.equal(NAV.distVeu(1500, null, 'ca'), '1,5 quilòmetres');
  assert.equal(NAV.distVeu(1000), '1 quilòmetre');
  assert.equal(NAV.distVeu(980), '1 quilòmetre');
  assert.equal(rt.passos.find((p) => p.tipus === 'new name').mut, true);
  assert.equal(NAV.distText(1449, 'ca'), '1,4 km');
  const en = (k, v) => { let r = TR.en[k] ?? k; if (v) r = r.replace(/\{(\w+)\}/g, (m, x) => (x in v ? v[x] : m)); return r; };
  assert.equal(NAV.frase(s22, 800, 'lluny', en, 'en'), 'In 800 metres, use the right lane to take exit 22 toward Pla de Palau, Via Laietana.');
});
prova('semàfors', () => {
  assert.ok(rt.semafors.length >= 10, rt.semafors.length);
  const amb = rt.passos.filter((p) => p.semafor).map((p) => p.nom);
  assert.deepEqual(J(amb), ['Pla de Palau', 'Avinguda del Marquès de l\'Argentera', 'Via Laietana']);
  const g = rt.passos.find((p) => p.nom === 'Via Laietana' && p.semafor);
  assert.equal(NAV.ordreSemafor(rt, g.ini - 150, g) >= 1, true);
  assert.equal(NAV.ordreSemafor(rt, g.ini - 150, rt.passos[1]), 0);
  // Inventat: dos semàfors abans del gir → és el tercer
  const r2 = { ...rt, semafors: [1000, 1100, 1200] }, p2 = { ini: 1210, semafor: true };
  assert.equal(NAV.ordreSemafor(r2, 900, p2), 3); assert.equal(NAV.ordreSemafor(r2, 1105, p2), 1);
});
prova('sortides que no són la bona', () => {
  // Inventat: autopista recta de 3 km cap al nord; a 1000 m i a 1700 m surten rampes a la dreta, a 1300 m una a l'esquerra,
  // i una d'entrada (backward) a 1500 m. La ruta agafa la sortida de la dreta a 2200 m.
  const r = { acum: [0, 1000, 1300, 1500, 1700, 2200, 3000], passos: [{ tipus: 'off ramp', mod: 'slight right', ini: 2200 }] };
  const ed = (i, h, dr = 'forward') => ({ use: 'road', road_class: 'motorway', end_shape_index: i, end_heading: 0,
    end_node: { intersecting_edges: [{ use: 'ramp', driveability: dr, begin_heading: h }] } });
  r.sortides = NAV.sortides(r, [ed(1, 20), ed(2, 340), ed(3, 15, 'backward'), ed(4, 25)]);
  assert.deepEqual(J(r.sortides), [{ al: 1000, costat: 'dreta' }, { al: 1300, costat: 'esquerra' }, { al: 1700, costat: 'dreta' }]);
  NAV.marcaSortides(r);
  const p = r.passos[0];
  assert.deepEqual(J(p.sortidesAbans), [1000, 1700]);
  assert.equal(NAV.sortidesPerPassar(p, 900), 2); assert.equal(NAV.sortidesPerPassar(p, 1200), 1);
  assert.deepEqual(J(NAV.sortidaFalsa(p, 1600, 150)), { al: 1700, queden: 0 });
  assert.equal(NAV.sortidaFalsa(p, 1800, 150), null);
  const s = { tipus: 'off ramp', mod: 'slight right', exit: '9', nom: '', ref: '', dest: { refs: [], llocs: [] } };
  assert.equal(NAV.frase(s, 600, 'aprop', null, 'ca', null, 0, 1), 'D\'aquí a 600 metres, agafeu la sortida 9. Atenció: no és la primera sortida, és la segona.');
  assert.equal(NAV.frase(s, 0, 'ara', null, 'ca', null, 0, 1), 'Agafeu la sortida 9.');
});
prova('quan s\'avisa', () => {
  const p = { ini: 0, fi: 3000, s: 100, tipus: 'off ramp', mod: 'slight right', dest: { refs: [], llocs: [] } };   // 30 m/s
  const dits = new Set();
  assert.equal(NAV.avisToca(p, 1, 3000, 30, dits), null);
  assert.equal(NAV.avisToca(p, 1, 2450, 30, dits), 'lluny');
  dits.add('1:lluny');
  assert.equal(NAV.avisToca(p, 1, 1600, 30, dits), null);
  assert.equal(NAV.avisToca(p, 1, 1450, 30, dits), 'mig');   // a 1,5 km: el carril
  dits.add('1:mig');
  assert.equal(NAV.avisToca(p, 1, 1000, 30, dits), null);
  assert.equal(NAV.avisToca(p, 1, 590, 30, dits), 'aprop');
  dits.add('1:aprop');
  assert.equal(NAV.avisToca(p, 1, 120, 30, dits), 'ara');
});
prova('radars al llarg de la ruta', () => {
  const q = NAV.puntA(rt, 20000), q2 = NAV.puntA(rt, 20050);
  const rumb = NAV.rumb(q.pt, q2.pt);
  const radars = [
    { id: 'a', lat: q.pt[1], lon: q.pt[0], t: 'fix', v: 100 },
    { id: 'b', lat: q.pt[1], lon: q.pt[0], t: 'fix', d: (rumb + 180) % 360 },   // l'altre sentit
    { id: 'c', lat: 41.0, lon: 1.0, t: 'fix' },
  ];
  const rr = NAV.radarsRuta(rt, radars);
  assert.deepEqual(J(rr.map((r) => r.id)), ['a']);
  assert.ok(Math.abs(rr[0].al - 20000) < 30);
});
prova('cada frase de la veu té traducció', () => {
  const claus = new Set(), rec = (s, v) => { claus.add(s); return s; };
  const mods = ['', 'straight', 'right', 'left', 'slight right', 'slight left', 'sharp right', 'sharp left', 'uturn'];
  for (const tipus of ['depart', 'arrive', 'roundabout', 'exit roundabout', 'off ramp', 'on ramp', 'fork', 'merge', 'turn', 'continue', 'new name', 'end of road'])
    for (const mod of mods) for (const exit of ['', '5']) NAV.accio({ tipus, mod, exit, sortida: 2, dest: { refs: [], llocs: [] } }, rec);
  for (const bons of [[0], [0, 1], [2], [1, 2], [1]]) NAV.fraseCarrils([0, 1, 2].map((i) => ({ bo: bons.includes(i) })), rec);
  for (const m of [50, 700, 1000, 2500]) NAV.distVeu(m, rec);
  for (const p of rt.passos) for (const on of ['lluny', 'aprop', 'ara']) for (const sem of [0, 1, 2]) NAV.frase({ ...p, semafor: !!sem }, 500, on, rec, 'ca', { ...p, tipus: 'turn', mod: 'left', ini: p.ini + 50 }, sem);
  for (const tipus of ['off ramp', 'fork', 'turn', 'continue', 'new name', 'end of road']) for (const mod of mods) for (const exit of ['', '5']) {
    const inf = NAV.accioInf({ tipus, mod, exit, dest: { refs: [], llocs: [] } }, rec);
    if (inf) for (const q of [{ on: 'dreta', n: 1 }, { on: 'dreta', n: 2 }, { on: 'esquerra', n: 1 }, { on: 'esquerra', n: 2 }, { on: 'mig', n: 1 }, { on: 'mig', n: 2 }]) NAV.carrilsPer(q, inf, rec);
  }
  for (let a = 0; a < 360; a += 45) NAV.inici({ pts: [[2, 41], [2 + 0.001 * Math.sin(a * Math.PI / 180), 41 + 0.001 * Math.cos(a * Math.PI / 180)]], passos: [{ nom: 'X', ref: '' }, { ini: 100, tipus: 'arrive', mod: '', dest: { refs: [], llocs: [] } }] }, rec);
  const falten = [...claus].filter((k) => !(k in TR.en));
  assert.deepEqual(falten, []);
});
prova('euskera i gallec: tots els textos, amb les mateixes variables', () => {
  const ph = (x) => (x.match(/\{\w+\}/g) || []).sort().join();
  const falten = [];
  for (const k of Object.keys(TR.en)) for (const l of ['eu', 'gl']) {
    if (!TR[l][k]) falten.push(l + ': ' + k); else if (ph(TR[l][k]) !== ph(k)) falten.push(l + ' variables: ' + k);
  }
  assert.deepEqual(falten, []);
});
prova('traduccions: mateixes variables i res buit', () => {
  for (const l of ['es', 'fr', 'en', 'eu', 'gl']) for (const [k, v] of Object.entries(TR[l])) {
    assert.ok(v && v.trim(), `${l}: ${k}`);
    assert.equal((k.match(/\{\w+\}/g) || []).sort().join(), (v.match(/\{\w+\}/g) || []).sort().join(), `${l}: ${k}`);
  }
});
prova('cada T_() té traducció', () => {
  const falten = [];
  for (const f of readdirSync('www').filter((f) => f.endsWith('.js') && !['traduccions.js', 'i18n.js'].includes(f))) {
    for (const m of readFileSync('www/' + f, 'utf8').matchAll(/T_\(\s*'((?:[^'\\]|\\.)*)'/g)) {
      const k = m[1].replace(/\\'/g, "'").replace(/\s+/g, ' ').trim();
      if (/\p{L}{2}/u.test(k) && !(k in TR.en)) falten.push(`${f}: ${k}`);
    }
  }
  // Tipus de lloc (app.js, objecte TIPUS) i textos de l'HTML que es tradueixen sols
  const app = readFileSync('www/app.js', 'utf8'), tipus = app.slice(app.indexOf('const TIPUS = {'), app.indexOf('};', app.indexOf('const TIPUS = {')));
  for (const m of tipus.matchAll(/:\s*'((?:[^'\\]|\\.)*)'/g)) { const k = m[1].replace(/\\'/g, "'"); if (!(k in TR.en)) falten.push('TIPUS: ' + k); }
  const html = readFileSync('www/index.html', 'utf8').replace(/<script[\s\S]*?<\/script>|<style[\s\S]*?<\/style>|<svg[\s\S]*?<\/svg>/g, '');
  for (const m of html.matchAll(/>([^<>]*\p{L}{2}[^<>]*)</gu)) { const k = m[1].replace(/\s+/g, ' ').trim(); if (k && !/^(Català|Español|Français|English|Euskara|Galego|Xoriguer Mapes|km|km\/h|min|×1)$/.test(k) && !(k in TR.en)) falten.push('HTML: ' + k); }
  for (const m of html.matchAll(/(?:placeholder|aria-label|title)="([^"]+)"/g)) if (!(m[1] in TR.en)) falten.push('HTML attr: ' + m[1]);
  assert.deepEqual(falten, []);
});
prova('parada a mig camí (dos trams)', () => {
  const r0 = resp.routes[0], st = r0.legs[0].steps;
  const r2 = { routes: [{ ...r0, legs: [{ steps: st }, { steps: st }] }] };
  const m = NAV.model(r2, []);
  assert.equal(m.passos.length, st.length * 2 - 1);   // el «depart» del segon tram no hi és
  const par = m.passos.filter((p) => p.parada);
  assert.equal(par.length, 1);
  assert.equal(m.passos[m.passos.length - 1].parada, false);
  assert.equal(NAV.frase(par[0], 0, 'ara', null, 'ca'), 'Heu arribat a la parada.');
  assert.match(NAV.frase(par[0], 800, 'lluny', null, 'ca'), /arribareu a la parada/);
});
prova('zones de baixes emissions', () => {
  const zbe = JSON.parse(readFileSync('www/zbe.json', 'utf8')).zones;
  const bcn = zbe.find((z) => /Rondes de Barcelona/.test(z.nom));
  assert.ok(bcn && NAV.dinsZona([2.17, 41.39], bcn) && !NAV.dinsZona([2.25, 41.93], bcn));   // plaça de Catalunya sí, Vic no
  const zr = NAV.zonesRuta(rt, zbe);   // Vic → Barcelona (centre): hi entra
  assert.ok(zr.some((z) => z.zona === bcn) && zr[0].al > 40000);
});
prova('obres i talls: lectors i ruta', () => {
  const gml = '<wfs:FeatureCollection><gml:featureMember><cite:x><cite:geom><gml:Point><gml:coordinates xmlns:gml="x" decimal="." cs="," ts=" ">2.1,41.5</gml:coordinates></gml:Point></cite:geom>'
    + '<cite:identificador>7</cite:identificador><cite:carretera>C-17</cite:carretera><cite:causa>Obres en general</cite:causa><cite:sentit>Ambdos sentits</cite:sentit>'
    + '<cite:descripcio>Calçada tallada</cite:descripcio><cite:descripcio_tipus>Obres</cite:descripcio_tipus></cite:x></gml:featureMember></wfs:FeatureCollection>';
  const a = J(DADES.sct(gml));
  assert.deepEqual([a.length, a[0].tipus, a[0].tall, a[0].via, a[0].pts[0]], [1, 'tall', true, 'C-17', [2.1, 41.5]]);
  const q = NAV.puntA(rt, 30000), q2 = NAV.puntA(rt, 30400), rumb = NAV.rumb(q.pt, q2.pt);
  const dir = ['northBound', 'northEastBound', 'eastBound', 'southEastBound', 'southBound', 'southWestBound', 'westBound', 'northWestBound'];
  const sentit = (g) => dir[Math.round((((g % 360) + 360) % 360) / 45) % 8];
  const av = [
    { id: 'a', tipus: 'obres', pts: [q.pt, q2.pt], sentit: sentit(rumb) },
    { id: 'b', tipus: 'obres', pts: [q.pt], sentit: sentit(rumb + 180) },   // l'altre sentit
    { id: 'c', tipus: 'tall', tall: true, pts: [[1.0, 41.0]] },              // lluny
  ];
  const r = J(NAV.avisosRuta(rt, av));
  assert.deepEqual(r.map((x) => x.id), ['a']);
  assert.ok(Math.abs(r[0].al - 30000) < 40 && Math.abs(r[0].fi - 30400) < 40);
  const dgt = '<x><sit:situationRecord xsi:type="sit:RoadOrCarriagewayOrLaneManagement" id="9"><sit:roadOrCarriagewayOrLaneManagementType>roadClosed</sit:roadOrCarriagewayOrLaneManagementType>'
    + '<loc:roadName>N-240</loc:roadName><loc:tpegDirection>eastBound</loc:tpegDirection><loc:latitude>41.2</loc:latitude><loc:longitude>1.1</loc:longitude></sit:situationRecord></x>';
  const d = J(DADES.dgt(dgt));
  assert.deepEqual([d[0].tipus, d[0].tall, d[0].via, d[0].sentit, d[0].pts[0]], ['tall', true, 'N-240', 'eastBound', [1.1, 41.2]]);
  const g = J(DADES.gasolineres({ ListaEESSPrecio: [{ IDEESS: '1', 'Rótulo': 'REPSOL', 'Longitud (WGS84)': '1,1', Latitud: '41,2', 'Precio Gasoleo A': '1,459', 'Precio Gasolina 95 E5': '' }] }));
  assert.deepEqual(g[0].preus, { diesel: 1.459 });
});
prova('trànsit: retencions a la ruta i arribada', () => {
  const q = NAV.puntA(rt, 40000);
  const av = [{ id: 'r', tipus: 'retencio', pts: [q.pt], km: 3, nivell: 4, al: 40000, fi: 40000 }];
  const t = J(NAV.transitRuta(rt, av));
  assert.equal(t.length, 1); assert.ok(Math.abs(t[0].al - 37000) < 5 && Math.abs(t[0].fi - 40000) < 5);
  assert.ok(t[0].retard > 600 && t[0].retard < 1600, t[0].retard);   // 3 km a 8 km/h ≈ 22 min, menys el que es trigaria
  const rt2 = { ...rt, transit: t };
  assert.ok(Math.abs(NAV.arribada(rt2, 0).s - NAV.arribada(rt, 0).s - t[0].retard) < 1);
  assert.ok(Math.abs(NAV.retardDes(rt2, 38500) - t[0].retard / 2) < 2);
  assert.equal(NAV.retardDes(rt2, 41000), 0);
  const sct = J(DADES.sct('<gml:featureMember><gml:coordinates cs=",">1.9,41.5</gml:coordinates><cite:pk_inici>583.50</cite:pk_inici><cite:pk_fi>587.00</cite:pk_fi><cite:nivell>3</cite:nivell><cite:descripcio_tipus>Retenció</cite:descripcio_tipus></gml:featureMember>'));
  assert.deepEqual([sct[0].tipus, sct[0].km, sct[0].nivell], ['retencio', 3.5, 3]);
});
prova('ordres de veu en 6 idiomes', () => {
  const o = (t, ll) => { const r = NAV.interpretaOrdre(t, ll); return r.accio + (r.q ? ':' + r.q : '') + (r.cat ? ':' + r.cat + (r.barata ? '+' : '') : ''); };
  const casos = [["Porta'm a casa", 'casa'], ['Llévame a Lleida', 'desti:lleida'], ['quant falta?', 'temps'], ['afegeix una gasolinera barata', 'parada:gas+'],
    ['Calla', 'silenci'], ['torna a parlar', 'parla'], ['acaba la ruta', 'acaba'], ['Take me home', 'casa'], ['how long until we arrive', 'temps'],
    ['Zenbat falta?', 'temps'], ['etxera', 'casa'], ['Levame á casa', 'casa'], ['Canto falta?', 'temps'], ['Emmène-moi au travail', 'feina'],
    ['Cambia el destino a Valls', 'desti:valls'], ['un cafè', 'parada:menjar'], ['busca un carregador', 'parada:carrega'], ['treu la parada', 'treuParada'],
    ["Ei Xoriguer porta'm a Tarragona", 'desti:tarragona'], ['Quero ir a Santiago de Compostela', 'desti:santiago de compostela'],
    // com ho escriu Vosk (model català)
    ['quan falta', 'temps'], ['afegix una gasolinera', 'parada:gas'], ['portar-me a tarragona', 'desti:tarragona'], ['acabar la ruta', 'acaba'], ['portar-me a casa', 'casa'],
    ['Ei Xoriguer, on he aparcat?', 'aparcat'], ["Ei Xavi, porta'm a Reus", 'desti:reus'], ['Hey Xavi quant falta', 'temps'],
    // WhatsApp
    ['respon a la Marta', 'respon:marta'], ['respon', 'respon'], ['contesta al Joan', 'respon:joan'], ['responde a Pedro', 'respon:pedro'], ['reply to John', 'respon:john'],
    ['llegeix els missatges', 'missatges'], ['torna a llegir el missatge', 'missatges'], ['lee los mensajes', 'missatges'], ['read my messages', 'missatges'],
    ["escolta l'àudio", 'audio'], ['pon el audio', 'audio'], ['play the voice message', 'audio'], ['ecoute le message vocal', 'audio'], ['¿Dónde he aparcado?', 'aparcat'], ['where did I park', 'aparcat'], ['où est ma voiture', 'aparcat'], ['non aparkatu dut', 'aparcat'], ['onde aparquei', 'aparcat']];
  // Dites amb naturalitat (desembre 2026)
  const naturals = [['truca a la Maria', 'truca'], ['fes una trucada al Joan', 'truca'], ['fi de ruta', 'acaba'], ['para el gps', 'acaba'], ['pots posar música si us plau', 'musica'],
    ['apaga la música', 'musica'], ['objecte a la carretera', 'informa'], ['carril tallat', 'informa'], ['hi ha un cotxe parat al voral', 'informa'], ['recalcula', 'recalcula'],
    ['busca una altra ruta', 'recalcula'], ['busca un hotel', 'hotels'], ['busca una benzinera', 'parada'], ['ves a una benzinera', 'parada'], ['vull posar benzina', 'parada'],
    ['tinc gana', 'parada'], ['fes callar la veu', 'silenci'], ['hi ha algun accident', 'queHiHa'], ['on puc aparcar', 'aparca'], ['evita els peatges', 'evita'],
    ['porta m al carrer de la Música', 'desti:carrer de la musica'], ['vull anar a Sant Joan', 'desti:sant joan'], ['quita la música por favor', 'musica'], ['turn off the music', 'musica'], ['el primer', 'tria'], ['porta m al segon', 'tria'], ['no, una altra', 'tria'], ['the second one', 'tria'],
    ['primer de maig', 'desti:primer de maig'], ['puja el volum', 'volum']];
  for (const [t, esperat] of naturals) assert.equal(esperat.includes(':') ? o(t) : NAV.interpretaOrdre(t).accio, esperat, t);
  for (const [t, esperat] of casos) assert.equal(o(t), esperat, t);
  assert.equal(o('Bilbora eraman nazazu', 'eu'), 'desti:bilbo');
  assert.equal(o('Gasteizera joan nahi dut', 'eu'), 'desti:gasteiz');
  assert.equal(NAV.interpretaOrdre('carrer major 8').verb, false);
});

prova('ubicacions d\'altres apps', () => {
  const L = (t) => J(NAV.llegeixUbicacio(t));
  assert.deepEqual(L('geo:41.15,1.11?q=41.15,1.11(Casa Pep)'), { lat: 41.15, lon: 1.11, nom: 'Casa Pep' });
  assert.deepEqual(L('geo:0,0?q=Carrer+Major+1,+Reus'), { q: 'Carrer Major 1, Reus' });
  assert.deepEqual(L('https://maps.google.com/maps?q=41.3874%2C2.1686&z=17&hl=es'), { lat: 41.3874, lon: 2.1686, nom: '' });
  assert.deepEqual(L('Sagrada Família\nhttps://www.google.com/maps/place/Sagrada+Fam%C3%ADlia/@41.4036,2.1744,17z/data=!3m1!4b1!4m6!3m5!1s0x0:0x0!8m2!3d41.4036299!4d2.1743558'),
    { lat: 41.4036299, lon: 2.1743558, nom: 'Sagrada Família' });
  assert.deepEqual(L('https://www.google.com/maps/dir/?api=1&destination=Lleida'), { q: 'Lleida' });
  assert.deepEqual(L('https://maps.app.goo.gl/AbC123'), { curt: 'https://maps.app.goo.gl/AbC123' });
  assert.deepEqual(L('https://maps.apple.com/?ll=41.1,1.2&q=Platja'), { lat: 41.1, lon: 1.2, nom: 'Platja' });
  assert.deepEqual(L('https://waze.com/ul?ll=41.6,0.62&navigate=yes'), { lat: 41.6, lon: 0.62, nom: '' });
  assert.deepEqual(L('https://www.openstreetmap.org/#map=17/41.25/1.25'), { lat: 41.25, lon: 1.25, nom: '' });
  assert.deepEqual(L('google.navigation:q=41.5,2.1'), { lat: 41.5, lon: 2.1, nom: '' });
  assert.deepEqual(L('Plaça Major, Vic'), { q: 'Plaça Major, Vic' });
  assert.equal(NAV.horaSortida(new Date(2026, 0, 1, 10, 0), 3600, 300).getHours(), 8);
});
prova('textos de taules (avisos, llocs desats, combustibles) traduïts', () => {
  const app = readFileSync('www/app.js', 'utf8').replace(/\r\n/g, '\n'), falten = [];
  for (const nom of ['TITOL_AVIS', 'CATS_DESA', 'NOM_COMB', 'CAT_PARADA', 'DESC_SCT']) {
    const i = app.indexOf(`const ${nom} = `), tros = app.slice(i, app.indexOf(';\n', i));
    for (const m of tros.matchAll(/'((?:[^'\\]|\\.)*)'/g)) {
      const k = m[1].replace(/\\'/g, "'");
      if (!/\p{L}{3}/u.test(k) || /^(cafe|restaurant|charging_station|rest_area|\w+_\w+)$/.test(k) || /^#/.test(k)) continue;
      if (!(k in TR.en)) falten.push(`${nom}: ${k}`);
    }
  }
  for (const p of JSON.parse(readFileSync('../XoriguerRadars/www/mapes.json', 'utf8').replace(/^\uFEFF/, '') || '{"paquets":[]}').paquets || []) {
    for (const k of [p.nom, p.pais]) if (!(k in TR.en)) falten.push('mapes.json: ' + k);
  }
  assert.deepEqual([...new Set(falten)], []);
});
prova('davant d\'una rotonda no es diu «manteniu-vos a la dreta», i l\'arribada diu el costat (28/12/2026)', () => {
  const pas = (type, modifier, distance, exit) => ({ distance, duration: distance / 14, name: 'C-37', maneuver: { type, modifier, exit, location: [1.26, 41.3] } });
  const polil = (pts) => { let s = '', a = 0, b = 0; const e = (v) => { v = v < 0 ? ~(v << 1) : v << 1; let r = ''; while (v >= 32) { r += String.fromCharCode((32 | (v & 31)) + 63); v >>= 5; } return r + String.fromCharCode(v + 63); };
    for (const [x, y] of pts) { const la = Math.round(y * 1e6), lo = Math.round(x * 1e6); s += e(la - a) + e(lo - b); a = la; b = lo; } return s; };
  const fes = (mod, m) => NAV.model({ routes: [{ duration: 70, geometry: polil([[1.26, 41.3], [1.26, 41.309]]), legs: [{ steps: [pas('depart', '', 500), pas('continue', mod, m), pas('roundabout', 'slight right', 400, 2), pas('arrive', '', 0)] }] }] }, []);
  assert.equal(fes('slight right', 47).passos[1].mut, true);
  assert.equal(fes('slight right', 200).passos[1].mut, false);   // lluny de la rotonda sí que és una maniobra
  assert.equal(fes('right', 47).passos[1].mut, false);           // un gir de debò es diu
  const rt = fes('slight right', 47), diu = (lon, lat) => NAV.accio(NAV.costatArribada(rt, [{ lon, lat }]).passos.at(-1));
  assert.equal(diu(1.2602, 41.309), 'Heu arribat. La destinació és a la dreta');
  assert.equal(diu(1.2598, 41.309), "Heu arribat. La destinació és a l'esquerra");
  assert.equal(diu(1.26, 41.3093), 'Heu arribat. La destinació és al davant');
  rt.passos.at(-1).mod = ''; assert.equal(diu(1.26001, 41.309), 'Heu arribat a la destinació');   // a sobre del carrer: no se sap
  for (const t of ['quan falta', 'cuan falta', 'gran falta', 'Juan falta', 'quan falda']) assert.equal(NAV.interpretaOrdre(t, 'ca').accio, 'temps');
  assert.equal(NAV.millorVersio(['Vint falta', 'quant falta'], 'ca'), 'quant falta');
  assert.equal(NAV.millorVersio(['Granada', 'acaba la ruta'], 'ca'), 'Granada');   // el que no es pot desfer, només a la primera
  assert.equal(NAV.millorVersio(["porta'm a Valls", 'quant falta'], 'ca'), "porta'm a Valls");
  const ap = (n, l) => { const x = NAV.adrecaPorta(n, l); return x && `${x.carrer} ${x.num}, ${x.poble}`; };
  assert.equal(ap('Carrer de la Cort 8', 'Valls, Alt Camp, España'), 'Carrer de la Cort 8, Valls');
  assert.equal(ap('Hospital Veterinari', 'Carrer Sant Antoni 5, La Canonja'), 'Carrer Sant Antoni 5, La Canonja');
  assert.equal(ap('Carniques', "Carrer del Mas de l'Abat, 138, Vila-seca"), "Carrer del Mas de l'Abat 138, Vila-seca");
  assert.equal(ap('Hospital', 'Muralla del Castell, Valls'), null); assert.equal(ap('Bar 9', ''), null); assert.equal(ap('Bar 9', 'Carrer Major 3, Valls'), 'Carrer Major 3, Valls');
  // amb el punt de la porta (3 m de la línia, carrer estret) sí que se sap; a menys de 2 m o massa lluny, no
  assert.equal(NAV.costatPortal(rt, { lon: 1.26004, lat: 41.3091 }), true); assert.equal(rt.passos.at(-1).mod, 'right');
  assert.equal(NAV.costatPortal(rt, { lon: 1.25996, lat: 41.3089 }), true); assert.equal(rt.passos.at(-1).mod, 'left');
  assert.equal(NAV.costatPortal(rt, { lon: 1.26001, lat: 41.309 }), false); assert.equal(NAV.costatPortal(rt, { lon: 1.261, lat: 41.309 }), false);
  const rot = { tipus: 'roundabout', mod: 'right', sortida: 2, ini: 0, dest: { llocs: [], refs: [] }, nom: '', ref: '', carrils: [{ bo: false, dir: [] }, { bo: true, dir: [] }] };
  assert.doesNotMatch(NAV.frase(rot, 200, 'aprop', null, 'ca'), /carril/);
});
prova('la mateixa carretera recta no és cap «ramal» ni cap «manteniu-vos» (C-37 a Valls, 28/12/2026)', () => {
  const fes = (man, creu, nom = 'C-37') => NAV.model({ routes: [{ duration: 60, geometry: '??_ibE_ibE', legs: [{ steps: [
    { distance: 100, duration: 5, name: 'Carretera de Barcelona', ref: 'C-37', maneuver: { type: 'depart' } },
    { distance: 100, duration: 5, name: 'Carretera de Barcelona', ref: nom, maneuver: man, intersections: [creu] },
    { distance: 0, duration: 0, name: '', maneuver: { type: 'arrive' } }] }] }] }, []).passos[1];
  const fork = { type: 'fork', modifier: 'slight left', bearing_before: 51, bearing_after: 51 };
  assert.equal(fes({ type: 'on ramp', modifier: 'straight' }, {}).mut, true);
  assert.equal(fes({ type: 'on ramp', modifier: 'straight' }, {}, 'A-27').mut, false);
  const esq = { bearings: [51, 40, 231], entry: [true, true, false], in: 2, out: 0, lanes: [{ valid: false, indications: ['slight left'] }, { valid: true, indications: ['straight'] }] };
  assert.equal(fes({ ...fork, modifier: 'slight right' }, esq).mut, true);
  assert.equal(fes(fork, { ...esq, lanes: [{ valid: true, indications: ['straight'] }, { valid: false, indications: ['slight right'] }] }).mut, false);   // el de la dreta se'n va: s'ha de dir
  assert.equal(fes({ type: 'on ramp', modifier: 'slight right' }, {}).mut, false);
  assert.equal(fes(fork, { bearings: [51, 89, 231], entry: [true, true, false], in: 2, out: 0 }).mut, true);
  assert.equal(fes(fork, { bearings: [51, 63, 231], entry: [true, true, false], in: 2, out: 0 }).mut, false);   // una sortida d'autovia
});
prova('en una cruïlla es diu «gireu», no «manteniu-vos», encara que la carretera es digui igual (N-240a a Vallmoll, 28/12/2026)', () => {
  const fes = (type, modifier, abans, despres, creu, mes = {}) => NAV.model({ routes: [{ duration: 60, geometry: '??_ibE_ibE', legs: [{ steps: [
    { distance: 100, duration: 5, name: 'Avinguda', ref: 'N-240a', maneuver: { type: 'depart' } },
    { distance: 100, duration: 5, name: '', ref: 'N-240a', maneuver: { type, modifier, bearing_before: abans, bearing_after: despres }, intersections: [creu], ...mes },
    { distance: 0, duration: 0, name: '', maneuver: { type: 'arrive' } }] }] }] }, []).passos[1];
  const vallmoll = { bearings: [10, 21, 108, 182, 191, 276, 291], entry: [false, true, true, false, true, false, true], in: 5, out: 1 };
  assert.equal(fes('continue', 'left', 96, 21, vallmoll).tipus, 'turn');
  const y = { bearings: [340, 30, 180], entry: [true, true, false], in: 2, out: 0 };
  assert.equal(fes('fork', 'slight left', 0, 340, y).tipus, 'turn');
  assert.equal(fes('fork', 'slight left', 0, 340, { ...y, classes: ['motorway'] }).tipus, 'fork');
  assert.equal(fes('fork', 'slight left', 0, 340, y, { destinations: 'A-27: Lleida' }).tipus, 'fork');
  assert.equal(fes('fork', 'slight left', 0, 355, { ...y, bearings: [355, 10, 180] }).tipus, 'fork');   // bifurcació suau
  // Incorporació: l'únic altre camí és enrere → no es diu res
  assert.equal(fes('turn', 'slight right', 0, 12, { bearings: [12, 195, 180], entry: [true, true, false], in: 2, out: 0 }).mut, true);
  // La carretera es desvia a la dreta i s'ha de triar la branca de l'esquerra: «manteniu-vos», no «gireu»
  assert.equal(fes('turn', 'slight left', 0, 16, { bearings: [16, 30, 180], entry: [true, true, false], in: 2, out: 0 }).tipus, 'fork');
  // Un gir de debò en un carrer de sentit únic (recte no s'hi pot anar) s'ha de dir
  const unic = fes('turn', 'left', 0, 270, { bearings: [270, 0, 180], entry: [true, false, false], in: 2, out: 0 });
  assert.equal(unic.tipus + unic.mut, 'turnfalse');
  const revolt = fes('new name', 'left', 0, 280, { bearings: [280, 180], entry: [true, false], in: 1, out: 0 });
  assert.equal(revolt.mut, true);   // un revolt sense cap altre camí
});
prova('rotondes petites que el servidor no anuncia i girs partits en dos (polígon de Valls, 29/12/2026)', () => {
  const d = JSON.parse(readFileSync('proves/rotondes-valls.json', 'utf8')), rt = NAV.model(d.ruta, []);
  assert.equal(NAV.rotondesAmagades(rt, d.edges), true);
  const r = rt.passos.filter((p) => p.tipus === 'roundabout');
  assert.equal(r.map((p) => p.sortida).join(), '3,1');
  assert.equal(NAV.frase({ ...r[0], avisat: true }, 40, 'ara', null, 'ca-ES', r[1]), 'Agafeu la tercera sortida, i després agafeu la primera sortida.');
  assert.equal(NAV.frase({ ...r[1], avisat: true }, 10, 'ara', null, 'ca-ES', null), 'Agafeu la primera sortida.');
  assert.equal(NAV.rotondesAmagades(rt, d.edges), false);   // un segon cop no les repeteix
  rt.passos.forEach((p, i) => { if (i) assert.ok(Math.abs(p.ini - rt.passos[i - 1].fi) < 4); });
  const g = NAV.model(d.illeta, []).passos.filter((p) => p.ini > 700 && p.ini < 1000 && !p.mut);
  assert.equal(g.map((p) => p.tipus + p.mod).join(), 'turnleft');
});
prova('la ràdio o una conversa no és cap ordre (29/12/2026)', () => {
  for (const s of ['avui hem parlat amb el director de la música del festival', 'ayer el accidente dejó dos heridos en la carretera']) assert.equal(NAV.xerrada(s), true, s);
  for (const s of ['posa música', 'hi ha un cotxe parat al voral de la dreta', 'apaga la música que vull escoltar la ràdio', 'porta\'m a l\'Hotel Avenida de la ciutat de Lleida',
    'quant falta per arribar a la propera gasolinera barata', 'avisa la Maria que arribaré un quart d\'hora tard']) assert.equal(NAV.xerrada(s), false, s);
  assert.notEqual(NAV.interpretaOrdre('la nova cançó del grup', 'ca').accio, 'musica');
  assert.equal(NAV.interpretaOrdre('pots posar una mica de música', 'ca').accio, 'musica');
});
prova('un gir de 90° dins d\'un pas que Valhalla no dona es diu igualment; els noms repetits, un sol cop', () => {
  // 111 m cap al nord i 111 m cap a l'est, sense canvi de nom; recte continua un altre camí
  const pas = { distance: 222, duration: 20, name: 'Camí vell', geometry: { coordinates: [[0, 0], [0, 0.0005], [0, 0.001], [0.0005, 0.001], [0.001, 0.001]] }, maneuver: { type: 'depart' }, intersections: [
    { location: [0, 0], bearings: [0], entry: [true], out: 0 }, { location: [0, 0.001], bearings: [90, 2, 180], entry: [true, true, false], in: 2, out: 0 }] };
  const rt = NAV.model({ routes: [{ duration: 20, geometry: '??o}@?o}@??o}@?o}@', legs: [{ steps: [pas, { distance: 0, duration: 0, name: '', maneuver: { type: 'arrive' } }] }] }] }, []);
  assert.equal(rt.passos.map((p) => p.tipus + ' ' + p.mod).join('|'), 'depart |turn right|arrive ');
  assert.ok(Math.abs(rt.passos[1].ini - rt.m / 2) < 2 && Math.abs(rt.passos[0].fi - rt.passos[1].ini) < 0.01);
  assert.equal(NAV.netejaNom("Carrer de l'Abat Llort; Carrer Abat Llort"), "Carrer de l'Abat Llort");
  assert.equal(NAV.netejaNom('Plaça de Tetuan; Plaza de Tetuán').split(' / ').length, 2);
});
prova('un canvi de nom no tapa la rotonda de després (Valls, 25/12/2026)', () => {
  const rt = { passos: [{ tipus: 'depart', ini: 0, fi: 1059, s: 60 }, { tipus: 'new name', mod: 'straight', mut: true, ini: 1059, fi: 1119, s: 8 },
    { tipus: 'roundabout', sortida: 2, ini: 1119, fi: 1151, s: 5 }, { tipus: 'exit roundabout', mut: true, ini: 1151, fi: 3508, s: 130 }, { tipus: 'turn', mod: 'right', ini: 3508, fi: 3600, s: 9 }] };
  assert.equal(NAV.seguent(rt, 0, true), 2); assert.equal(NAV.seguent(rt, 1, true), 2);
  assert.equal(NAV.seguent(rt, 2, true), 3);   // dins la rotonda encara no es diu el gir següent
  assert.equal(NAV.seguent(rt, 3, true), 4);
  const amb = { passos: rt.passos.map((p, i) => (i === 1 ? { ...p, carrils: [{ bo: true }, { bo: false }] } : p)) };
  assert.equal(NAV.seguent(amb, 0), 1); assert.equal(NAV.seguent(amb, 0, true), 2);   // els carrils es veuen, però la veu no s'hi atura
  const r = { tipus: 'roundabout', mod: 'right', sortida: 2, dest: { llocs: [], refs: [] } };
  assert.equal(NAV.frase({ ...r, avisat: true }, 0, 'ara', null, 'ca'), 'Agafeu la segona sortida.');
  assert.equal(NAV.frase({ ...r, avisat: false }, 0, 'ara', null, 'ca'), 'A la rotonda, agafeu la segona sortida.');
});
prova('semàfors d\'OpenStreetMap a sobre de la ruta', () => {
  const pts = [[1.25, 41.28], [1.25, 41.29]], m = NAV.dist(...pts), rt = { pts, acum: [0, m], m };
  const d = [4128100, 125000, 30, 0, 5, 0, 300, 20];   // a 111 m, a 145 m, a 150 m (la mateixa cruïlla) i un a 17 m del carrer
  const r = NAV.semaforsRuta(rt, NAV.indexSemafors(d), [140, 900]).map(Math.round);
  assert.deepEqual([...r], [111, 145, 900]);
  const j = JSON.parse(readFileSync('www/semafors.json', 'utf8'));
  assert.ok(j.d.length > 80000 && j.d.length % 2 === 0);
});
prova('passos a nivell i ressalts a sobre de la ruta', () => {
  const pts = [[1.25, 41.28], [1.25, 41.29]], m = NAV.dist(...pts), rt = { pts, acum: [0, m], m };
  const g = { t: NAV.indexSemafors([4128100, 125000, 20, 0, 300, 0, 100, 20]), r: NAV.indexSemafors([4128200, 125000]) };   // dues vies = un pas; un a 17 m, fora
  assert.deepEqual(J(NAV.passosRuta(rt, g)).map((x) => [x.t, Math.round(x.al)]), [['t', 111], ['r', 222], ['t', 467]]);
  assert.equal(NAV.passosRuta(rt, null).length, 0);
  const j = JSON.parse(readFileSync('www/passos.json', 'utf8'));
  assert.ok(j.t.length > 7000 && j.r.length > 24000 && j.t.length % 2 === 0 && j.r.length % 2 === 0);
});
prova('a quin carril cal posar-se: només als darrers 2 km i a l\'autovia', () => {
  const p = { tipus: 'off ramp', mod: 'slight right', carrils: [{ bo: false }, { bo: true }, { bo: true }] };
  assert.equal(NAV.frasePosat(p, 1900, 30), "Poseu-vos als 2 carrils de la dreta");
  assert.equal(NAV.frasePosat(p, 2100, 30), ''); assert.equal(NAV.frasePosat(p, 1500, 13), '');
  assert.equal(NAV.frasePosat({ tipus: 'off ramp', mod: 'slight left' }, 900, 30), "Poseu-vos al carril de l'esquerra");
  assert.equal(NAV.frasePosat({ tipus: 'fork', mod: 'slight left' }, 900, 30), '');
});
prova('còpia de seguretat: es recupera i no deixa passar res estrany', () => {
  const def = { radars: true, ritme: 1, mode: 'auto', alcada: '' }, casa = { nom: 'Casa', lloc: 'Vallmoll', lat: 41.24, lon: 1.25 };
  const c = J(NAV.llegeixCopia(JSON.stringify({ app: 'xoriguer-mapes', copia: 1, llocs: { casa, pref: [casa, { nom: 'x', lat: 'a', lon: 1 }, null, { nom: 'y', lat: 400, lon: 1 }], rec: 'no' },
    ajustos: { radars: 'si', ritme: '1.2', mode: '<img src=x>', alcada: 2.5, dolent: 1 }, viatges: [{ lloc: casa, o: [1, 41], dia: 2, min: 480, t: 5 }, { dia: 9 }] }), def));
  assert.deepEqual(c.llocs, { casa, feina: null, pref: [casa], rec: [] });
  assert.deepEqual(c.ajustos, { ritme: '1.2', alcada: 2.5 }); assert.equal(c.viatges.length, 1);
  const s = NAV.llegeixCopia(JSON.stringify({ app: 'xoriguer-mapes', copia: 1, llocs: {}, semafors: [[1.2, 41.3], ['x', 1], [1, 95], null] }), def);
  assert.equal(JSON.stringify(s.semafors), '[[1.2,41.3]]');
  assert.equal(c.semafors.length, 0);
  // un semàfor afegit per l'usuari compta a la ruta que hi passa per sobre
  const rtS = { pts: [[1.2, 41.3], [1.2, 41.31]], acum: [0, 1112] };
  assert.equal(NAV.semaforsRuta(rtS, NAV.indexPunts([[1.2, 41.305], [1.201, 41.305]])).length, 1);
  for (const t of ['', '[]', 'null', '{"app":"altra","copia":1,"llocs":{}}']) assert.equal(NAV.llegeixCopia(t, def), null);
});
prova('sintaxi', () => {
  for (const f of readdirSync('www').filter((f) => f.endsWith('.js'))) {
    const codi = readFileSync('www/' + f, 'utf8');
    // Els mòduls (import/export) es comproven com a mòduls: «node --check fitxer.js» no hi veu els errors.
    if (/^(import|export) /m.test(codi)) execFileSync(process.execPath, ['--input-type=module', '--check'], { input: codi, stdio: ['pipe', 'pipe', 'pipe'] });
    else execFileSync(process.execPath, ['--check', 'www/' + f]);
  }
});
console.log(`${n} proves bé`);
