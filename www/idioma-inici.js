// Posa l'idioma triat a <html lang> abans de pintar (era un script en línia: la CSP no en deixa).
try { document.documentElement.lang = localStorage.getItem('idioma') || 'ca'; } catch (e) {}
