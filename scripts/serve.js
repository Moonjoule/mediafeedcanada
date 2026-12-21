// Tiny local dev server. `--fixture` serves fixtures/feed.json as /feed.json.
import { createReadStream } from 'node:fs';
import { stat } from 'node:fs/promises';
import { createServer } from 'node:http';
import { extname, join, normalize, resolve } from 'node:path';

const root = resolve('public');
const useFixture = process.argv.includes('--fixture');
const port = Number(process.env.PORT) || 3000;

const types = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
};

createServer(async (req, res) => {
  const { pathname } = new URL(req.url, 'http://localhost');
  let file = pathname === '/' ? join(root, 'index.html') : join(root, normalize(decodeURIComponent(pathname)));
  if (useFixture && pathname === '/feed.json') file = resolve('fixtures/feed.json');
  // Stay inside public/ (or the one fixture file)
  if (!file.startsWith(root) && file !== resolve('fixtures/feed.json')) {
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
