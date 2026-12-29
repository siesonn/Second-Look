// Adding a page that's already listed, and links to things inside Claude: node test/adding.mjs
import http from 'node:http'; import { createRequire } from 'node:module'; import { execSync } from 'node:child_process'; import assert from 'node:assert/strict';
import { start } from '../dev-server.mjs';
const { chromium } = createRequire(execSync('npm root -g').toString().trim() + '/')('playwright');
const site = http.createServer((q, r) => { if (!/^\/(p\d)?$/.test(q.url)) return r.writeHead(404).end(); r.writeHead(200, { 'content-type': 'text/html' }).end(`<!doctype html><html lang="en"><title>Page</title><h1>Page</h1>${[1, 2, 3, 4].map((i) => `<a href="/p${i}">Page number ${i}</a>`).join(' ')}</html>`); });
await new Promise((r) => site.listen(8821, r)); await start(8822, { testHosts: ['127.0.0.1:8821'] });
const b = await chromium.launch(), p = await b.newPage({ viewport: { width: 1280, height: 850 } }), errs = [], asked = []; p.on('pageerror', (e) => errs.push(e.message)); p.on('request', (q) => /\/api\//.test(q.url()) && asked.push(q.url()));
const said = (id) => p.textContent('#' + id), picked = () => p.$$eval('#pages input', (l) => l.map((x) => +x.checked).join('')), add = async (t) => { await p.fill('#more', t); await p.click('#add button'); };
await p.goto('http://127.0.0.1:8822/');
// A link to something inside Claude: the reason shows as soon as it's entered, goes away with it, and nothing is opened.
const CLAUDE = 'https://claude.ai/artifact/abc#blue';
for (const t of [CLAUDE, 'claude.ai/public/artifacts/abc', 'https://claude.site/artifacts/abc']) { await p.fill('#url', t); assert.match(await said('url-err'), /inside Claude/, t); await p.click('#ask .go'); assert.match(await said('url-err'), /inside Claude/); assert.ok(await p.isVisible('#start')); }
if (process.env.SHOTS) await p.locator('#ask').screenshot({ path: `${process.env.SHOTS}/claude.png` });
for (const t of ['notclaude.ai', 'claude.com', 'https://claude.ai.example.com', 'example.com/claude.ai', 'claude', '']) { await p.fill('#url', t); assert.equal(await said('url-err'), '', t); }
assert.deepEqual(asked, []);
await p.fill('#url', 'http://127.0.0.1:8821/'); await p.click('#ask .go'); await p.waitForSelector('#pick:not([hidden])'); assert.equal(await picked(), '11100');
// Already picked, already listed but not picked, and the same page with a # or ? on the end.
await add('/p1'); assert.equal(await said('add-note'), 'That page is already picked. It’s number 2 on your list.'); assert.equal(await picked(), '11100');
await p.locator('#pages input').nth(1).uncheck(); await add('http://127.0.0.1:8821/p1#blue'); assert.match(await said('add-note'), /already on your list, so we picked it for you\. It’s number 2\. The part after the # /); assert.equal(await picked(), '11100');
await add('/p2?color=blue'); assert.match(await said('add-note'), /already picked.*after the \? /); if (process.env.SHOTS) await p.screenshot({ path: `${process.env.SHOTS}/already.png` });
// A new page is added without a message, and the old message goes away.
await add('/p9'); assert.equal(await said('add-note'), ''); assert.equal(await picked(), '111001');
await add('https://other.example/'); assert.match(await said('add-err'), /different website/); await p.fill('#more', CLAUDE); assert.match(await said('add-err'), /inside Claude/); await p.click('#add button'); assert.match(await said('add-err'), /inside Claude/); assert.equal(await picked(), '111001');
await p.fill('#more', '/p3'); assert.equal(await said('add-err'), '');
await add('/p3#x'); for (const w of [1280, 390, 320]) { await p.setViewportSize({ width: w, height: 850 }); assert.equal(await p.evaluate(() => document.documentElement.scrollWidth), w); if (process.env.SHOTS && w === 390) await p.locator('#add').screenshot({ path: `${process.env.SHOTS}/already-m.png` }); }
assert.deepEqual(errs, []); console.log('Adding pages: all checks passed'); await b.close(); process.exit(0);
