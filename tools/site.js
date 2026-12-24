/** Puts the page together in _site/. `node tools/site.js --serve` also serves it, on port 4700 unless PORT is set. */
import { cpSync, readFileSync, rmSync } from 'node:fs';
import { createServer } from 'node:http';
import { extname } from 'node:path';

const root = new URL('..', import.meta.url);
const site = new URL('_site/', root);
rmSync(site, { recursive: true, force: true });
cpSync(new URL('web/', root), site, { recursive: true });
for (const [from, to] of [['src/coding.js', 'coding.js'], ['rules.json', 'rules.json'], ['data/map.geojson', 'map.geojson']]) cpSync(new URL(from, root), new URL(to, site));

if (process.argv.includes('--serve')) {
  const types = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.geojson': 'application/json', '.woff2': 'font/woff2' };
  createServer((request, response) => {
    try {
      // The leading dot keeps every request inside _site/.
      const path = `.${new URL(request.url, 'http://localhost').pathname.replace(/\/$/, '/index.html')}`;
      const body = readFileSync(new URL(path, site));
      response.writeHead(200, { 'Content-Type': types[extname(path)] ?? 'text/plain' }).end(body);
    } catch {
      response.writeHead(404).end('Not found');
    }
  }).listen(process.env.PORT ?? 4700, 'localhost', () => console.log(`http://localhost:${process.env.PORT ?? 4700}`));
}
