/* Checks the live player counter against Netlify's own local Blobs server, first by calling
 * the function directly, then with real browsers. Run: npm run test:players */
import { BlobsServer } from '@netlify/blobs/server';
import { createServer } from 'node:http';
import { mkdtemp, readFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { createRequire } from 'node:module';
import players, { config } from '../netlify/functions/players.mjs';

const { chromium } = createRequire(import.meta.url)('playwright');
let failed = 0;
const check = (name, got, want) => { const ok = got === want; if (!ok) failed++; console.log(`${ok ? 'ok  ' : 'FAIL'} ${name}: ${got}${ok ? '' : `, wanted ${want}`}`); };

const blobs = new BlobsServer({ directory: await mkdtemp(path.join(tmpdir(), 'players-')), token: 'test' });
const { port } = await blobs.start();
process.env.NETLIFY_BLOBS_CONTEXT = Buffer.from(JSON.stringify({
  edgeURL: `http://localhost:${port}`, uncachedEdgeURL: `http://localhost:${port}`, token: 'test', siteID: 'site', deployID: '000000000000000000000000'
})).toString('base64');

const send = (body, method = 'POST') => players(new Request('http://x/api/players', { method, body: method === 'POST' ? (typeof body === 'string' ? body : JSON.stringify(body)) : undefined }), {});
const count = async id => (await (await send({ id })).json()).players;
const person = n => String(n).padStart(16, 'a');

const realNow = Date.now; let skew = 0; Date.now = () => realNow() + skew;
skew = 60000 - (realNow() % 60000);              // start at the top of a minute
check('first player', await count(person(1)), 1);
check('same player again', await count(person(1)), 1);
await Promise.all(Array.from({ length: 30 }, (_, i) => count(person(i + 1))));
check('thirty at once', await count(person(1)), 30);
await send({ id: person(30), leaving: true });
check('one leaves', await count(person(1)), 29);
skew += 60000;
check('a minute later, all still counted', await count(person(1)), 29);
skew += 60000;
check('silent players dropped', await count(person(1)), 1);
check('GET refused', (await send(null, 'GET')).status, 405);
check('bad id refused', (await send({ id: '../../x' })).status, 400);
check('junk refused', (await send('nope')).status, 400);
check('huge body refused', (await send('x'.repeat(500))).status, 413);
await send({ id: person(1), leaving: true });

// Serve the site and the function together, as Netlify does.
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.png': 'image/png', '.woff2': 'font/woff2' };
const site = createServer(async (q, s) => {
  if (q.url === config.path) {
    const parts = []; for await (const p of q) parts.push(p);
    const r = await players(new Request('http://x' + q.url, { method: q.method, body: Buffer.concat(parts) }), {});
    s.writeHead(r.status, Object.fromEntries(r.headers)); return s.end(await r.text());
  }
  const file = q.url === '/' ? '/index.html' : q.url;
  try { const data = await readFile(new URL('../www' + path.posix.normalize(file), import.meta.url)); s.writeHead(200, { 'content-type': TYPES[path.extname(file)] || 'text/plain' }); s.end(data); }
  catch { s.writeHead(404); s.end(); }
});
await new Promise(r => site.listen(0, r));
const url = `http://localhost:${site.address().port}/`;
const browser = await chromium.launch(), errors = [];
const open = async (width = 1280, height = 760) => {
  const page = await (await browser.newContext({ viewport: { width, height } })).newPage();
  page.on('pageerror', e => errors.push(e.message)); await page.goto(url); await page.waitForSelector('#players:not([hidden])'); return page;
};
const shot = process.argv[2];
const a = await open();
check('one browser', await a.textContent('#playersText'), '1 playing now');
const b = await open(393, 852), c = await open(320, 568), d = await open(844, 390);
check('fourth browser', await d.textContent('#playersText'), '4 playing now');
if (shot) for (const [n, p] of Object.entries({ a, b, c, d })) await p.screenshot({ path: `${shot}/p${n}.png` });
await b.goto('about:blank'); await c.goto('about:blank');   // both walk away
await new Promise(r => setTimeout(r, 500));
await a.reload(); await a.waitForSelector('#players:not([hidden])');
check('after two close', await a.textContent('#playersText'), '2 playing now');
await a.route('**/api/players', r => r.fulfill({ status: 500 }));
await a.reload(); await a.waitForTimeout(500);
check('hidden when the server is down', await a.isHidden('#players'), true);
check('page errors', errors.length, 0);
await browser.close(); site.close(); await blobs.stop();
process.exit(failed ? 1 : 0);
