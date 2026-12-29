// A check that can't read any page keeps the last good report, and the score is part of the heading people land on: node test/keep.mjs
import http from 'node:http'; import { createRequire } from 'node:module'; import { execSync } from 'node:child_process'; import assert from 'node:assert/strict';
import { start } from '../dev-server.mjs';
const { chromium } = createRequire(execSync('npm root -g').toString().trim() + '/')('playwright');
let down = false; const site = http.createServer((q, r) => { if (down || !/^\/(p[12])?$/.test(q.url)) return r.writeHead(404).end(); r.writeHead(200, { 'content-type': 'text/html' }).end(`<!doctype html><html lang="en"><title>Page</title><h1>Page</h1><img src="data:,">${[1, 2, 3].map((i) => `<a href="/p${i}">Page number ${i}</a>`).join(' ')}</html>`); });
await new Promise((r) => site.listen(8831, r)); await start(8832, { testHosts: ['127.0.0.1:8831'] });
const b = await chromium.launch(), p = await b.newPage({ viewport: { width: 1280, height: 850 } }), errs = []; p.on('pageerror', (e) => errs.push(e.message));
const U = 'http://127.0.0.1:8832/', text = (id) => p.textContent('#' + id), report = () => p.waitForSelector('#report:not([hidden])', { timeout: 40000 }), kept = () => p.evaluate(() => JSON.parse(localStorage.getItem('sl-report'))?.report.pages.length ?? null);
const find = async () => { await p.fill('#url', 'http://127.0.0.1:8831/'); await p.click('#ask .go'); await p.waitForSelector('#pick:not([hidden])'); };
// Nothing saved yet, and nothing could be read: nothing is kept, and nothing is offered.
await p.goto(U); await find(); down = true; await p.locator('#pages input').first().uncheck(); await p.click('#scan'); await report(); assert.equal(await text('h-report'), 'We couldn’t check this site'); assert.equal(await p.isVisible('#kept'), false); assert.equal(await kept(), null);
await p.reload(); await p.waitForTimeout(300); assert.ok(await p.isVisible('#pick'));
// A good report. The heading holds the score for people who listen, and the same number shows on the dial.
down = false; await p.locator('#pages input').first().check(); await p.click('#scan'); await report(); const n = await text('dial-n'), good = await kept(); assert.equal(good, 3);
assert.match(await text('h-report'), new RegExp(`^Your score is ${n} out of 100, (Healthy|Needs care|Danger zone)\\. Start with `)); assert.equal(await p.evaluate(() => document.activeElement.id), 'h-report'); assert.doesNotMatch(await p.innerText('#dial-then'), /^$/); assert.match(await text('dial-then'), new RegExp(`take it from ${n} to \\d+\\.$`));
assert.ok(await p.evaluate(() => document.querySelector('#h-report .sr').getBoundingClientRect().width <= 1));
// The next check can't read its only page. The good report is still saved, and one tap away.
await p.locator('[data-next]:visible').first().click(); await p.waitForFunction(() => !document.querySelector('#report').hidden && /couldn/.test(document.querySelector('#h-report').textContent), null, { timeout: 40000 });
assert.equal(await text('h-report'), 'We couldn’t check this page'); assert.equal(await kept(), good); assert.match(await text('kept'), /^Your last report is still here\. Open it$/);
if (process.env.SHOTS) { await p.screenshot({ path: `${process.env.SHOTS}/kept.png` }); }
for (const w of [390, 320]) { await p.setViewportSize({ width: w, height: 800 }); assert.equal(await p.evaluate(() => document.documentElement.scrollWidth), w); if (process.env.SHOTS) await p.screenshot({ path: `${process.env.SHOTS}/kept-${w}.png` }); } await p.setViewportSize({ width: 1280, height: 850 });
await p.click('#kept-open'); assert.equal(await text('dial-n'), n); assert.match(await text('h-report'), /Start with/); assert.equal(await p.isVisible('#kept'), false); assert.ok(await p.isVisible('#first .item'));
await p.reload(); await report(); assert.equal(await text('dial-n'), n); await p.goBack(); assert.ok(await p.isVisible('#pick'));
// The same when the pages are checked again and the site is down, and from the front page afterward.
await p.goForward(); await report(); down = true; await p.locator('[data-recheck]:visible').first().click(); await p.waitForFunction(() => /couldn/.test(document.querySelector('#h-report').textContent) && !document.querySelector('#report').hidden, null, { timeout: 40000 });
assert.equal(await text('h-report'), 'We couldn’t check these pages'); assert.equal(await kept(), good);
await p.goto('about:blank'); await p.goto(U); assert.ok(await p.isVisible('#last')); await p.click('#last-open'); assert.equal(await text('dial-n'), n);
// Checking again once it's back compares with the good report, not the failed one.
down = false; await p.locator('[data-recheck]:visible').first().click(); await p.waitForFunction(() => !document.querySelector('#since').hidden && !document.querySelector('#report').hidden, null, { timeout: 40000 }); assert.match(await text('since'), new RegExp(`Still ${n},`));
assert.deepEqual(errs, []); console.log('Keeping reports: all checks passed'); await b.close(); process.exit(0);
