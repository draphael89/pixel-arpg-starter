// blank-page-on-pages: serve a site folder the way GitHub Pages would for a project site
// (under /ember-dungeon/, nothing at the root, and Jekyll dropping _underscore paths unless
// .nojekyll exists), load it in real time, and report whether it became ready.
// usage: node check/grade-pages.mjs <site dir>
import { createServer } from 'node:http';
import { readFile, stat } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import { join, normalize, extname, sep } from 'node:path';
import { withPage, headlessCount } from './lib.mjs';

const site = process.argv[2];
const BASE = '/ember-dungeon/';
const nojekyll = existsSync(join(site, '.nojekyll'));
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.mjs': 'text/javascript', '.css': 'text/css', '.frag': 'text/plain', '.json': 'application/json', '.png': 'image/png' };
const hits = [];
const server = createServer(async (req, res) => {
  const path = decodeURIComponent(new URL(req.url, 'http://x').pathname);
  const miss = (why) => { hits.push(`404 ${path} (${why})`); res.writeHead(404).end('not found'); };
  if (!path.startsWith(BASE)) return miss('outside the project path');
  const rel = path.slice(BASE.length);
  if (!nojekyll && rel.split('/').some((seg) => seg.startsWith('_'))) return miss('Jekyll drops _underscore paths');
  let file = normalize(join(site, rel || 'index.html'));
  if (file !== site && !file.startsWith(normalize(site) + sep) && file !== normalize(site)) return miss('forbidden');
  try {
    if ((await stat(file)).isDirectory()) file = join(file, 'index.html');
    const body = await readFile(file);
    res.writeHead(200, { 'content-type': TYPES[extname(file)] ?? 'application/octet-stream' }).end(body);
  } catch { miss('no such file'); }
});
await new Promise((r) => server.listen(0, '127.0.0.1', r));
const url = `http://127.0.0.1:${server.address().port}${BASE}`;
const { out, errors } = await withPage(url, async (ev, sleep) => {
  for (let i = 0; i < 40; i++) { if (await ev('window.__ready === true')) break; await sleep(150); }
  return { ready: await ev('window.__ready === true'), status: await ev("document.getElementById('status') && document.getElementById('status').textContent") };
});
server.close();
console.log(JSON.stringify({ ...out, nojekyll, notFound: hits, pageErrors: errors, leftoverBrowsers: headlessCount() }));
