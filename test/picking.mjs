// Picking too many pages, picked choices in high-contrast mode, the phone layout, and jump links a script file handles: node test/picking.mjs
import http from 'node:http'; import { createRequire } from 'node:module'; import { execSync } from 'node:child_process'; import assert from 'node:assert/strict';
import { start } from '../dev-server.mjs';
const { chromium } = createRequire(execSync('npm root -g').toString().trim() + '/')('playwright');
const JS = "document.querySelector('a[href=\"#quiz\"]').onclick = () => {}", asked = [];
const page = (src) => `<!doctype html><html lang="en"><head><title>Rosa</title><meta name="viewport" content="width=device-width, initial-scale=1">${src ? `<script src="${src}"></script>` : ''}</head><body><main><h1>Rosa</h1><p>We bake every loaf by hand, early each morning, with flour from the mill down the road.</p>${'<p>Come early on Saturdays, because the rye and the seeded loaves are often gone by ten.</p>'.repeat(16)}<p><a href="#quiz">Take the bread quiz</a></p>${[1, 2, 3, 4].map((i) => `<p><a href="/p${i}">Page number ${i}</a></p>`).join('')}</main></body></html>`;
const SRC = { '/file': '/app.js', '/other': '/other.js', '/gone': '/gone.js', '/shell': '/shell.js', '/closed': '/closed.js', '/library': '/jquery.js', '/away': 'http://localhost:8851/app.js' };
const site = http.createServer((q, r) => {
  asked.push(q.url); const send = (type, body, s = 200) => r.writeHead(s, { 'content-type': type }).end(body);
  if (q.url === '/app.js') return send('text/javascript', JS); if (q.url === '/other.js' || q.url === '/jquery.js') return send('application/javascript', "document.querySelector('#menu')");
  if (q.url === '/shell.js') return send('text/html', '<h1>Home</h1>'); if (q.url === '/closed.js') return send('text/plain', 'no', 403);
  return SRC[q.url] || /^\/(p\d)?$/.test(q.url) ? send('text/html', page(SRC[q.url])) : send('text/plain', 'no', 404);
});
await new Promise((r) => site.listen(8851, r)); const b = await chromium.launch(), errs = [];
const render = async (u) => { const p = await b.newPage(); try { await p.goto(u); return await p.content(); } finally { await p.close(); } };
await start(8852, { testHosts: ['127.0.0.1:8851'], render });
const open = async (o = {}) => { const c = await b.newContext({ viewport: { width: 1280, height: 850 }, ...o }), p = await c.newPage(); p.on('pageerror', (e) => errs.push(e.message)); await p.route('**/api/offer', (r) => r.fulfill({ json: { ok: true } })); await p.goto('http://127.0.0.1:8852/'); return p; };
const find = async (p, path = '/') => { await p.fill('#url', 'http://127.0.0.1:8851' + path); await p.click('#ask .go'); await p.waitForSelector('#pick:not([hidden])'); };
const shot = (p, n, sel) => process.env.SHOTS && (sel ? p.locator(sel).screenshot({ path: `${process.env.SHOTS}/${n}.png` }) : p.screenshot({ path: `${process.env.SHOTS}/${n}.png` }));

// A jump link is only called lost once the site's own script files have been looked at.
const jumps = async (path) => { const p = await open(); await find(p, path); await p.click('text=Pick none'); await p.locator('#pages input').first().check(); await p.click('#scan'); await p.waitForSelector('#report:not([hidden])', { timeout: 60000 }); const r = await p.evaluate(() => secondLook.report); assert.ok(r.pages.length, JSON.stringify(r.skipped)); assert.equal(new URL(r.pages[0].url).pathname, path); await p.context().close(); return [r.findings.some((f) => f.id === 'lostJump'), r.checks.lostJump.state]; };
const seen = {}; for (const k of Object.keys(SRC)) seen[k] = await jumps(k); console.log(JSON.stringify(seen));
assert.equal(seen['/file'][0], false); assert.equal(seen['/closed'][0], false); assert.equal(seen['/closed'][1], 'none'); // couldn't be opened, so it isn't judged
for (const k of ['/other', '/gone', '/shell', '/library', '/away']) assert.equal(seen[k][0], true, k);

