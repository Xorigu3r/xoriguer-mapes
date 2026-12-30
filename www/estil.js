// Xoriguer Mapes — estil del mapa (MapLibre) sobre les tessel·les d'OpenFreeMap (esquema OpenMapTiles).
// Colors de dia presos de CarPlay (camp #D5EAA8, ruta #1694F7). De nit, blau pissarra: mai negre.
// Tots els colors són a COLORS: per retocar-los només cal tocar aquí.

export const COLORS = {
  // Dia: paleta d'Apple Maps (captures de CarPlay del 14/12/2026): terra gris clar càlid, verds pastel, aigua blau cel,
  // carrers blancs amb vora gris, autopistes grogues, text gris fosc i noms d'aigua blau marí.
  dia: {
    terra: '#F3F4EE', camp: '#E4EFD3', bosc: '#B5D8A2', parc: '#C5EDA6', ciutat: '#EDEDE8', industria: '#E7E6EC',
    aigua: '#94D8FB', aiguaText: '#2B5F91', edifici: '#E1DFD6', edificiVora: '#D2D0C6',
    via: '#FFFFFF', viaVora: '#D5DADB', principal: '#FFFFFF', principalVora: '#C5CDCF',
    autopista: '#ECCE83', autopistaVora: '#D2AE5C', ferrocarril: '#C5C8C6', limit: '#B3A8C8',
    text: '#5E6360', textHalo: '#FFFFFF', poble: '#3A3D3B',
  },
  nit: {
    terra: '#1E2A3B', camp: '#22314A', bosc: '#213A3E', parc: '#23403F', ciutat: '#263449', industria: '#2A3549',
    aigua: '#17385A', aiguaText: '#7FB0DD', edifici: '#2E3D55', edificiVora: '#384963',
    via: '#41506A', viaVora: '#2A3850', principal: '#56688A', principalVora: '#33425C',
    autopista: '#8C7444', autopistaVora: '#5E4E33', ferrocarril: '#4A5872', limit: '#6A6290',
    text: '#DDE3EC', textHalo: '#1E2A3B', poble: '#F6EFE2',
  },
};
// Ruta com CarPlay: blau #1396F4 amb vora #1D65DC; les alternatives, blau clar.
export const RUTA = { color: '#1396F4', vora: '#1D65DC', alternativa: '#A9CFF7', altVora: '#7EACE3', feta: '#8FB3D6' };

const FONT = ['Noto Sans Regular'], FONT_B = ['Noto Sans Bold'];
/** Color del cartell segons el codi (com app.js colorRef): A/AP/E blau, N vermell, C taronja, T/B/L/GI verd, Diputació groc. */
const PRE_REF = ['slice', ['upcase', ['get', 'ref']], 0, ['max', 0, ['index-of', '-', ['get', 'ref']]]];
const COLOR_REF = ['match', PRE_REF, ['A', 'AP', 'E'], 'blau', 'N', 'vermell',
  'C', ['match', ['get', 'ref'], ['C-16', 'C-17', 'C-25', 'C-32', 'C-33', 'C-58', 'C-60'], 'blau', 'taronja'],
  ['T', 'B', 'L', 'GI'], ['match', ['get', 'ref'], ['B-10', 'B-20', 'B-21', 'B-22', 'B-23', 'B-24', 'B-25', 'B-30', 'B-40'], 'blau', 'verd'],
  ['TV', 'TP', 'BV', 'BP', 'LV', 'LP', 'GIV', 'GIP'], 'groc', 'blanc'];
const COLOR_POI = ['match', ['get', 'class'],
  ['restaurant', 'fast_food', 'cafe', 'bar', 'beer', 'ice_cream', 'bakery'], '#F28B00',
  ['lodging'], '#A05CE6',
  ['shop', 'grocery', 'clothing_store', 'shoes', 'furniture', 'jewelry', 'hairdresser', 'alcohol_shop', 'mobile_phone', 'books', 'gift', 'convenience'], '#D99A00',
  ['hospital', 'doctors', 'dentist', 'pharmacy', 'veterinary'], '#F2463B',
  ['parking', 'fuel', 'car', 'bus', 'railway', 'airport', 'ferry_terminal', 'bicycle_rental', 'charging_station'], '#2F7FE8',
  ['attraction', 'museum', 'monument', 'castle', 'art_gallery', 'theatre', 'cinema', 'zoo', 'place_of_worship', 'town_hall'], '#E84C88',
  ['park', 'garden', 'campsite', 'playground', 'golf', 'stadium', 'swimming'], '#2FA84F',
  '#7B8388'];
const interp = (...zv) => ['interpolate', ['exponential', 1.5], ['zoom'], ...zv];

