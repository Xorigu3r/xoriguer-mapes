// Xoriguer Mapes — lectura de dades obertes, sense pantalla (es prova amb node test.mjs):
//  - obres, talls i accidents: Servei Català de Trànsit (GML) i DGT (DATEX II v3)
//  - preus de les gasolineres (Ministeri, JSON)
(function (g) {
  'use strict';
  const num = (s) => parseFloat(String(s).replace(',', '.'));
  const tag = (bloc, nom) => { const m = new RegExp('<' + nom + '>([^<]*)</' + nom + '>').exec(bloc); return m ? m[1].trim() : ''; };
  const desescapa = (s) => s.replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&amp;/g, '&');

  /** Tipus d'avís propi: 'tall' (carretera o calçada tallada), 'carril' (carrils tallats), 'obres', 'accident', 'retencio',
   *  'obstacle', 'meteo', 'altre'. tall=true vol dir que no s'hi pot passar (es busca un altre camí). */

  /* Servei Català de Trànsit: https://www.gencat.cat/transit/opendata/incidenciesGML.xml */
  function sct(xml) {
    const out = [];
    for (const b of xml.split('<gml:featureMember>').slice(1)) {
      const c = /<gml:coordinates[^>]*>([^<]+)<\/gml:coordinates>/.exec(b);
      if (!c) continue;
      const pts = c[1].trim().split(/\s+/).map((x) => x.split(',').map(Number)).filter((q) => isFinite(q[0]) && isFinite(q[1]));
      if (!pts.length) continue;
      const desc = desescapa(tag(b, 'cite:descripcio')), tipusD = tag(b, 'cite:descripcio_tipus'), causa = desescapa(tag(b, 'cite:causa'));
      const tallada = /tallada/i.test(desc);
      let tipus = 'altre';
      if (tallada) tipus = 'tall';
      else if (/^Obres/i.test(tipusD)) tipus = 'obres';
      else if (/Accident/i.test(tipusD + causa)) tipus = 'accident';
      else if (/Retenci/i.test(tipusD) || /retencions|congesti/i.test(desc)) tipus = 'retencio';
      else if (/Meteo|Boira|Neu|Gel/i.test(tipusD + desc)) tipus = 'meteo';
      const sentit = tag(b, 'cite:sentit');
      // Llargada (km) entre els punts quilomètrics i nivell del SCT (2 lent, 3 retencions, 4 aturat)
      const pk0 = num(tag(b, 'cite:pk_inici')), pk1 = num(tag(b, 'cite:pk_fi'));
      const km = isFinite(pk0) && isFinite(pk1) ? Math.min(30, Math.abs(pk1 - pk0)) : 0;
      const nivell = parseInt(tag(b, 'cite:nivell'), 10) || 0;
      out.push({ id: 'sct' + (tag(b, 'cite:identificador') || out.length), font: 'SCT', tipus, tall: tallada,
        via: tag(b, 'cite:carretera'), desc, causa, pts, sentit: '', unSentit: !/Ambdos|Ambdós/i.test(sentit), km, nivell });
    }
    return out;
  }

  /* DGT (tota Espanya menys Catalunya i el País Basc): https://nap.dgt.es/datex2/v3/dgt/SituationPublication/datex2_v37.xml */
  const DGT_TIPUS = {
    roadClosed: 'tall', carriagewayClosures: 'tall', laneClosures: 'carril', singleAlternateLineTraffic: 'carril', narrowLanes: 'carril',
    contraflow: 'carril', newRoadworksLayout: 'obres', roadworks: 'obres', maintenanceWork: 'obres', resurfacingWork: 'obres',
    accident: 'accident', vehicleObstruction: 'obstacle', obstruction: 'obstacle', abnormalTraffic: 'retencio', stationaryTraffic: 'retencio',
    queuingTraffic: 'retencio', slowTraffic: 'retencio', heavyTraffic: 'retencio', poorEnvironment: 'meteo', snowfall: 'meteo', fog: 'meteo', flooding: 'meteo',
  };
  function dgt(xml) {
    const out = [];
    for (const b of xml.split('<sit:situationRecord ').slice(1)) {
      if (/<com:validityStatus>(suspended|definedByValidityTimeSpec)<\/com:validityStatus>/.test(b) && /suspended/.test(b)) continue;
      const lat = [...b.matchAll(/<loc:latitude>([-\d.]+)<\/loc:latitude>\s*<loc:longitude>([-\d.]+)<\/loc:longitude>/g)].map((m) => [num(m[2]), num(m[1])]);
      if (!lat.length) continue;
      const tipusX = (/xsi:type="sit:(\w+)"/.exec(b) || [])[1] || '';
      const gestio = tag(b, 'sit:roadOrCarriagewayOrLaneManagementType');
      const causa = tag(b, 'sit:causeType'), detall = (/<sit:(\w+Type)>(\w+)<\/sit:\1>/.exec(b.slice(b.indexOf('<sit:detailedCauseType>'))) || [])[2] || '';
      const obst = tag(b, 'sit:vehicleObstructionType') || tag(b, 'sit:obstructionType');
      const transit = tag(b, 'sit:abnormalTrafficType');
      let tipus = DGT_TIPUS[gestio] || DGT_TIPUS[transit] || DGT_TIPUS[obst && 'vehicleObstruction'] || DGT_TIPUS[detall] || DGT_TIPUS[causa] || '';
      if (!tipus && /Roadworks|MaintenanceWorks/.test(tipusX)) tipus = 'obres';
      if (!tipus && tipusX === 'Accident') tipus = 'accident';
      if (!tipus && tipusX === 'AbnormalTraffic') tipus = 'retencio';
      if (!tipus && /WeatherRelated|PoorEnvironment/.test(tipusX)) tipus = 'meteo';
      if (!tipus) tipus = 'altre';
      // Tota la calçada tallada només si ho diu (roadClosed, o carriagewayClosures amb tots els carrils)
      const tall = gestio === 'roadClosed' || (gestio === 'carriagewayClosures' && /allLanesCompleteCarriageway/.test(b));
      // Dues coordenades (de/a) = un tram; el sentit de la DGT és una direcció de la brúixola
      const kps = [...b.matchAll(/<lse:kilometerPoint>([\d.]+)<\/lse:kilometerPoint>/g)].map((m) => num(m[1]));
      const km = kps.length >= 2 ? Math.min(30, Math.abs(kps[1] - kps[0])) : 0;
      const nivell = { stationaryTraffic: 4, queuingTraffic: 3, slowTraffic: 2, heavyTraffic: 2 }[transit] || 0;
      out.push({ id: 'dgt' + ((/ id="([^"]+)"/.exec(b) || [])[1] || out.length), font: 'DGT', tipus: tall ? 'tall' : tipus === 'tall' ? 'carril' : tipus, tall,
        via: tag(b, 'loc:roadName'), desc: '', causa: '', pts: lat.slice(0, 2), sentit: tag(b, 'loc:tpegDirection'), unSentit: false, km, nivell });
    }
    return out;
  }

  /* Gasolineres: https://energia.serviciosmin.gob.es/ServiciosRESTCarburantes/PreciosCarburantes/EstacionesTerrestres/FiltroProvincia/<id> */
  const COMBUSTIBLES = {
    g95: 'Precio Gasolina 95 E5', g98: 'Precio Gasolina 98 E5', diesel: 'Precio Gasoleo A', dieselPlus: 'Precio Gasoleo Premium', glp: 'Precio Gases licuados del petróleo',
  };
  /** Totes les gasolineres de la resposta, amb els preus de cada combustible (els que no en ven, no hi són). */
  function gasolineres(j) {
    return (j.ListaEESSPrecio || []).map((e) => {
      const preus = {};
      for (const [k, camp] of Object.entries(COMBUSTIBLES)) { const v = num(e[camp] || ''); if (v > 0) preus[k] = v; }
      return { id: e.IDEESS, nom: (e['Rótulo'] || '').trim(), poble: (e.Localidad || '').trim(), horari: e.Horario || '',
        lon: num(e['Longitud (WGS84)']), lat: num(e.Latitud), preus };
    }).filter((e) => isFinite(e.lon) && isFinite(e.lat) && Object.keys(e.preus).length);
  }

  g.DADES = { sct, dgt, gasolineres, COMBUSTIBLES };
})(typeof window !== 'undefined' ? window : globalThis);