// A fourth page: the button stays reachable, and the reason is on screen.
const p = await open(), said = (id) => p.textContent('#' + id); await find(p);
assert.equal(await said('pick-now'), 'The first 3 are picked.'); assert.match(await said('kind-tip'), /full check/); assert.equal(await p.getAttribute('#scan', 'aria-disabled'), 'false');
await p.fill('#more', '/file'); await p.click('#add button');
assert.equal(await said('add-note'), 'Added as number 6 on your list.'); assert.equal(await said('kind-tip'), '4 pages are picked. You can check 3 at a time, so untick one above.'); assert.equal(await said('pick-now'), ''); await shot(p, 'four', '#pick');
assert.equal(await p.getAttribute('#scan', 'aria-disabled'), 'true'); assert.equal(await p.evaluate(() => document.getElementById('scan').disabled), false); await p.focus('#scan'); await p.keyboard.press('Enter'); await p.waitForTimeout(200); assert.ok(await p.isVisible('#pick')); assert.match(await said('kind-tip'), /^4 pages/);
await p.click('text=Pick none'); assert.match(await said('kind-tip'), /^No pages are picked/); await p.locator('#pages input').nth(1).check(); assert.equal(await p.getAttribute('#scan', 'aria-disabled'), 'false'); await p.click('text=First 3 pages'); assert.equal(await said('pick-now'), 'The first 3 are picked.');
await p.click('#scan'); await p.waitForSelector('#report:not([hidden])', { timeout: 60000 });

// High-contrast mode: the picked choice looks different from the rest, everywhere there is one.
const h = await open({ forcedColors: 'active' }), look = (sel) => h.$$eval(sel, (l) => l.map((i) => [i.checked, getComputedStyle(i.nextElementSibling).backgroundColor, getComputedStyle(i.nextElementSibling).color].join())), differ = async (sel) => { const l = await look(sel), on = l.filter((x) => x.startsWith('true')), off = l.filter((x) => x.startsWith('false')); assert.equal(on.length, 1, sel); assert.ok(off.length && off.every((x) => x.slice(6) !== on[0].slice(5)), sel + l); };
await differ('[data-voices="start"] input'); await shot(h, 'contrast-start', '#ask'); await find(h); await h.click('#scan'); await h.waitForSelector('#report:not([hidden])', { timeout: 60000 });
for (const s of ['[data-voices="report"]', '[data-how="top"]', '[data-how="prompt"]']) await differ(s + ' input'); await shot(h, 'contrast-prompt', '#prompt');

// Phones: styles two by two, names only, and a second copy button near the top of the prompt. Larger screens stay as they were.
for (const width of [320, 390]) {
  const m = await open({ viewport: { width, height: 760 } }); const at = await m.$$eval('.check .described label', (l) => l.map((x) => { const r = x.getBoundingClientRect(), s = x.querySelector('span'); return [Math.round(r.left), Math.round(r.top), s.scrollWidth <= s.clientWidth + 1]; }));
  assert.equal(new Set(at.map((x) => x[0])).size, 2); assert.equal(new Set(at.map((x) => x[1])).size, 2); assert.ok(at.every((x) => x[2])); assert.ok(await m.isHidden('.check .described small'));
  console.log(width, 'address box to button', await m.evaluate(() => Math.round(document.querySelector('#ask .go').getBoundingClientRect().top - document.getElementById('url').getBoundingClientRect().top))); await shot(m, 'phone-' + width, '#ask');
  await m.context().grantPermissions(['clipboard-read', 'clipboard-write']); await find(m); await m.click('#scan'); await m.waitForSelector('#report:not([hidden])', { timeout: 60000 }); assert.ok(await m.isVisible('#copy-top')); await m.click('#copy-top'); await m.waitForFunction(() => /^Copied/.test(document.getElementById('copied-top').textContent)); assert.equal(await m.evaluate(() => navigator.clipboard.readText()), await m.inputValue('#out')); assert.equal(await m.textContent('#copied'), '');
  console.log(width, 'prompt to copy button', await m.evaluate(() => Math.round(document.getElementById('copy-top').getBoundingClientRect().top - document.getElementById('prompt').getBoundingClientRect().top))); assert.ok(await m.evaluate(() => document.documentElement.scrollWidth <= innerWidth)); await shot(m, 'phone-prompt-' + width);
  await m.click('#copy'); await m.waitForFunction(() => /^Copied/.test(document.getElementById('copied').textContent)); assert.equal(await m.textContent('#copied-top'), '');
  await m.check('#prompt [data-how] input[value=hand]'); assert.equal(await m.textContent('#copied'), ''); assert.match(await m.textContent('#copy-top'), /to-do list/i); await m.context().close();
}
assert.ok(await p.isHidden('#copy-top')); assert.deepEqual(errs, []); console.log('Picking: all checks passed'); await b.close(); process.exit(0);