export function estil(mode, llengua) {
  const c = COLORS[mode] || COLORS.dia;
  const nom = ['coalesce', ['get', 'name:' + (llengua || 'ca')], ['get', 'name:latin'], ['get', 'name']];
  const cls = (...v) => ['match', ['get', 'class'], v, true, false];
  const vies = (id, filt, ample, color, vora, z0 = 5) => [
    { id: id + '-vora', type: 'line', source: 'omt', 'source-layer': 'transportation', minzoom: z0, filter: filt,
      layout: { 'line-cap': 'round', 'line-join': 'round' }, paint: { 'line-color': vora, 'line-width': ample.map((x, i) => (i > 2 && i % 2 === 0 ? x * 1.35 + 1 : x)) } },
    { id, type: 'line', source: 'omt', 'source-layer': 'transportation', minzoom: z0, filter: filt,
      layout: { 'line-cap': 'round', 'line-join': 'round' }, paint: { 'line-color': color, 'line-width': ample } },
  ];
  const noTunel = ['!=', ['get', 'brunnel'], 'tunnel'];
  return {
    version: 8,
    glyphs: 'https://tiles.openfreemap.org/fonts/{fontstack}/{range}.pbf',
    sources: { omt: { type: 'vector', url: 'https://tiles.openfreemap.org/planet', attribution: '© OpenStreetMap · OpenFreeMap' } },
    layers: [
      { id: 'fons', type: 'background', paint: { 'background-color': c.terra } },
      { id: 'camp', type: 'fill', source: 'omt', 'source-layer': 'landcover', filter: cls('farmland', 'grass'), paint: { 'fill-color': c.camp } },
      { id: 'bosc', type: 'fill', source: 'omt', 'source-layer': 'landcover', filter: cls('wood', 'forest'), paint: { 'fill-color': c.bosc } },
      { id: 'ciutat', type: 'fill', source: 'omt', 'source-layer': 'landuse', filter: cls('residential', 'suburb', 'neighbourhood', 'commercial', 'retail'), paint: { 'fill-color': c.ciutat } },
      { id: 'industria', type: 'fill', source: 'omt', 'source-layer': 'landuse', filter: cls('industrial', 'garages', 'railway'), paint: { 'fill-color': c.industria } },
      { id: 'parc', type: 'fill', source: 'omt', 'source-layer': 'park', paint: { 'fill-color': c.parc } },
      { id: 'aigua', type: 'fill', source: 'omt', 'source-layer': 'water', paint: { 'fill-color': c.aigua } },
      { id: 'riu', type: 'line', source: 'omt', 'source-layer': 'waterway', minzoom: 8, paint: { 'line-color': c.aigua, 'line-width': interp(8, 0.5, 16, 4) } },
      { id: 'edifici', type: 'fill', source: 'omt', 'source-layer': 'building', minzoom: 14, paint: { 'fill-color': c.edifici, 'fill-outline-color': c.edificiVora } },
      { id: 'limit', type: 'line', source: 'omt', 'source-layer': 'boundary', filter: ['<=', ['get', 'admin_level'], 4],
        paint: { 'line-color': c.limit, 'line-dasharray': [3, 2], 'line-width': interp(3, 0.6, 10, 1.5) } },
      { id: 'tren', type: 'line', source: 'omt', 'source-layer': 'transportation', minzoom: 10, filter: ['all', cls('rail'), noTunel],
        paint: { 'line-color': c.ferrocarril, 'line-width': interp(10, 1, 16, 2.5) } },
      ...vies('carrer', ['all', cls('minor', 'service'), noTunel], interp(12, 0.5, 14, 2, 18, 18, 20, 38, 22, 60), c.via, c.viaVora, 12),
      ...vies('secundaria', ['all', cls('secondary', 'tertiary'), noTunel], interp(8, 0.6, 12, 2, 18, 22, 20, 44, 22, 68), c.principal, c.principalVora, 8),
      ...vies('principal', ['all', cls('primary', 'trunk'), noTunel], interp(6, 0.8, 12, 3, 18, 26, 20, 50, 22, 76), c.principal, c.principalVora, 6),
      ...vies('autopista', ['all', cls('motorway'), noTunel], interp(5, 1, 12, 3.5, 18, 28), c.autopista, c.autopistaVora, 5),
      { id: 'tunel', type: 'line', source: 'omt', 'source-layer': 'transportation', minzoom: 12, filter: ['all', cls('motorway', 'trunk', 'primary', 'secondary', 'tertiary', 'minor'), ['==', ['get', 'brunnel'], 'tunnel']],
        paint: { 'line-color': c.viaVora, 'line-opacity': 0.6, 'line-dasharray': [2, 1.5], 'line-width': interp(12, 2, 18, 14) } },
      { id: 'nom-aigua', type: 'symbol', source: 'omt', 'source-layer': 'water_name',
        layout: { 'text-field': nom, 'text-font': ['Noto Sans Italic'], 'text-size': 12 }, paint: { 'text-color': c.aiguaText, 'text-halo-color': c.textHalo, 'text-halo-width': 1 } },
      { id: 'nom-carrer', type: 'symbol', source: 'omt', 'source-layer': 'transportation_name', minzoom: 14, filter: cls('minor', 'secondary', 'tertiary', 'primary', 'trunk'),
        layout: { 'symbol-placement': 'line', 'text-field': nom, 'text-font': FONT, 'text-size': ['interpolate', ['linear'], ['zoom'], 14, 11, 16, 14, 18, 19, 20, 25, 22, 30] },   // de prop, grans: es llegeixen des del seient
        paint: { 'text-color': c.text, 'text-halo-color': c.textHalo, 'text-halo-width': 2 } },
      // Codis de carretera amb el color dels cartells de veritat (COLOR_REF).
      { id: 'codi-carretera', type: 'symbol', source: 'omt', 'source-layer': 'transportation_name', minzoom: 7,
        filter: ['all', ['has', 'ref'], ['<=', ['get', 'ref_length'], 8], cls('motorway', 'trunk', 'primary', 'secondary', 'tertiary')],
        layout: {
          'symbol-placement': 'line', 'symbol-spacing': 400, 'text-rotation-alignment': 'viewport', 'icon-rotation-alignment': 'viewport',
          'text-field': ['get', 'ref'], 'text-font': FONT_B, 'text-size': ['interpolate', ['linear'], ['zoom'], 16, 11, 18, 14, 21, 18],
          'icon-image': ['case', ['==', ['get', 'class'], 'motorway'], 'escut-blau', ['concat', 'escut-', COLOR_REF]],
          'icon-text-fit': 'both', 'icon-text-fit-padding': [2, 5, 2, 5],
        },
        paint: { 'text-color': ['case', ['==', ['get', 'class'], 'motorway'], '#FFFFFF', ['match', COLOR_REF, ['blau', 'vermell', 'verd'], '#FFFFFF', '#1F2328']] } },
      // Llocs (com Apple Maps): punt de color segons el tipus i el nom del mateix color. Menjar taronja, hotels lila,
      // botigues groc, salut vermell, transport i aparcament blau, cultura i turisme rosa, parcs verd.
      { id: 'lloc-punt', type: 'circle', source: 'omt', 'source-layer': 'poi', minzoom: 15, filter: ['<=', ['get', 'rank'], 25],
        paint: { 'circle-radius': 6.5, 'circle-color': COLOR_POI, 'circle-stroke-color': '#FFFFFF', 'circle-stroke-width': 1.5 } },
      { id: 'lloc-nom', type: 'symbol', source: 'omt', 'source-layer': 'poi', minzoom: 15, filter: ['<=', ['get', 'rank'], 25],
        layout: { 'text-field': nom, 'text-font': FONT_B, 'text-size': ['interpolate', ['linear'], ['zoom'], 16, 12, 18, 15, 21, 20], 'text-anchor': 'left', 'text-offset': [0.9, 0], 'text-optional': true, 'text-max-width': 9 },
        paint: { 'text-color': COLOR_POI, 'text-halo-color': c.textHalo, 'text-halo-width': 1.5 } },
      { id: 'poble', type: 'symbol', source: 'omt', 'source-layer': 'place', filter: cls('village', 'hamlet', 'suburb', 'neighbourhood'), minzoom: 10,
        layout: { 'text-field': nom, 'text-font': FONT, 'text-size': interp(10, 11, 16, 15) },
        paint: { 'text-color': c.poble, 'text-halo-color': c.textHalo, 'text-halo-width': 1.5 } },
      { id: 'ciutat-nom', type: 'symbol', source: 'omt', 'source-layer': 'place', filter: cls('city', 'town'),
        layout: { 'text-field': nom, 'text-font': FONT_B, 'text-size': interp(5, 11, 12, 18) },
        paint: { 'text-color': c.poble, 'text-halo-color': c.textHalo, 'text-halo-width': 1.8 } },
    ],
  };
}

