// The 3-page limit, and the offer to check more pages: node test/offer.mjs
import http from 'node:http'; import { createRequire } from 'node:module'; import { execSync } from 'node:child_process'; import { DatabaseSync } from 'node:sqlite'; import { readFile } from 'node:fs/promises'; import assert from 'node:assert/strict';
import { start } from '../dev-server.mjs';
const { chromium } = createRequire(execSync('npm root -g').toString().trim() + '/')('playwright');
// A made-up site: / links to five pages, /small/ stands alone.
const page = (n, links = '') => `<!doctype html><html lang="en"><meta name="viewport" content="width=device-width"><title>Page ${n}</title><h1>Page ${n}</h1><p>Some words about page ${n}.</p>${links}</html>`;
const site = http.createServer((q, r) => { const n = /^\/p(\d)$/.exec(q.url)?.[1]; if (!n && !['/', '/small/'].includes(q.url)) return r.writeHead(404).end(); r.writeHead(200, { 'content-type': 'text/html' }).end(page(n || 'home', q.url === '/' ? [1, 2, 3, 4, 5].map((i) => `<a href="/p${i}">Page number ${i}</a>`).join(' ') : '')); });
await new Promise((r) => site.listen(8811, r));
const db = new DatabaseSync(':memory:');
db.exec(/CREATE TABLE offer_counts.*\)\)/.exec(await readFile(new URL('../wrangler.jsonc', import.meta.url), 'utf8'))[0]); // the same table the setup notes describe
const env = { MESSAGES: { prepare: (sql) => ({ bind: (...v) => ({ run: async () => ({ meta: { changes: Number(db.prepare(sql).run(...v).changes) } }) }) }) } };
const s = await start(8812, { testHosts: ['127.0.0.1:8811'], env }), bare = await start(8813), browser = await chromium.launch();
const totals = () => Object.fromEntries(db.prepare('SELECT what, SUM(total) AS n FROM offer_counts GROUP BY what').all().map((r) => [r.what, r.n]));
const post = (body, from = 'same-origin', port = 8812) => fetch(`http://127.0.0.1:${port}/api/offer`, { method: 'POST', headers: from ? { 'sec-fetch-site': from } : {}, body }).then((r) => r.status);
// Only our own page can add to the totals, and only with the two words we count.
assert.notEqual(await post('{"what":"clicked"}', ''), 200); assert.equal(await post('{"what":"clicked"}', 'cross-site'), 403);
for (const x of ['', 'nope', 'null', '{}', '{"what":"bought"}', `{"what":"clicked","x":"${'y'.repeat(200)}"}`]) assert.equal(await post(x), 400, x);
assert.equal(await post('{"what":"clicked"}', 'same-origin', 8813), 501); assert.deepEqual(totals(), {});
async function scan(context, path) {
  const p = await context.newPage(); await p.goto('http://127.0.0.1:8812/'); await p.fill('#url', 'http://127.0.0.1:8811' + path); await p.click('#ask .go'); await p.waitForSelector('#pick:not([hidden])'); await p.click('#scan'); await p.waitForSelector('#report:not([hidden])', { timeout: 60000 }); return p;
}
const c = await browser.newContext({ viewport: { width: 1280, height: 800 } }), sentBodies = []; c.on('request', (q) => q.url().endsWith('/api/offer') && sentBodies.push(q.postData()));
const p = await scan(c, '/'), errs = []; p.on('pageerror', (e) => errs.push(e.message));
assert.ok(await p.isVisible('#offer')); assert.equal(await p.textContent('#offer-n'), 'This check covered 3 of the 6 pages we found.'); assert.match(await p.textContent('#offer'), /\$15 one time/); await p.waitForTimeout(300); assert.deepEqual(totals(), {}, 'counted before it was on screen');
await p.locator('#offer-go').scrollIntoViewIfNeeded(); await p.waitForTimeout(500); assert.deepEqual(totals(), { seen: 1 });
for (const [w, n] of [[1280, 'd'], [390, 'm']]) { await p.setViewportSize({ width: w, height: 850 }); assert.equal(await p.evaluate(() => document.documentElement.scrollWidth), w); if (process.env.SHOTS) await p.locator('#offer').screenshot({ path: `${process.env.SHOTS}/offer-${n}.png` }); }
await p.click('#offer-go'); assert.match(await p.textContent('#offer-soon'), /Coming soon.*nothing to pay/); assert.ok(await p.isHidden('#offer-go')); assert.equal(await p.evaluate(() => document.activeElement.id), 'offer-soon'); if (process.env.SHOTS) await p.locator('#offer').screenshot({ path: `${process.env.SHOTS}/soon-m.png` });
await p.waitForTimeout(300); assert.deepEqual(totals(), { seen: 1, clicked: 1 });
// The same browser counts once, however often it comes back.
await p.reload(); await p.waitForSelector('#offer:not([hidden])'); await p.locator('#offer-go').scrollIntoViewIfNeeded(); await p.click('#offer-go'); await p.waitForTimeout(400); assert.deepEqual(totals(), { seen: 1, clicked: 1 });
assert.deepEqual(sentBodies, ['{"what":"seen"}', '{"what":"clicked"}']); // nothing about the visitor or their site is sent
assert.deepEqual(db.prepare('SELECT * FROM offer_counts').all().map((r) => Object.keys(r).join()), ['day,what,total', 'day,what,total']);
// With no pages left there is nothing to offer.
await p.click('#next-set'); await p.waitForSelector('#busy:not([hidden])'); await p.waitForSelector('#report:not([hidden])', { timeout: 60000 }); assert.ok(await p.isHidden('#offer'));
const c2 = await browser.newContext(), small = await scan(c2, '/small/'); assert.ok(await small.isHidden('#offer'));
// A report saved before the limit, with more pages in it, is checked again 3 pages at a time.
await p.evaluate(() => { const s = JSON.parse(localStorage.getItem('sl-report')); s.report.asked = ['', 'p1', 'p2', 'p3', 'p4'].map((x) => 'http://127.0.0.1:8811/' + x); localStorage.setItem('sl-report', JSON.stringify(s)); });
await p.reload(); await p.waitForSelector('#report:not([hidden])'); assert.equal(await p.textContent('#then [data-recheck]'), 'Check the first 3 pages again'); await p.click('#then [data-recheck]'); await p.waitForSelector('#busy:not([hidden])'); await p.waitForSelector('#report:not([hidden])', { timeout: 60000 }); assert.equal(await p.evaluate(() => window.secondLook.report.asked.length), 3);
await p.click('.foot summary'); await p.click('#forget'); assert.equal(await p.evaluate(() => localStorage.getItem('sl-offer')), null); assert.deepEqual(errs, []);
console.log('Offer checks passed'); await browser.close(); s.close(); bare.close(); site.close(); process.exit(0);
