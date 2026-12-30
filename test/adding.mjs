// Adding a page that's already listed, and links to things inside an AI tool: node test/adding.mjs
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
// The same for other AI tools, by name.
for (const [name, ...links] of [['ChatGPT', 'https://chatgpt.com/canvas/shared/abc', 'chatgpt.com/share/abc', 'https://chat.openai.com/share/abc'], ['Gemini', 'https://g.co/gemini/share/abc', 'gemini.google.com/share/abc'], ['Google AI Studio', 'https://aistudio.google.com/apps/drive/abc', 'ai.studio/apps/abc'], ['Copilot', 'copilot.microsoft.com/shares/abc'], ['Perplexity', 'https://www.perplexity.ai/page/abc'], ['Grok', 'grok.com/share/abc'], ['DeepSeek', 'chat.deepseek.com/share/abc'], ['Manus', 'manus.im/share/abc'], ['Lovable', 'https://lovable.dev/projects/abc'], ['v0', 'v0.app/chat/abc', 'v0.dev/chat/abc'], ['Bolt', 'https://bolt.new/~/abc'], ['Replit', 'replit.com/@me/abc'], ['Base44', 'app.base44.com/apps/abc'], ['Figma Make', 'https://www.figma.com/make/abc/x']])
  for (const t of links) { await p.fill('#url', t); assert.ok((await said('url-err')).startsWith(`It looks like that link opens inside ${name}, `), t); await p.click('#ask .go'); assert.ok(await p.isVisible('#start')); }
if (process.env.SHOTS) await p.locator('#ask').screenshot({ path: `${process.env.SHOTS}/ai.png` });
assert.deepEqual(asked, []);
// Sites these tools put online are opened like any other. Only a refusal, or being sent to the tool's own pages, means it isn't public.
const c = await b.newContext({ viewport: { width: 1280, height: 850 } }); let answer, q; await c.route('**/api/get?**', (r) => (new URL(r.request().url()).searchParams.get('kind') === 'page' ? r.fulfill(answer) : r.fulfill({ status: 502, json: { error: 'status-404' } })));
const PAGE = '<!doctype html><html lang="en"><title>Shop</title><h1>Shop</h1><p>Handmade candles, poured in small batches and sent anywhere you like, with a note inside every box.</p></html>', from = (u) => ({ status: 200, headers: { 'content-type': 'text/plain', 'x-final-url': u }, body: PAGE });
const go = async (u, a) => { answer = a; await q?.close(); q = await c.newPage(); q.on('pageerror', (e) => errs.push(e.message)); await q.goto('http://127.0.0.1:8822/'); await q.evaluate(() => localStorage.clear()); await q.fill('#url', u); assert.equal(await q.textContent('#url-err'), '', u); await q.click('#ask .go'); await q.waitForFunction(() => !document.querySelector('#pick').hidden || document.querySelector('#url-err').textContent); return (await q.isVisible('#pick')) ? 'opened' : q.textContent('#url-err'); };
for (const [name, u, to] of [['Lovable', 'https://preview--shop.lovable.app/', 'https://lovable.dev/auth-bridge?x=1'], ['Google AI Studio', 'https://shop.ai.studio/', 'https://accounts.google.com/v3/signin'], ['Replit', 'https://x.y.replit.dev/', 'https://replit.com/login']]) assert.match(await go(u, from(to)), new RegExp(`made with ${name} and isn’t open to everyone`), u);
if (process.env.SHOTS) await q.locator('#ask').screenshot({ path: `${process.env.SHOTS}/private.png` });
assert.match(await go('https://shop.base44.app/', { status: 502, json: { error: 'status-403' } }), /made with Base44/);
assert.match(await go('https://shop.lovable.app/', { status: 502, json: { error: 'status-404' } }), /error 404/); assert.match(await go('https://shop.example/', { status: 502, json: { error: 'status-403' } }), /refused the request/);
for (const u of ['https://shop.lovable.app/', 'https://shop.chatgpt.site/', 'https://shop.bolt.host/', 'https://shop.replit.app/', 'https://shop.ai.studio/', 'https://shop.manus.space/', 'https://lovable.dev/']) assert.equal(await go(u, from(u)), 'opened', u);
assert.equal(await go('https://shop.lovable.app/', from('https://www.shop.example/')), 'opened'); // its own domain
await c.close();
await p.fill('#url', 'http://127.0.0.1:8821/'); await p.click('#ask .go'); await p.waitForSelector('#pick:not([hidden])'); assert.equal(await picked(), '11100');
// Already picked, already listed but not picked, and the same page with a # or ? on the end.
await add('/p1'); assert.equal(await said('add-note'), 'That page is already picked. It’s number 2 on your list.'); assert.equal(await picked(), '11100');
await p.locator('#pages input').nth(1).uncheck(); await add('http://127.0.0.1:8821/p1#blue'); assert.match(await said('add-note'), /already on your list, so we picked it for you\. It’s number 2\. The part after the # /); assert.equal(await picked(), '11100');
await add('/p2?color=blue'); assert.match(await said('add-note'), /already picked.*after the \? /); if (process.env.SHOTS) await p.screenshot({ path: `${process.env.SHOTS}/already.png` });
// A new page is added with its number, and the old message goes away.
await add('/p9'); assert.equal(await said('add-note'), 'Added as number 6 on your list.'); assert.equal(await picked(), '111001');
await add('https://other.example/'); assert.match(await said('add-err'), /different website/); await p.fill('#more', CLAUDE); assert.match(await said('add-err'), /inside Claude/); await p.click('#add button'); assert.match(await said('add-err'), /inside Claude/); assert.equal(await picked(), '111001');
await p.fill('#more', '/p3'); assert.equal(await said('add-err'), '');
await add('/p3#x'); for (const w of [1280, 390, 320]) { await p.setViewportSize({ width: w, height: 850 }); assert.equal(await p.evaluate(() => document.documentElement.scrollWidth), w); if (process.env.SHOTS && w === 390) await p.locator('#add').screenshot({ path: `${process.env.SHOTS}/already-m.png` }); }
assert.deepEqual(errs, []); console.log('Adding pages: all checks passed'); await b.close(); process.exit(0);
