// Servidor estàtic mínim per provar la PWA: node scripts/serve.mjs [port]
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { extname, join, normalize } from 'node:path';
import { fileURLToPath } from 'node:url';

// Arrel: www/ per defecte, o la carpeta que es passi com a 2n argument (p. ex. per provar la web de descàrregues).
const root = process.argv[3] ? normalize(process.argv[3] + '/') : fileURLToPath(new URL('../www/', import.meta.url));
const port = +process.env.PORT || +process.argv[2] || 8080;
const types = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.mjs': 'text/javascript; charset=utf-8', '.txt': 'text/plain; charset=utf-8','.css': 'text/css', '.json': 'application/json', '.webmanifest': 'application/manifest+json', '.svg': 'image/svg+xml', '.png': 'image/png', '.ttf': 'font/ttf', '.woff2': 'font/woff2', '.jpg': 'image/jpeg', '.mp3': 'audio/mpeg', '.webp': 'image/webp' };

// Pont per provar al navegador les dades que no envien CORS (a l'APK les baixa el client HTTP natiu). Només aquests llocs.
const PONT = /^https:\/\/(www\.gencat\.cat\/transit\/|nap\.dgt\.es\/datex2\/)/;
createServer(async (req, res) => {
  const u = new URL(req.url, 'http://x');
  // Avisos de la gent contra el Worker local (npx wrangler@4 dev al port 8792): localStorage['xm.apiProves'] = '/__api/mapes'
  if (u.pathname.startsWith('/__api/mapes/')) {
    try {
      const cos = req.method === 'POST' ? Buffer.concat(await Array.fromAsync(req)) : undefined;
      const r = await fetch('http://localhost:8792/' + u.pathname.slice(3) + u.search, { method: req.method, body: cos,
        headers: { 'Content-Type': 'application/json', 'User-Agent': 'Mozilla/5.0 (Linux; Android 12) Mobile', Origin: 'http://localhost:8820' } });
      res.writeHead(r.status, { 'Content-Type': 'application/json' }).end(Buffer.from(await r.arrayBuffer()));
    } catch (e) { res.writeHead(502).end(String(e)); }
    return;
  }
  if (u.pathname === '/__pont') {
    const dest = u.searchParams.get('u') || '';
    if (!PONT.test(dest)) { res.writeHead(403).end(); return; }
    try {
      const r = await fetch(dest, { signal: AbortSignal.timeout(60000) });
      res.writeHead(r.status, { 'Content-Type': r.headers.get('content-type') || 'text/plain', 'Cache-Control': 'no-store' }).end(Buffer.from(await r.arrayBuffer()));
    } catch (e) { res.writeHead(502).end(String(e)); }
    return;
  }
  // Prova del mode Android Auto al navegador: index.html amb un XMCotxe fals (el registre és a window.cotxeLog)
  if (u.pathname === '/prova-cotxe.html') {
    const html = (await readFile(join(root, 'index.html'), 'utf8')).replace(/<meta http-equiv="Content-Security-Policy"[^>]*>/, '').replace('<head>', `<head><script>
window.cotxeLog = [];
window.XMCotxe = { parla: (t) => cotxeLog.push(['parla', t]), xiulet: () => cotxeLog.push(['xiulet']), estat: (j) => cotxeLog.push(['estat', JSON.parse(j)]),
  resultats: (id, j) => cotxeLog.push(['res', id, JSON.parse(j)]), error: (t) => cotxeLog.push(['error', t]), llest: (t) => cotxeLog.push(['llest', JSON.parse(t)]),
  baixa: (url, id) => fetch('/__pont?u=' + encodeURIComponent(url)).then(async (r) => window.__xmResp(id, r.ok, await r.text())).catch((e) => window.__xmResp(id, false, String(e))) };
</script>`);
    res.writeHead(200, { 'Content-Type': types['.html'], 'Cache-Control': 'no-store' }).end(html);
    return;
  }
  let p = decodeURIComponent(u.pathname);
  if (p.endsWith('/')) p += 'index.html';
  const file = normalize(join(root, p));
  if (!file.startsWith(root) || /[\\/](scripts|node_modules|\.git)[\\/]/.test(file)) { res.writeHead(403).end(); return; }
  try {
    const body = await readFile(file);
    const type = types[extname(file)] || 'application/octet-stream';
    // Peticions per trossos (Range): les fa el lector de PMTiles.
    const m = /^bytes=(\d+)-(\d*)$/.exec(req.headers.range || '');
    if (m) {
      const start = +m[1], end = m[2] ? Math.min(+m[2], body.length - 1) : body.length - 1;
      res.writeHead(206, { 'Content-Type': type, 'Content-Range': `bytes ${start}-${end}/${body.length}`, 'Accept-Ranges': 'bytes', 'Cache-Control': 'no-cache' })
        .end(body.subarray(start, end + 1));
      return;
    }
    res.writeHead(200, { 'Content-Type': type, 'Accept-Ranges': 'bytes', 'Cache-Control': 'no-cache' }).end(body);
  } catch { res.writeHead(404).end('No trobat'); }
}).listen(port, () => console.log(`http://localhost:${port}`));
