// Copia el pont de Capacitor a www/ (la web no fa servir empaquetador). MapLibre ja és a www/vendor/ (copiat de Radars).
import { copyFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const at = (p) => fileURLToPath(new URL(`../${p}`, import.meta.url));
copyFileSync(at('node_modules/@capacitor/core/dist/capacitor.js'), at('www/capacitor.js'));
console.log('capacitor.js copiat a www/');
