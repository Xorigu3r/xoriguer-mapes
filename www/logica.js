/* Xoriguer Mapes — lògica sense pantalla (es prova amb `node test.mjs`).
 * Ruta de Valhalla en format OSRM (banner/voice instructions, carrils, sortides, destins) → model propi:
 *   { pts:[[lon,lat]], acum:[m], m, s, passos:[{ini, fi, tipus, mod, sortida, nom, ref, dest, exit, carrils, s}], limits:[[ini,fi,kmh]] }
 * Progrés sobre la ruta, frases de veu (amb T_, en 4 idiomes), quan s'han de dir i radars al davant. */
'use strict';
(function (g) {
  const R = 6371008.8, rad = Math.PI / 180;

  /** Polilínia codificada (precisió 6 per a Valhalla) → [[lon, lat]]. */
  function descodifica(s, prec = 6) {
    const f = 10 ** prec, out = [];
    let i = 0, lat = 0, lon = 0;
    while (i < s.length) {
      for (const k of [0, 1]) {
        let b, sh = 0, r = 0;
        do { b = s.charCodeAt(i++) - 63; r |= (b & 0x1f) << sh; sh += 5; } while (b >= 0x20);
        const d = r & 1 ? ~(r >> 1) : r >> 1;
        if (k === 0) lat += d; else lon += d;
      }
      out.push([lon / f, lat / f]);
    }
    return out;
  }

  function dist(a, b) {   // [lon, lat]
    const dLa = (b[1] - a[1]) * rad, dLo = (b[0] - a[0]) * rad;
    const h = Math.sin(dLa / 2) ** 2 + Math.cos(a[1] * rad) * Math.cos(b[1] * rad) * Math.sin(dLo / 2) ** 2;
    return 2 * R * Math.asin(Math.min(1, Math.sqrt(h)));
  }
  function rumb(a, b) {
    const y = Math.sin((b[0] - a[0]) * rad) * Math.cos(b[1] * rad);
    const x = Math.cos(a[1] * rad) * Math.sin(b[1] * rad) - Math.sin(a[1] * rad) * Math.cos(b[1] * rad) * Math.cos((b[0] - a[0]) * rad);
    return (Math.atan2(y, x) / rad + 360) % 360;
  }
  const difAngle = (a, b) => Math.abs(((a - b + 540) % 360) - 180);

  /** Projecció d'un punt p sobre el segment a-b (aprox. plana local). Retorna { t (0..1), d (m) }. */
  function projecta(p, a, b) {
    const kx = Math.cos(p[1] * rad) * R * rad, ky = R * rad;
    const ax = (a[0] - p[0]) * kx, ay = (a[1] - p[1]) * ky, bx = (b[0] - p[0]) * kx, by = (b[1] - p[1]) * ky;
    const dx = bx - ax, dy = by - ay, l2 = dx * dx + dy * dy;
    let t = l2 ? -(ax * dx + ay * dy) / l2 : 0;
    t = Math.max(0, Math.min(1, t));
    const x = ax + t * dx, y = ay + t * dy;
    return { t, d: Math.sqrt(x * x + y * y) };
  }

  /** Destins d'OSRM («C-33: Barcelona, Girona») → { refs:['C-33'], llocs:['Barcelona','Girona'] }. */
  function destins(s) {
    if (!s) return { refs: [], llocs: [] };
    const i = s.indexOf(': ');
    const refs = i >= 0 ? s.slice(0, i).split(/,\s*/) : [];
    const llocs = (i >= 0 ? s.slice(i + 2) : s).split(/,\s*/).filter(Boolean);
    return { refs: refs.filter(Boolean), llocs };
  }

  /** Resposta de Valhalla (format osrm) → model propi. */
  function model(resp, limitsEdges) {
    const r = resp.routes[0];
    const pts = descodifica(r.geometry);
    const acum = [0];
    for (let i = 1; i < pts.length; i++) acum.push(acum[i - 1] + dist(pts[i - 1], pts[i]));
    const passos = [];
    let ini = 0, peatgeM = 0;
    r.legs.forEach((leg, li) => leg.steps.forEach((s, si) => {
      const m = s.maneuver || {};
      // Parada a mig camí: el «depart» del tram següent no es diu (s'ajunta a l'arribada a la parada)
      if (li > 0 && si === 0 && m.type === 'depart' && passos.length) { const u = passos[passos.length - 1]; u.fi += s.distance; u.s += s.duration; ini += s.distance; return; }
      // Carrils del punt on es fa la maniobra (el primer encreuament del pas); els altres són de cruïlles que es passen de llarg.
      const carr = s.intersections && s.intersections[0] && s.intersections[0].lanes && s.intersections[0].lanes.length ? s.intersections[0] : null;
      const d = destins(s.destinations);
      if ((s.intersections || []).some((x) => (x.classes || []).includes('toll'))) peatgeM += s.distance;
      passos.push({
        ini, fi: ini + s.distance, s: s.duration,
        tipus: m.type, mod: m.modifier || '', sortida: m.exit || 0, loc: m.location,
        nom: s.name || '', ref: s.ref || '', dest: d, exit: s.exits || '',
        // Seguir recte quan la via només canvia de nom: es mostra però no es diu (com Apple Maps).
        mut: (m.type === 'new name' || m.type === 'continue') && (!m.modifier || m.modifier === 'straight'),
        carrils: carr ? carr.lanes.map((l) => ({ dir: l.indications || [], bo: !!l.valid, act: !!l.active, usa: l.valid_indication || '' })) : null,
        parada: m.type === 'arrive' && li < r.legs.length - 1,
      });
      ini += s.distance;
    }));
    // La suma de distàncies dels passos i la de la geometria no coincideixen exactament: s'escala a la geometria.
    const k = ini ? acum[acum.length - 1] / ini : 1;
    for (const p of passos) { p.ini *= k; p.fi *= k; }
    const limits = [];
    for (const e of limitsEdges || []) {
      if (!e.speed_limit || e.speed_limit <= 0 || e.speed_limit > 150) continue;
      const a = acum[Math.min(e.begin_shape_index, acum.length - 1)], b = acum[Math.min(e.end_shape_index, acum.length - 1)];
      const ult = limits[limits.length - 1];
      if (ult && ult[2] === e.speed_limit && Math.abs(ult[1] - a) < 1) ult[1] = b; else limits.push([a, b, e.speed_limit]);
    }
    const rt = { pts, acum, m: acum[acum.length - 1], s: r.duration, passos, limits, peatge: !!(limitsEdges || []).some((e) => e.toll), peatgeM: peatgeM * k };
    rt.semafors = semafors(rt, limitsEdges);
    marcaSemafors(rt);
    rt.sortides = sortides(rt, limitsEdges);
    marcaSortides(rt);
    return rt;
  }
  /** Sortides de l'autopista/autovia que la ruta passa de llarg (m des de l'inici i costat). Valhalla les dona com a arestes
   *  «ramp» que surten (driveability forward/both) del node final d'una aresta de la via principal. Les de menys de 250 m del
   *  mateix costat són la mateixa sortida (OSM la parteix en trossos). */
  function sortides(rt, edges) {
    const out = [];
    for (const e of edges || []) {
      if (e.use !== 'road' || !['motorway', 'trunk', 'primary'].includes(e.road_class) || e.end_heading == null) continue;
      for (const i of (e.end_node && e.end_node.intersecting_edges) || []) {
        if (i.use !== 'ramp' || !['forward', 'both'].includes(i.driveability) || i.begin_heading == null) continue;
        const gir = ((i.begin_heading - e.end_heading + 540) % 360) - 180;   // + cap a la dreta
        const costat = gir >= 0 ? 'dreta' : 'esquerra';
        const al = rt.acum[Math.min(e.end_shape_index, rt.acum.length - 1)];
        if (out.some((x) => x.costat === costat && Math.abs(x.al - al) < 250)) continue;
        out.push({ al, costat });
      }
    }
    return out.sort((a, b) => a.al - b.al);
  }
  const esSortida = (p) => p.tipus === 'off ramp' || (p.tipus === 'fork' && !!p.exit);
  const costatPas = (p) => (/left/.test(p.mod || '') ? 'esquerra' : 'dreta');
  /** Per a cada sortida de la ruta, les sortides del mateix costat que hi ha just abans (fins a 1,2 km): les que no s'han d'agafar. */
  const SORT_ABANS = 1200;
  function marcaSortides(rt) {
    for (const p of rt.passos) {
      p.sortidesAbans = !esSortida(p) ? [] : (rt.sortides || [])
        .filter((x) => x.costat === costatPas(p) && x.al < p.ini - 80 && x.al >= p.ini - SORT_ABANS).map((x) => x.al);
    }
  }
  /** Quantes sortides falten per passar abans de la bona, des d'on som. */
  function sortidesPerPassar(p, al) { return (p.sortidesAbans || []).filter((a) => a > al + 20).length; }
  /** Si som a punt de passar una sortida que no és la bona (a menys de `davant` m), → { al, queden } (queden: les que falten
   *  després d'aquesta abans de la bona). Si no, null. */
  function sortidaFalsa(p, al, davant) {
    const x = (p.sortidesAbans || []).find((a) => a > al && a - al <= davant);
    return x == null ? null : { al: x, queden: (p.sortidesAbans || []).filter((a) => a > x + 20).length };
  }
  /** On hi ha semàfors (m des de l'inici). Valhalla marca l'aresta que acaba en un semàfor (edge.traffic_signal) o el node
   *  (node.traffic_signal). Els d'una mateixa cruïlla (a menys de 30 m) compten com un de sol. */
  function semafors(rt, edges) {
    const out = [];
    for (const e of edges || []) {
      if (!e.traffic_signal && !(e.end_node && e.end_node.traffic_signal)) continue;
      const al = rt.acum[Math.min(e.end_shape_index, rt.acum.length - 1)];
      if (!out.length || al - out[out.length - 1] > 30) out.push(al);
    }
    return out;
  }
  /** Un gir «té semàfor» si n'hi ha un entre 45 m abans i 10 m després del punt del gir (a OSM sovint es marca a la línia d'aturada). */
  const SEM_ABANS = 45, SEM_DESPRES = 10;
  function marcaSemafors(rt) {
    for (const p of rt.passos) p.semafor = p.tipus !== 'depart' && p.tipus !== 'arrive' && rt.semafors.some((a) => a >= p.ini - SEM_ABANS && a <= p.ini + SEM_DESPRES);
  }
  /** Quin semàfor és el del gir, comptant des d'on som: 1 = el proper, 2 = el segon... 0 si el gir no en té. */
  function ordreSemafor(rt, al, p) {
    if (!p.semafor) return 0;
    const fins = p.ini - SEM_ABANS;
    return 1 + rt.semafors.filter((a) => a > al + 5 && a < fins).length;
  }

  /** On som de la ruta. ant: progrés anterior (per buscar només endavant). → { i, al (m des de l'inici), d (m fora), pt, rumb } */
  function progres(rt, p, ant) {
    const n = rt.pts.length;
    let a0 = 0, a1 = n - 1;
    if (ant) { a0 = Math.max(0, ant.i - 3); a1 = Math.min(n - 1, ant.i + 400); }
    let millor = null;
    const qs = [];
    for (let i = a0; i < a1; i++) {
      const q = projecta(p, rt.pts[i], rt.pts[i + 1]);
      qs.push(q);
      if (!millor || q.d < millor.d) millor = { i, t: q.t, d: q.d };
    }
    // Si la ruta passa dues vegades pel mateix lloc (anar i tornar per entrar a una gasolinera), es queda amb el primer pas que
    // hi coincideix (a menys de 8 m del millor), no amb el de tornada; amb la posició anterior, el primer des d'on érem.
    if (millor) for (let k = 0; k < qs.length; k++) if (qs[k].d <= millor.d + 8) { if (a0 + k !== millor.i) millor = { i: a0 + k, t: qs[k].t, d: qs[k].d }; break; }
    if (!millor) return { i: 0, al: 0, d: dist(p, rt.pts[0]), pt: rt.pts[0], rumb: 0 };
    const A = rt.pts[millor.i], B = rt.pts[millor.i + 1];
    const al = rt.acum[millor.i] + millor.t * (rt.acum[millor.i + 1] - rt.acum[millor.i]);
    return { i: millor.i, al, d: millor.d, pt: [A[0] + (B[0] - A[0]) * millor.t, A[1] + (B[1] - A[1]) * millor.t], rumb: rumb(A, B) };
  }

  /** Punt de la ruta a `al` metres de l'inici (per a la simulació). */
  function puntA(rt, al) {
    const { acum, pts } = rt;
    if (al <= 0) return { pt: pts[0], rumb: rumb(pts[0], pts[1]) };
    if (al >= rt.m) return { pt: pts[pts.length - 1], rumb: rumb(pts[pts.length - 2], pts[pts.length - 1]) };
    let lo = 0, hi = acum.length - 1;
    while (hi - lo > 1) { const mid = (lo + hi) >> 1; if (acum[mid] <= al) lo = mid; else hi = mid; }
    const t = (al - acum[lo]) / ((acum[hi] - acum[lo]) || 1), A = pts[lo], B = pts[hi];
    return { pt: [A[0] + (B[0] - A[0]) * t, A[1] + (B[1] - A[1]) * t], rumb: rumb(A, B) };
  }

  /** Índex del pas que s'acaba de fer (el següent a fer és idx+1). */
  function pasActual(rt, al) {
    let i = 0;
    while (i + 1 < rt.passos.length && rt.passos[i + 1].ini <= al + 0.5) i++;
    return i;
  }
  function limitA(rt, al) {
    for (const l of rt.limits) if (al >= l[0] - 1 && al <= l[1] + 1) return l[2];
    return 0;
  }
  /** Velocitat mitjana prevista d'un pas (m/s): serveix per decidir quan s'avisa. */
  const velPas = (p) => (p.s > 0 ? (p.fi - p.ini) / p.s : 14);

  /* --------------------------------- Frases (veu i pantalla) --------------------------------- */
  const T = (t, s, v) => (t ? t(s, v) : s.replace(/\{(\w+)\}/g, (m, k) => (v && k in v ? v[k] : m)));
  const minuscula = (s) => s.charAt(0).toLowerCase() + s.slice(1);

  /** Acció d'un pas, sense distància: «Gira a la dreta», «Agafa la sortida 22». */
  function accio(p, t) {
    const dreta = p.mod.includes('right'), esq = p.mod.includes('left');
    const A = dreta ? 'a la dreta' : "a l'esquerra", DE = dreta ? 'de la dreta' : "de l'esquerra", costat = dreta || esq;
    switch (p.tipus) {
      case 'depart': return T(t, 'Surt');
      case 'arrive':
        if (p.parada) return T(t, costat ? `La parada és ${A}` : 'Has arribat a la parada');
        return T(t, costat ? `La destinació és ${A}` : 'Has arribat a la destinació');
      case 'roundabout': case 'rotary':
        return p.sortida ? T(t, 'A la rotonda, agafa la sortida {n}', { n: p.sortida }) : T(t, 'Entra a la rotonda');
      case 'exit roundabout': case 'exit rotary': return T(t, 'Surt de la rotonda');
      case 'off ramp': return p.exit ? T(t, 'Agafa la sortida {n}', { n: p.exit.split(';')[0] }) : T(t, costat ? `Agafa la sortida ${DE}` : 'Agafa la sortida');
      case 'on ramp': return T(t, costat ? `Agafa el ramal ${DE}` : 'Agafa el ramal');
      case 'fork': return T(t, costat ? `Mantén-te ${A}` : 'Continua recte');
      case 'merge': return T(t, 'Incorpora\'t');
      case 'end of road': case 'turn': case 'continue': case 'new name': case 'notification': default:
        if (p.mod === 'uturn') return T(t, 'Fes mitja volta');
        if (p.mod === 'straight' || !costat) return T(t, 'Continua recte');
        if (p.tipus === 'continue' || p.tipus === 'new name') return T(t, `Mantén-te ${A}`);
        if (p.mod.startsWith('slight')) return T(t, `Gira lleugerament ${A}`);
        if (p.mod.startsWith('sharp')) return T(t, `Gira tancat ${A}`);
        return T(t, `Gira ${A}`);
    }
  }
  /** La mateixa acció en infinitiu, per dir-la amb els carrils com Apple Maps («Fes servir el carril de la dreta per agafar la
   *  sortida 22»). null si no té sentit amb carrils (rotondes, incorporacions...). */
  function accioInf(p, t) {
    const dreta = p.mod.includes('right'), esq = p.mod.includes('left');
    const A = dreta ? 'a la dreta' : "a l'esquerra", costat = dreta || esq;
    switch (p.tipus) {
      // Els carrils ja diuen el costat: «per agafar la sortida», no «per agafar la sortida de la dreta».
      case 'off ramp': return p.exit ? T(t, 'agafar la sortida {n}', { n: p.exit.split(';')[0] }) : T(t, 'agafar la sortida');
      case 'fork': return T(t, 'continuar');
      case 'turn': case 'continue': case 'new name': case 'end of road':
        if (p.mod === 'uturn') return null;
        if (p.mod === 'straight' || !costat) return T(t, 'continuar recte');
        if (p.tipus === 'continue' || p.tipus === 'new name') return T(t, `mantenir-te ${A}`);
        if (p.mod.startsWith('slight')) return T(t, `girar lleugerament ${A}`);
        if (p.mod.startsWith('sharp')) return T(t, `girar tancat ${A}`);
        return T(t, `girar ${A}`);
      default: return null;
    }
  }
  /** «Fes servir els 2 carrils de la dreta per {accio}». */
  function carrilsPer(q, inf, t) {
    if (q.on === 'mig') return T(t, q.n > 1 ? 'Fes servir els carrils del mig per {accio}' : 'Fes servir el carril del mig per {accio}', { accio: inf });
    const DE = q.on === 'dreta' ? 'de la dreta' : "de l'esquerra";
    if (q.n === 1) return T(t, `Fes servir el carril ${DE} per {accio}`, { accio: inf });
    return T(t, `Fes servir els {n} carrils ${DE} per {accio}`, { n: q.n, accio: inf });
  }
  /** Cap a on: primer els llocs dels cartells; si no n'hi ha, la carretera o el carrer. */
  function capA(p) {
    if (p.dest.llocs.length) return p.dest.llocs.slice(0, 2).join(', ');
    if (p.dest.refs.length) return p.dest.refs[0];
    return p.ref ? p.ref.split(';')[0] : p.nom;
  }
  /** Quins carrils: 'dreta', 'esquerra', 'mig' o '' (tots o cap informació). Torna també quants. */
  function quinsCarrils(c) {
    if (!c || c.length < 2) return null;
    const bons = c.map((x, i) => (x.bo ? i : -1)).filter((i) => i >= 0);
    if (!bons.length || bons.length === c.length) return null;
    const n = bons.length, primer = bons[0], ultim = bons[n - 1];
    if (ultim === c.length - 1 && primer > 0) return { on: 'dreta', n };
    if (primer === 0 && ultim < c.length - 1) return { on: 'esquerra', n };
    return { on: 'mig', n };
  }
  function fraseCarrils(c, t) {
    const q = quinsCarrils(c);
    if (!q) return '';
    if (q.on === 'mig') return T(t, q.n > 1 ? 'Posa\'t als carrils del mig' : 'Posa\'t al carril del mig');
    const DE = q.on === 'dreta' ? 'de la dreta' : "de l'esquerra";
    if (q.n === 1) return T(t, `Posa't al carril ${DE}`);
    return T(t, `Posa't als {n} carrils ${DE}`, { n: q.n });
  }

  /** Distància per a la veu: «700 metres», «1,5 quilòmetres». */
  function distVeu(m, t, loc) {
    if (m < 1000) {
      const r = m >= 300 ? Math.round(m / 100) * 100 : Math.max(10, Math.round(m / 50) * 50 || Math.round(m / 10) * 10);
      if (r < 1000) return T(t, '{n} metres', { n: r });
    }
    const km = m < 10000 ? Math.round(m / 500) / 2 : Math.round(m / 1000);
    return km === 1 ? T(t, '1 quilòmetre') : T(t, '{n} quilòmetres', { n: km.toLocaleString(loc || 'ca') });
  }
  /** Distància a la pantalla: «700 m», «1,4 km». */
  function distText(m, loc) {
    if (m < 1000) return `${m >= 100 ? Math.round(m / 50) * 50 : Math.max(0, Math.round(m / 10) * 10)} m`;
    return `${(m < 10000 ? Math.round(m / 100) / 10 : Math.round(m / 1000)).toLocaleString(loc || 'ca')} km`;
  }

  /** Text que es diu per a un pas, a l'estil d'Apple Maps. on: 'lluny' | 'aprop' | 'ara'. seg: el pas de després.
   *  - lluny: distància + carrils + acció + direcció dels cartells («D'aquí a 2 quilòmetres, fes servir el carril de la dreta
   *    per agafar la sortida 22 en direcció a Pla de Palau.»)
   *  - aprop: curt, sense la direcció («D'aquí a 300 metres, agafa la sortida 22.»)
   *  - ara: l'acció i on vas, i si la maniobra següent ve de seguida, «i després...» («Gira a la dreta cap a Pau Claris, i després
   *    gira a l'esquerra.») */
  function frase(p, m, on, t, loc, seg, sem, abans = 0) {
    if (p.tipus === 'arrive') {
      return (on === 'ara' ? accio(p, t) : T(t, 'D\'aquí a {d}, {accio}', { d: distVeu(m, t, loc), accio: T(t, p.parada ? 'arribaràs a la parada' : 'arribaràs a la destinació') })) + '.';
    }
    const llocs = p.dest.llocs.length ? p.dest.llocs.slice(0, 2).join(', ') : p.dest.refs[0] || '';
    const via = p.nom || (p.ref || '').split(';')[0];
    const cua = on === 'aprop' || p.tipus === 'depart' ? ''
      : llocs ? ' ' + T(t, 'en direcció a {lloc}', { lloc: llocs })
      : via ? ' ' + T(t, 'cap a {lloc}', { lloc: via }) : '';
    const q = on !== 'ara' ? quinsCarrils(p.carrils) : null;
    const inf = q ? accioInf(p, t) : null;
    const a = (q && inf ? carrilsPer(q, inf, t) : accio(p, t)) + cua;
    // Semàfors, com Apple Maps: «Al proper semàfor, gira a la dreta.» i, en arribar-hi, «Al semàfor, gira a la dreta cap a...».
    // sem: quin semàfor és des d'on som (1 = el proper, 2 = el segon); si és més lluny, es diu la distància.
    let s;
    if (on === 'ara') s = p.semafor ? T(t, 'Al semàfor, {accio}', { accio: minuscula(a) }) : a;
    else if (on === 'aprop' && sem === 1) s = T(t, 'Al proper semàfor, {accio}', { accio: minuscula(a) });
    else if (on === 'aprop' && sem === 2) s = T(t, 'Al segon semàfor, {accio}', { accio: minuscula(a) });
    else s = T(t, 'D\'aquí a {d}, {accio}', { d: distVeu(m, t, loc), accio: minuscula(a) });
    if (q && !inf) s += '. ' + fraseCarrils(p.carrils, t);
    if (on === 'ara' && seg && seg.ini - p.ini < 150) s = T(t, '{a}, i després {b}', { a: s, b: minuscula(seg.tipus === 'arrive' ? T(t, seg.parada ? 'arribaràs a la parada' : 'arribaràs a la destinació') : accio(seg, t)) });
    // Hi ha altres sortides abans de la bona: s'avisa (com Apple Maps) perquè no s'agafi la primera
    if (on !== 'ara' && abans === 1) s += '. ' + T(t, 'Atenció: no és la primera sortida, és la segona');
    else if (on !== 'ara' && abans > 1) s += '. ' + T(t, 'Atenció: passa {n} sortides i agafa la següent', { n: abans });
    return s + '.';
  }
  /** Primera frase en sortir, com Apple Maps: «Ves cap al nord per la Plaça Major, i després gira a l'esquerra.» */
  function inici(rt, t) {
    const p0 = rt.passos[0], p1 = rt.passos[1];
    const DIRS = ['cap al nord', 'cap al nord-est', "cap a l'est", 'cap al sud-est', 'cap al sud', 'cap al sud-oest', "cap a l'oest", 'cap al nord-oest'];
    const dir = T(t, DIRS[Math.round(rumb(rt.pts[0], rt.pts[Math.min(1, rt.pts.length - 1)]) / 45) % 8]);
    const via = p0 && (p0.nom || (p0.ref || '').split(';')[0]);
    let s = via ? T(t, 'Ves {dir} per {via}', { dir, via }) : T(t, 'Ves {dir}', { dir });
    if (p1 && p1.ini < 400) s = T(t, '{a}, i després {b}', { a: s, b: minuscula(p1.tipus === 'arrive' ? T(t, p1.parada ? 'arribaràs a la parada' : 'arribaràs a la destinació') : accio(p1, t)) });
    return s + '.';
  }
  /** Distàncies on s'avisa d'un pas segons la velocitat (m/s): una de lluny, una a prop i la del moment. */
  function puntsAvis(v) {
    const ara = Math.max(35, v * 4.5);
    if (v >= 22) return { lluny: 2000, aprop: 600, ara };   // autopista i autovia (> ~80 km/h)
    if (v >= 13) return { lluny: 800, aprop: 300, ara };    // carretera
    return { lluny: 0, aprop: 200, ara };                   // ciutat
  }
  /** Quin avís toca ara per al pas p, a m metres, si encara no s'ha dit. dits: Set amb 'i:lluny'... */
  function avisToca(p, idx, m, v, dits) {
    if (p.mut) return null;
    const pa = puntsAvis(v);   // v: velocitat amb què ens hi acostem (la del cotxe o la prevista del tram on som)
    for (const on of ['ara', 'aprop', 'lluny']) {
      const lim = pa[on];
      if (!lim || dits.has(idx + ':' + on)) continue;
      // Només si encara té sentit: per a 'lluny' i 'aprop', hem de ser a prop de la distància (no a la meitat de camí).
      if (m <= lim && (on === 'ara' || m > pa.ara * 1.5) && (on !== 'lluny' || m > pa.aprop * 1.6)) return on;
    }
    return null;
  }

  /* --------------------------------------- Radars --------------------------------------- */
  /** Radars a menys de 35 m de la ruta, amb on són (m des de l'inici), ordenats. Descarta els de l'altre sentit si en sabem la direcció. */
  function radarsRuta(rt, radars) {
    const out = [];
    let bx0 = 180, bx1 = -180, by0 = 90, by1 = -90;
    for (const p of rt.pts) { bx0 = Math.min(bx0, p[0]); bx1 = Math.max(bx1, p[0]); by0 = Math.min(by0, p[1]); by1 = Math.max(by1, p[1]); }
    const marge = 0.002;
    const cand = radars.filter((r) => r.lon > bx0 - marge && r.lon < bx1 + marge && r.lat > by0 - marge && r.lat < by1 + marge);
    if (!cand.length) return out;
    for (const r of cand) {
      const pr = progres(rt, [r.lon, r.lat]);
      if (pr.d > 35) continue;
      if (r.d != null && difAngle(r.d, pr.rumb) > 60) continue;
      out.push({ ...r, al: pr.al });
    }
    out.sort((a, b) => a.al - b.al);
    // Trams: el primer punt que es troba és l'inici i el segon, el final.
    const vistos = new Map();
    for (const r of out) if (r.t === 'tram' && r.g) { r.fiTram = vistos.has(r.g); vistos.set(r.g, true); }
    return out;
  }

  /** Temps i hora d'arribada. */
  function arribada(rt, al, ara) {
    const fet = rt.m ? al / rt.m : 0;
    const s = Math.max(0, rt.s * (1 - fet)) + retardDes(rt, al);
    return { s, m: Math.max(0, rt.m - al), hora: new Date((ara || Date.now()) + s * 1000) };
  }

  /* ------------------------------- Zones de baixes emissions ------------------------------- */
  /** Punt dins d'un anell [[lon,lat]...] (raig horitzontal). */
  function dinsAnell(pt, r) {
    let dins = false;
    for (let i = 0, j = r.length - 1; i < r.length; j = i++) {
      const [xi, yi] = r[i], [xj, yj] = r[j];
      if ((yi > pt[1]) !== (yj > pt[1]) && pt[0] < ((xj - xi) * (pt[1] - yi)) / (yj - yi) + xi) dins = !dins;
    }
    return dins;
  }
  const dinsZona = (pt, z) => z.p.some((r) => dinsAnell(pt, r));
  /** Zones que travessa la ruta, amb on hi entra (m des de l'inici). Es mira un punt cada ~100 m. */
  function zonesRuta(rt, zones) {
    const out = [];
    for (const z of zones || []) {
      if (!z.bb) { const xs = z.p.flat(); z.bb = [Math.min(...xs.map((q) => q[0])), Math.min(...xs.map((q) => q[1])), Math.max(...xs.map((q) => q[0])), Math.max(...xs.map((q) => q[1]))]; }
      const [w, s, e, n] = z.bb;
      let ultim = -1e9;
      for (let i = 0; i < rt.pts.length; i++) {
        const q = rt.pts[i];
        if (q[0] < w || q[0] > e || q[1] < s || q[1] > n || rt.acum[i] - ultim < 100) continue;
        ultim = rt.acum[i];
        if (dinsZona(q, z)) { out.push({ zona: z, al: rt.acum[i] }); break; }
      }
    }
    return out.sort((a, b) => a.al - b.al);
  }

  /* ------------------------------- Obres, talls i accidents ------------------------------- */
  /** Avisos de trànsit que toquen la ruta: a menys de 40 m d'algun dels seus punts i, si en sabem el sentit, el de la ruta.
   *  Retorna [{ ...avís, al }] ordenat. Un avís amb inici i final a la ruta va d'un a l'altre (al, fi). */
  const RUMB_SENTIT = { northBound: 0, northEastBound: 45, eastBound: 90, southEastBound: 135, southBound: 180, southWestBound: 225, westBound: 270, northWestBound: 315 };
  function avisosRuta(rt, avisos) {
    const out = [];
    let bx0 = 180, bx1 = -180, by0 = 90, by1 = -90;
    for (const p of rt.pts) { bx0 = Math.min(bx0, p[0]); bx1 = Math.max(bx1, p[0]); by0 = Math.min(by0, p[1]); by1 = Math.max(by1, p[1]); }
    const mg = 0.003;
    for (const a of avisos || []) {
      if (!a.pts.some((q) => q[0] > bx0 - mg && q[0] < bx1 + mg && q[1] > by0 - mg && q[1] < by1 + mg)) continue;
      // A menys de 40 m de la ruta; o a menys de 130 m si la carretera de l'avís és la de la ruta en aquell punt (els punts
      // quilomètrics del SCT i la DGT poden quedar al mig de l'autopista o de l'altra calçada)
      const via = (a.via || '').replace(/\s+/g, '').toUpperCase();
      const mateixaVia = (pr) => { const p = rt.passos[pasActual(rt, pr.al)]; return !!via && !!p && (p.ref || '').toUpperCase().replace(/\s+/g, '').split(';').includes(via); };
      const prs = a.pts.map((q) => progres(rt, q)).filter((pr) => pr.d < 40 || (pr.d < 130 && mateixaVia(pr)));
      if (!prs.length) continue;
      if (a.sentit && RUMB_SENTIT[a.sentit] != null && prs.every((pr) => difAngle(pr.rumb, RUMB_SENTIT[a.sentit]) > 80)) continue;
      // Avisos de la gent: el rumb de qui l'ha posat diu el sentit (un control a l'altra calçada no ens toca)
      if (a.rumb != null && prs.every((pr) => difAngle(pr.rumb, a.rumb) > 80)) continue;
      // inici i final en ordre contrari al de la ruta: és l'altre sentit (si l'avís no és dels dos sentits)
      if (prs.length === 2 && a.unSentit && prs[0].al > prs[1].al + 50) continue;
      const als = prs.map((pr) => pr.al);
      out.push({ ...a, al: Math.min(...als), fi: Math.max(...als) });
    }
    return out.sort((x, y) => x.al - y.al);
  }

  /** Punts de la ruta per davant (cada ~pas m, fins a `fins` m) per cercar-hi llocs; i caixa que els conté. */
  function trosDavant(rt, al, fins, pas = 2000) {
    const out = [];
    for (let x = al; x <= Math.min(rt.m, al + fins); x += pas) out.push(puntA(rt, x).pt);
    return out;
  }

  /* ------------------------------- Trànsit (retencions del SCT i la DGT) ------------------------------- */
  /** Trams de la ruta amb retencions: { al, fi, nivell, v (km/h dins la cua), retard (s) }. Una retenció d'un sol punt
   *  ocupa la llargada que diu (km) cap enrere des del punt (la cua és abans), o 1 km si no en diu res. */
  const VEL_NIVELL = { 1: 50, 2: 40, 3: 20, 4: 8 };
  function transitRuta(rt, avisos) {
    const out = [];
    const v0 = rt.s ? rt.m / rt.s : 20;   // velocitat mitjana de la ruta (m/s)
    for (const a of avisos || []) {
      if (a.tipus !== 'retencio' && !(a.tipus === 'accident' && a.nivell >= 3)) continue;
      const llarg = Math.max(400, Math.min(15000, (a.km || 0) * 1000 || 1000));
      let al = a.al, fi = a.fi;
      if (fi - al < 200) { fi = a.al; al = Math.max(0, a.al - llarg); }
      const nivell = a.nivell || 3, v = (VEL_NIVELL[nivell] || 20) / 3.6;
      const m = fi - al, retard = Math.max(0, m / v - m / Math.max(v0, v));
      out.push({ al, fi, nivell, v: Math.round(v * 3.6), retard, via: a.via, id: a.id });
    }
    // Dues retencions que es trepitgen (el SCT en dona una per cada carril o causa): el tros repetit només compta un cop
    out.sort((x, y) => x.al - y.al);
    const net = [];
    for (const t of out) {
      const ant = net[net.length - 1];
      if (ant && t.al < ant.fi) {
        if (t.fi <= ant.fi) { if (t.nivell > ant.nivell) ant.nivell = t.nivell; continue; }
        const part = (t.fi - ant.fi) / (t.fi - t.al);
        t.retard *= part; t.al = ant.fi;
      }
      net.push(t);
    }
    return net;
  }
  /** Segons de retard per les retencions que queden per davant d'al (la part de cua que encara no s'ha passat). */
  function retardDes(rt, al) {
    let s = 0;
    for (const t of rt.transit || []) {
      if (t.fi <= al) continue;
      s += t.retard * (t.al >= al ? 1 : (t.fi - al) / Math.max(1, t.fi - t.al));
    }
    return s;
  }

  /* ------------------------------- Ubicacions que arriben d'altres apps ------------------------------- */
  /** Llegeix una ubicació d'un enllaç o text: geo:, google.navigation:, Google Maps, Apple Maps, Waze, OpenStreetMap o un
   *  text amb coordenades. Torna { lat, lon, nom } o { q } (adreça per cercar) o null. Els enllaços curts (maps.app.goo.gl)
   *  s'han d'obrir abans per saber on porten: torna { curt: url }. */
  function llegeixUbicacio(text) {
    if (!text) return null;
    let t = String(text).trim();
    const enllac = /(geo:[^\n\r]+|google\.navigation:[^\s]+|https?:\/\/[^\s]+)/i.exec(t);
    const nomText = enllac ? t.replace(enllac[0], '').replace(/[\n\r]+/g, ' ').trim() : '';
    const coord = (s) => { const m = /(-?\d{1,2}\.\d+)\s*,\s*(-?\d{1,3}\.\d+)/.exec(s || ''); if (!m) return null; const lat = +m[1], lon = +m[2]; return Math.abs(lat) <= 90 && Math.abs(lon) <= 180 && (lat || lon) ? { lat, lon } : null; };
    const dec = (s) => { try { return decodeURIComponent(String(s).replace(/\+/g, ' ')); } catch { return String(s); } };
    const amb = (c, nom) => c && { ...c, nom: (nom || nomText || '').replace(/^\(|\)$/g, '').trim() };
    if (!enllac) { const c = coord(t); return c ? amb(c, '') : t.length > 2 && t.length < 200 ? { q: t } : null; }
    const u = /^https?:/i.test(enllac[0]) ? enllac[0].replace(/[).,;]+$/, '') : enllac[0].trim();
    if (/^geo:/i.test(u)) {
      const [cap, query] = u.slice(4).split('?');
      const params = new URLSearchParams(query || ''), q = dec(params.get('q') || '');
      const qc = coord(q), nomQ = (/\(([^)]*)\)/.exec(q) || [])[1];
      if (qc) return amb(qc, nomQ);
      const c = coord(dec(cap));
      if (c) return amb(c, nomQ);
      return q ? { q: q.replace(/\([^)]*\)/, '').trim() } : null;
    }
    if (/^google\.navigation:/i.test(u)) {
      const q = dec((/[?:&]q=([^&]+)/.exec(u) || [])[1] || '');
      return coord(q) ? amb(coord(q)) : q ? { q } : null;
    }
    let url; try { url = new URL(u); } catch { return null; }
    const h = url.hostname.replace(/^www\./, ''), P = url.searchParams;
    if (/^(maps\.app\.goo\.gl|goo\.gl)$/.test(h)) return { curt: u };
    if (/(^|\.)waze\.com$/.test(h)) { const c = coord(dec(P.get('ll') || '')); return c ? amb(c) : P.get('q') ? { q: dec(P.get('q')) } : null; }
    if (/openstreetmap\.org$/.test(h)) {
      if (P.get('mlat')) return amb({ lat: +P.get('mlat'), lon: +P.get('mlon') });
      const m = /map=\d+\/(-?[\d.]+)\/(-?[\d.]+)/.exec(url.hash); return m ? amb({ lat: +m[1], lon: +m[2] }) : null;
    }
    if (/maps\.apple\.com$/.test(h)) {
      for (const k of ['daddr', 'll', 'sll', 'q', 'address']) { const v = P.get(k); if (!v) continue; const c = coord(dec(v)); if (c) return amb(c, k === 'q' ? '' : P.get('q') || ''); if (k !== 'll' && k !== 'sll') return { q: dec(v) }; }
      return null;
    }
    if (/google\./.test(h) || /^maps\.google\./.test(url.hostname)) {
      // /maps/dir/?api=1&destination=..., /maps/search/?api=1&query=..., ?q=..., ?daddr=..., /place/Nom/@lat,lon,17z, !3d<lat>!4d<lon>
      for (const k of ['destination', 'daddr', 'query', 'q', 'll']) {
        const v = P.get(k); if (!v) continue;
        const c = coord(dec(v)); if (c) return amb(c);
        if (k !== 'll') return { q: dec(v) };
      }
      const d34 = /!3d(-?[\d.]+)!4d(-?[\d.]+)/.exec(u);
      const nomLloc = dec((/\/place\/([^/@]+)/.exec(url.pathname) || [])[1] || '');
      if (d34) return amb({ lat: +d34[1], lon: +d34[2] }, nomLloc);
      const at = /@(-?[\d.]+),(-?[\d.]+)/.exec(url.pathname);
      if (at) return amb({ lat: +at[1], lon: +at[2] }, nomLloc);
      if (nomLloc) return { q: nomLloc };
      return null;
    }
    const c = coord(dec(u)); return c ? amb(c) : null;
  }

  /** Hora de sortida per arribar a l'hora `arribar` (Date) amb una ruta de `s` segons i un marge (segons). */
  function horaSortida(arribar, s, marge = 300) { return new Date(arribar.getTime() - (s + marge) * 1000); }

  /* ------------------------------ Ordres de veu (català, castellà, francès, anglès, euskera, gallec) ------------------------------
     interpretaOrdre(text, ll) → { accio, ... }:
     acaba · silenci · parla · temps · general · aparcat · missatges · audio · respon {q} · treuParada · parada {cat, barata} · casa · feina · desti {q, verb} · res */
  const netOrdre = (t) => String(t || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '')
    .replace(/['’·\-]/g, ' ').replace(/[.,!?¿¡;:«»"]/g, ' ').replace(/\s+/g, ' ').trim();
  const O = {
    acaba: /^(acaba|acabar|aturar|finalitzar|acabem|atura|finalitza|cancel la|para|deten|detener|termina|finaliza|cancela|stop|end|cancel|arrete|termine|annule|amaitu|bukatu|gelditu|utzi|remata|deter)( la| el| a| the| l| o)? ?(ruta|navegacio|navegacion|route|navigation|nabigazioa|bidaia|itinerari|itineraire|guiado)?( amaitu| bukatu)?$/,
    silenci: /^(silenci|silenciar|callar|calla te|calla|silencia|silencia la veu|silencia t|silencia te|calla|calla t|fes silenci|silencio|callate|silencia la voz|mute|be quiet|quiet|silence|tais toi|coupe la voix|isildu|ixo|isilik|cala|cala te|silenciar|silencia a voz)$/,
    parla: /^(parla|torna a parlar|activa la veu|habla|vuelve a hablar|activa la voz|unmute|speak|talk|speak again|parle|reactive la voix|active la voix|hitz egin|ahotsa aktibatu|aktibatu ahotsa|fala|volve falar|activa a voz)$/,
    temps: /(quant falta|quan falta|quant queda|quan queda|quan arrib|a quina hora|hora d arribada|quants minuts|quants quilometres|cuanto falta|cuando llego|cuando llegamos|a que hora|cuantos minutos|cuantos kilometros|how long|how far|when (do|will) (i|we)|what time|arrival time|eta\b|combien de temps|combien de kilometres|quand (est ce que )?(j|on) arrive|a quelle heure|zenbat falta|noiz iritsi|zer ordutan|zenbat kilometro|canto falta|cando cheg|a que hora cheg|cantos minutos|cantos quilometros)/,
    general: /(vista general|tota la ruta|veure la ruta|vision general|ver la ruta|toda la ruta|overview|show (the )?(whole )?route|vue d ensemble|voir l itineraire|ikuspegi orokorra|ibilbide osoa|vista xeral|ver a ruta|toda a ruta)/,
    treuParada: /(treu la parada|elimina la parada|quita la parada|borra la parada|remove (the )?stop|cancel (the )?stop|supprime l arret|enleve l arret|annule l arret|kendu geldialdia|ezabatu geldialdia|quita a parada|elimina a parada)/,
    gas: /(gasolinera|benzinera|gasolina|gasoil|diesel|carburant|gas station|petrol|fuel|station service|station essence|essence|gasolindegi|erregai|gasolineira)/,
    carrega: /(carregador|cargador|punt de recarrega|punto de recarga|charger|charging|borne|recharge|kargagailu|kargatze|punto de carga)/,
    descans: /(area de descans|descansar|descans|area de descanso|descanso|rest area|rest stop|aire de repos|repos|atseden)/,
    menjar: /(cafe|cafeteria|menjar|restaurant|esmorzar|dinar|comer|desayun|food|coffee|eat|manger|jan|kafe|kafetegi|jatetxe|cafetaria|xantar|almorzo)/,
    barata: /(barat|economic|bona de preu|cheap|moins ch|pas cher|merke|mais barata)/,
    casa: /^(a |la |el |mi |my |ma |la mia |a mina |mina |nire )?(casa|home|maison|etxe|etxea|etxera|domicili|domicilio)$/,
    feina: /^(a |la |el |mi |my |au |o |nire )?(feina|treball|trabajo|work|travail|boulot|oficina|office|bureau|lan|lana|lanera|lantokia|traballo|oficina)$/,
    verb: /^(portar me|porta me|porta m|portam|portem|porteu me|vull anar|anem|ves|ves hi|navega|canvia la destinacio|canvia de destinacio|nova destinacio|llevame|lleva me|quiero ir|vamos|ve|navegar|cambia el destino|cambia de destino|nuevo destino|emmene moi|amene moi|je veux aller|allons|va|aller|navigue|change la destination|change de destination|nouvelle destination|take me|i want to go|lets go|let s go|go|navigate|drive|change (the )?destination|new destination|eraman nazazu|eraman|joan nahi dut|goazen|joan|nabigatu|aldatu helmuga|helmuga berria|levame|leva me|quero ir|imos|vai|cambia o destino|cambia de destino|novo destino)( a la| a l| al| a| fins a| fins| cap a| hasta| hacia| para| to| vers| jusqu a| au| aux| a| ata| ate| cara a)?( la| el| les| los| las| l| le| the| o| os| as)?\s+/,
    aparcat: /(on he aparcat|on he deixat el cotxe|on es el cotxe|on tinc el cotxe|donde he aparcado|donde aparque|donde esta (el|mi) coche|donde deje el coche|where did i park|where is my car|where s my car|ou (est ce que )?j ai gare|ou est (ma|la) voiture|non he aparcat|non aparcat|non est el cotxe|non tinc el cotxe|non he deixat el cotxe|non es el cotxe|non esta el cotxe|non esta (el|mi) coche|non est la voiture|non est ma voiture|non esta o coche|onde aparquei|onde deixei o coche|onde esta o coche|non he aparcat|non aparcat|non esta el coche|non esta mi coche|non deje el coche|non aparque|non he aparcado|non est le|aparkatu dut|non aparkatu|non dago (nire )?autoa|non dago kotxea|non utzi dut (autoa|kotxea))/,
    verbFi: /\s+(eraman nazazu|eraman|joan nahi dut|joan|goazen|nabigatu)$/,
    respon: /^(respon|respondre|contesta|contestar|responde|responder|reply|answer|reply to|repond|reponds|repondre|erantzun|erantzun iezaiozu|responde lle|contestalle)(\s+(.*))?$/,
    missatges: /(llegeix|llegir|torna a llegir|repeteix|lee|leer|vuelve a leer|repite|read|repeat|lis|lire|relis|irakurri|errepikatu|le|ler|volve ler)( me)?( els| el| los| las| the| my| mes| mis| meus| les| le| os| o| a)?( darrers?| ultims?| ultimos?| last| derniers?| azken)? ?(missatges?|mensajes?|messages?|mezuak?|mezua|mensaxes?|whatsapp|whatsapps)/,
    audio: /(escolta|escoltar|posa|posa m|reprodueix|pon|pon me|escucha|escuchar|reproduce|play|listen to|ecoute|joue|mets|entzun|jarri|erreproduzitu|escoita|reproduce)( l| el| la| the| le| o| a)?\s*(audio|nota de veu|missatge de veu|mensaje de voz|nota de voz|voice note|voice message|message vocal|vocal|audioa|ahots mezua|mensaxe de voz)\b/,
  };
  function interpretaOrdre(text, ll) {
    let n = netOrdre(text).replace(/^(ei|hey|oye|hola|ep|ok|okay)?\s*(xoriguer|xavi)\s*/, '').trim();
    if (!n) return { accio: 'res' };
    if (O.treuParada.test(n)) return { accio: 'treuParada' };
    if (O.silenci.test(n)) return { accio: 'silenci' };
    if (O.parla.test(n)) return { accio: 'parla' };
    if (O.acaba.test(n)) return { accio: 'acaba' };
    if (O.temps.test(n)) return { accio: 'temps' };
    if (O.general.test(n)) return { accio: 'general' };
    if (O.aparcat.test(n)) return { accio: 'aparcat' };
    if (O.audio.test(n)) return { accio: 'audio' };
    if (O.missatges.test(n)) return { accio: 'missatges' };
    const rp = n.match(O.respon);
    if (rp) {
      let q = (rp[3] || '').trim();
      for (let i = 0; i < 3; i++) q = q.replace(/^(a la|a l|al|als|a|la|el|en|na|les|los|las|to|au|aux|ao|a o|o|da|de)\s+/, '');
      return { accio: 'respon', q };
    }
    for (const cat of ['gas', 'carrega', 'descans', 'menjar']) if (O[cat].test(n)) return { accio: 'parada', cat, barata: O.barata.test(n) };
    let verb = false;
    const m = n.match(O.verb);
    if (m) { n = n.slice(m[0].length).trim(); verb = true; }
    const m2 = n.match(O.verbFi);
    if (m2) { n = n.slice(0, -m2[0].length).trim(); verb = true; }
    if (O.casa.test(n)) return { accio: 'casa' };
    if (O.feina.test(n)) return { accio: 'feina' };
    // Euskera: «Bilbora», «Gasteizera» → Bilbo, Gasteiz (cas adlatiu de l'últim mot)
    if (ll === 'eu') n = /[^aeiou ]era( arte)?$/.test(n) ? n.replace(/era( arte)?$/, '') : n.replace(/([aeiou])ra( arte)?$/, '$1');
    return n ? { accio: 'desti', q: n, verb } : { accio: 'res' };
  }

  g.NAV = { interpretaOrdre, transitRuta, retardDes, llegeixUbicacio, horaSortida, dinsZona, zonesRuta, avisosRuta, trosDavant, sortides, marcaSortides, sortidesPerPassar, sortidaFalsa, esSortida, descodifica, dist, rumb, difAngle, projecta, destins, model, semafors, marcaSemafors, ordreSemafor, progres, puntA, pasActual, limitA, velPas,
    accio, accioInf, carrilsPer, capA, quinsCarrils, fraseCarrils, distVeu, distText, frase, inici, puntsAvis, avisToca, radarsRuta, arribada };
})(typeof window !== 'undefined' ? window : globalThis);
