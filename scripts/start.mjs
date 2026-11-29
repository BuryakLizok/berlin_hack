import { createReadStream, existsSync } from 'node:fs';
import { stat } from 'node:fs/promises';
import { createServer } from 'node:http';
import { extname, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { loadEnvironment } from './environment.mjs';

loadEnvironment();
const { handleApi, attachVoiceStream } = await import('../server/index.mjs');
const root = fileURLToPath(new URL('../dist', import.meta.url));
if (!existsSync(resolve(root, 'index.html')))
  throw new Error('Build the game with npm run build first.');
const mime = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.webp': 'image/webp',
  '.ico': 'image/x-icon',
  '.woff2': 'font/woff2',
  '.json': 'application/json',
};
const server = createServer(async (req, res) => {
  try {
    if (process.env.RENDER_EXTERNAL_HOSTNAME === 'imagine-it-lantern-hollow.onrender.com') {
      res.writeHead(308, { Location: 'https://play-dream-knight.onrender.com' + (req.url || '/') }).end();
      return;
    }
    if (req.url?.startsWith('/api/')) return await handleApi(req, res);
    if (!['GET', 'HEAD'].includes(req.method)) {
      res.writeHead(405, { Allow: 'GET, HEAD' }).end();
      return;
    }
    const url = new URL(req.url, 'http://localhost');
    const name = decodeURIComponent(url.pathname);
    const file = resolve(root, '.' + (name === '/' ? '/index.html' : name));
    if (!file.startsWith(root + sep) || !(await stat(file)).isFile()) {
      res.writeHead(404).end();
      return;
    }
    res.writeHead(200, {
      'Content-Type': mime[extname(file)] ?? 'application/octet-stream',
      'X-Content-Type-Options': 'nosniff',
      'Referrer-Policy': 'same-origin',
      'Cache-Control': name.startsWith('/assets/')
        ? 'public,max-age=31536000,immutable'
        : 'no-cache',
    });
    if (req.method === 'HEAD') return res.end();
    createReadStream(file)
      .on('error', () => res.destroy())
      .pipe(res);
  } catch (error) {
    if (res.headersSent) return res.destroy();
    const code =
      error.code === 'ENOENT' || error.code === 'ENOTDIR'
        ? 404
        : error instanceof URIError
          ? 400
          : 500;
    res.writeHead(code).end();
  }
});
const host = process.env.HOST || '127.0.0.1';
const port = Number(process.env.PORT || 4173);
attachVoiceStream(server);
server.listen(port, host, () =>
  console.log('Dream Knight listening at http://' + host + ':' + port),
);
