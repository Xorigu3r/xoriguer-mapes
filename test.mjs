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
  assert.equal(NAV.frase(c33, 2000, 'lluny', null, 'ca'), 'D\'aquí a 2 quilòmetres, fes servir el carril de la dreta per agafar la sortida en direcció a Barcelona, Girona.');
  assert.equal(NAV.frase(c33, 600, 'aprop', null, 'ca'), 'D\'aquí a 600 metres, fes servir el carril de la dreta per agafar la sortida.');
  const forq = rt.passos.find((p) => p.tipus === 'fork' && p.carrils);
  assert.equal(NAV.frase(forq, 1000, 'lluny', null, 'ca'), 'D\'aquí a 1 quilòmetre, fes servir els 2 carrils de la dreta per continuar en direcció a Barcelona Rondes, Port Zal.');
  const s22 = rt.passos.find((p) => p.exit === '22');
  assert.equal(NAV.frase(s22, 800, 'lluny', null, 'ca'), 'D\'aquí a 800 metres, fes servir el carril de la dreta per agafar la sortida 22 en direcció a Pla de Palau, Via Laietana.');
  assert.equal(NAV.frase(s22, 0, 'ara', null, 'ca'), 'Agafa la sortida 22 en direcció a Pla de Palau, Via Laietana.');
  const i = rt.passos.findIndex((p) => p.nom === 'Pla de Palau'), gir = rt.passos[i];
  assert.equal(NAV.frase(gir, 200, 'aprop', null, 'ca'), 'D\'aquí a 200 metres, gira a la dreta.');
  assert.equal(NAV.frase(gir, 0, 'ara', null, 'ca', rt.passos[i + 1]), 'Al semàfor, gira a la dreta cap a Pla de Palau.');
  assert.equal(NAV.frase(gir, 0, 'ara', null, 'ca', { ...rt.passos[i + 1], ini: gir.ini + 100 }), 'Al semàfor, gira a la dreta, i després gira a l\'esquerra.');
  assert.equal(NAV.frase(gir, 200, 'aprop', null, 'ca', null, 1), 'Al proper semàfor, gira a la dreta.');
  assert.equal(NAV.frase(gir, 200, 'aprop', null, 'ca', null, 2), 'Al segon semàfor, gira a la dreta.');
  assert.equal(NAV.frase(gir, 400, 'aprop', null, 'ca', null, 3), 'D\'aquí a 400 metres, gira a la dreta.');
  assert.equal(NAV.inici(rt), 'Ves cap a l\'oest per Plaça Major, i després gira a l\'esquerra.');
  const rot = rt.passos.find((p) => p.tipus === 'roundabout');
  assert.match(NAV.accio(rot), /^A la rotonda, agafa la (primera|segona|tercera|quarta|cinquena|sisena) sortida$/);
  // a la mateixa rotonda, només la sortida (curta), sense «en direcció a» ni «i després surt de la rotonda»
  assert.match(NAV.frase(rot, 0, 'ara', null, 'ca', { tipus: 'exit roundabout', mod: '', ini: rot.ini + 30, dest: { llocs: [], refs: [] } }), /^Agafa la (primera|segona|tercera|quarta|cinquena|sisena) sortida\.$/);
  assert.match(NAV.frase(rot, 200, 'aprop', null, 'ca'), /^D'aquí a 200 metres, a la rotonda, agafa la \w+ sortida\.$/);
  assert.equal(NAV.frase({ ...rot, sortida: 8 }, 0, 'ara', null, 'ca'), 'A la rotonda, agafa la sortida 8.');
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
  assert.equal(NAV.frase(s, 600, 'aprop', null, 'ca', null, 0, 1), 'D\'aquí a 600 metres, agafa la sortida 9. Atenció: no és la primera sortida, és la segona.');
  assert.equal(NAV.frase(s, 0, 'ara', null, 'ca', null, 0, 1), 'Agafa la sortida 9.');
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
  assert.equal(NAV.frase(par[0], 0, 'ara', null, 'ca'), 'Has arribat a la parada.');
  assert.match(NAV.frase(par[0], 800, 'lluny', null, 'ca'), /arribaràs a la parada/);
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
  assert.equal(NAV.interpretaOrdre('carrer reixat 10').verb, false);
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
prova('sintaxi', () => {
  for (const f of readdirSync('www').filter((f) => f.endsWith('.js'))) {
    const codi = readFileSync('www/' + f, 'utf8');
    // Els mòduls (import/export) es comproven com a mòduls: «node --check fitxer.js» no hi veu els errors.
    if (/^(import|export) /m.test(codi)) execFileSync(process.execPath, ['--input-type=module', '--check'], { input: codi, stdio: ['pipe', 'pipe', 'pipe'] });
    else execFileSync(process.execPath, ['--check', 'www/' + f]);
  }
});
console.log(`${n} proves bé`);
