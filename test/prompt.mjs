// The prompt asks for a copy first and for what changed at the end, but only when there's something to change: node test/prompt.mjs
import http from 'node:http'; import { createRequire } from 'node:module'; import { execSync } from 'node:child_process'; import assert from 'node:assert/strict';
import { start } from '../dev-server.mjs';
const { chromium } = createRequire(execSync('npm root -g').toString().trim() + '/')('playwright');
const site = http.createServer((q, r) => (q.url === '/' ? r.writeHead(200, { 'content-type': 'text/html' }).end('<!doctype html><html><title>Page</title><h1>Page</h1><img src="data:,"><p>Fresh bread</p></html>') : r.writeHead(404).end()));
await new Promise((r) => site.listen(8841, r)); await start(8842, { testHosts: ['127.0.0.1:8841'] });
const b = await chromium.launch(), p = await b.newPage({ viewport: { width: 1280, height: 850 } }), errs = []; p.on('pageerror', (e) => errs.push(e.message));
await p.goto('http://127.0.0.1:8842/'); await p.fill('#url', 'http://127.0.0.1:8841/'); await p.click('#ask .go'); await p.waitForSelector('#pick:not([hidden])'); await p.click('#scan'); await p.waitForSelector('#report:not([hidden])', { timeout: 40000 });
const out = () => p.inputValue('#out'), COPY = /How to work:\n- First, keep a copy of my site as it is now/, END = /When you finish, show me what changed\. .*anything you couldn’t check\./, voices = await p.$$('[data-voices="report"] button, [data-voices="report"] label');
assert.equal(voices.length, 4); for (const v of voices) { await v.click(); assert.match(await out(), COPY); assert.match(await out(), END); }
if (process.env.SHOW) console.log(await out());
await p.check('[data-how="top"] input[value=hand]'); assert.match(await out(), /Before you start, save a copy of your site/); if (process.env.SHOW) console.log('\n=====\n' + (await out()).slice(0, 500));
await p.check('[data-how="top"] input:not([value=hand])');
// Only questions are left, so nothing will be changed.
await p.evaluate(() => document.querySelectorAll('.door').forEach((d) => (d.open = true))); while (await p.locator('#fix-list button').count()) await p.locator('#fix-list button').first().click();
assert.match(await out(), /## Also review/); assert.doesNotMatch(await out(), /keep a copy|show me what changed/); await p.check('[data-how="top"] input[value=hand]'); assert.doesNotMatch(await out(), /save a copy/);
assert.deepEqual(errs, []); console.log('Prompt: all checks passed'); await b.close(); process.exit(0);
