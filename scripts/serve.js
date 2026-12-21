// Tiny local dev server. `--fixture` serves fixtures/feed.json as /feed.json and fixtures/icons/ as /icons/.
import { createReadStream } from 'node:fs';
import { stat } from 'node:fs/promises';
import { createServer } from 'node:http';
import { extname, join, normalize, resolve, sep } from 'node:path';

const root = resolve('public');
const fixtureRoot = resolve('fixtures');
const useFixture = process.argv.includes('--fixture');
const port = Number(process.env.PORT) || 3000;

const types = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.webp': 'image/webp',
  '.ico': 'image/x-icon',
};

createServer(async (req, res) => {
  const { pathname } = new URL(req.url, 'http://localhost');
  const fromFixtures = useFixture && (pathname === '/feed.json' || pathname.startsWith('/icons/'));
  const base = fromFixtures ? fixtureRoot : root;
  const file = pathname === '/' ? join(root, 'index.html') : join(base, normalize(decodeURIComponent(pathname)));
  // Stay inside public/ (or fixtures/ for the fixture feed and icons)
  if (!file.startsWith(base + sep)) {
    res.writeHead(403).end('Forbidden');
    return;
  }
  try {
    if (!(await stat(file)).isFile()) throw new Error('not a file');
    res.writeHead(200, { 'Content-Type': types[extname(file)] ?? 'application/octet-stream', 'Cache-Control': 'no-cache' });
    createReadStream(file).pipe(res);
  } catch {
    res.writeHead(404).end('Not found');
  }
}).listen(port, '127.0.0.1', () => console.log(`http://localhost:${port}${useFixture ? ' (fixture feed)' : ''}`));