/** Rètols de carretera (rectangles arrodonits que s'estiren amb el text). */
export function posaEscuts(map) {
  const fes = (nom, fons, vora) => {
    if (map.hasImage(nom)) return;
    const s = 2, w = 24 * s, h = 18 * s, cv = document.createElement('canvas');
    cv.width = w; cv.height = h;
    const x = cv.getContext('2d');
    x.fillStyle = vora; x.beginPath(); x.roundRect(0, 0, w, h, 4 * s); x.fill();
    x.fillStyle = fons; x.beginPath(); x.roundRect(1.5 * s, 1.5 * s, w - 3 * s, h - 3 * s, 3 * s); x.fill();
    map.addImage(nom, x.getImageData(0, 0, w, h), { pixelRatio: s, stretchX: [[6 * s, 18 * s]], stretchY: [[6 * s, 12 * s]], content: [3 * s, 2 * s, 21 * s, 16 * s] });
  };
  fes('escut-blau', '#1E5BC6', '#FFFFFF');
  fes('escut-vermell', '#D3352B', '#FFFFFF');
  fes('escut-blanc', '#FFFFFF', '#5A5F66');
  fes('escut-taronja', '#F39200', '#FFFFFF');
  fes('escut-verd', '#00873E', '#FFFFFF');
  fes('escut-groc', '#FFD200', '#FFFFFF');
}
