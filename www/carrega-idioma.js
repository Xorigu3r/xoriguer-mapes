// Carrega només les traduccions de l'idioma que es farà servir (abans es llegien les de les sis llengües, uns 170 KB, en
// obrir l'app). El català no en necessita: les claus ja són el text en català. En canviar l'idioma als Ajustos, l'app es
// torna a obrir i es carrega el fitxer del nou idioma. Ha de decidir l'idioma igual que app.js: ajust, idioma desat o sistema.
(function () {
  var pref = '';
  try { pref = (JSON.parse(localStorage.getItem('xm.ajustos') || '{}').idioma) || localStorage.getItem('idioma') || ''; } catch (e) {}
  var L = window.I18N ? window.I18N.posa(pref) : 'ca';
  var f = L === 'eu' || L === 'gl' ? 'traduccions-eu-gl.js' : L === 'ca' ? '' : 'traduccions.js';
  // document.write durant la lectura de la pàgina: el fitxer s'executa abans d'app.js, com abans
  if (f) document.write('<script src="' + f + '"><\/script>');
})();
