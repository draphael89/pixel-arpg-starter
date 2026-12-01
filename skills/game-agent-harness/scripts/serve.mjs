// Copied from pixel-arpg-starter/tools/serve.mjs by tools/sync-skills.mjs. Edit the starter, then re-sync.
// Static file server for local development. No dependencies, no caching.
//   node tools/serve.mjs [--port 5173]
// Also imported by tools/capture.mjs, which starts one on a free port and stops it after.

import { createServer } from 'node:http';
import { readFile, stat } from 'node:fs/promises';
import { join, normalize, extname, dirname, sep } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const TYPES = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.mjs': 'text/javascript; charset=utf-8',
  '.json': 'application/json', '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.webp': 'image/webp',
  '.css': 'text/css', '.md': 'text/markdown; charset=utf-8', '.mp3': 'audio/mpeg', '.ogg': 'audio/ogg', '.wav': 'audio/wav',
};

/** @param {{ port?: number, host?: string, root?: string, quiet?: boolean }} [o] */
export function startServer(o = {}) {
  const root = o.root ?? ROOT, host = o.host ?? '127.0.0.1';
  const server = createServer(async (req, res) => {
    try {
      const path = decodeURIComponent(new URL(req.url ?? '/', 'http://x').pathname);
      let file = normalize(join(root, path));
      if (file !== root && !file.startsWith(root + sep)) { res.writeHead(403).end('forbidden'); return; }
      if ((await stat(file).catch(() => null))?.isDirectory()) file = join(file, 'index.html');
      const body = await readFile(file);
      res.writeHead(200, { 'content-type': TYPES[extname(file).toLowerCase()] ?? 'application/octet-stream', 'cache-control': 'no-store' });
      res.end(body);
    } catch {
      res.writeHead(404, { 'content-type': 'text/plain' }).end('not found');
    }
  });
  return new Promise((resolve, reject) => {
    server.once('error', reject);
    server.listen(o.port ?? 0, host, () => {
      const addr = /** @type {import('node:net').AddressInfo} */ (server.address());
      const url = `http://${host}:${addr.port}/`;
      if (!o.quiet) console.log(`serving ${root} at ${url}`);
      resolve({ url, port: addr.port, close: () => new Promise((r) => server.close(() => r(undefined))) });
    });
  });
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  const i = process.argv.indexOf('--port');
  startServer({ port: i > 0 ? Number(process.argv[i + 1]) : 5173 });
}
