// The only server code. It fetches public pages on the visitor's behalf, because a browser
// isn't allowed to read other websites. It runs nothing it fetches and keeps nothing about a check.
// It stores two things: messages people choose to send from the contact form (see `hello` below), and daily
// totals of how often the offer to check more pages is seen and clicked, with nothing about who (see `offer`).
const MAX_BYTES = 4_000_000;
const UA = 'Mozilla/5.0 (compatible; SecondLookUXChecker/1.0)';
// Some sites, such as those made with Wix, only send their phone version to something that says it's a phone.
const PHONE_UA = 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.5 Mobile/15E148 Safari/604.1 SecondLookUXChecker/1.0';
const fail = (status, code) => new Response(JSON.stringify({ error: code }), { status, headers: { 'content-type': 'application/json', 'cache-control': 'no-store' } });

export function safeUrl(raw) {
  let u; try { u = new URL(raw); } catch { return null; }
  const h = u.hostname.toLowerCase().replace(/\.$/, '');
  if (!/^https?:$/.test(u.protocol) || u.username || u.password || (u.port && !['80', '443'].includes(u.port))) return null;
  if (!h.includes('.') || h.includes(':') || /^[\d.]+$/.test(h)) return null; // no local names or bare IP addresses
  if (/(^|\.)(localhost|local|internal|intranet|lan|home|corp|test|invalid|onion|arpa)$/.test(h) || /\.(nip|sslip)\.io$/.test(h)) return null;
  return u;
}

async function get(raw, method = 'GET', ok = safeUrl, agent = UA) {
  let u = ok(raw);
  for (let i = 0; u && i < 6; i++) {
    const r = await fetch(u.href, { method, redirect: 'manual', signal: AbortSignal.timeout(12000), headers: { 'user-agent': agent, accept: 'text/html,application/xhtml+xml,text/css,application/xml;q=0.9,*/*;q=0.5', 'accept-language': 'en;q=0.9,*;q=0.5' } });
    const to = r.status >= 300 && r.status < 400 && r.headers.get('location');
    if (!to) return { r, url: u.href };
    await r.body?.cancel();
    u = ok(new URL(to, u).href); // every hop is checked again
  }
  throw new Error(u ? 'redirects' : 'address');
}

/** The title and main heading of a page that opened, and how much text it has if either sounds like an error. Reads only the start of it. */
async function opening(r) {
  if (!/html/i.test(r.headers.get('content-type') || '') || !r.body) { await r.body?.cancel(); return null; }
  const reader = r.body.getReader(), dec = new TextDecoder(); let t = '', end = -1, odd = false;
  const between = (a, b) => { const i = t.search(a); if (i < 0) return ''; const from = t.indexOf('>', i) + 1, to = t.indexOf(b, from); return to < 0 ? '' : t.slice(from, to).slice(0, 300); };
  const seen = () => ({ title: between(/<title[\s>]/i, '</title'), h1: between(/<h1[\s>]/i, '</h1') });
  try {
    while (t.length < 80_000) {
      const { done, value } = await reader.read(); if (done) break;
      t += dec.decode(value, { stream: true });
      if (end < 0 && (end = t.indexOf('</h1')) >= 0) { const s = seen(); odd = ODD.test(s.title + s.h1); if (!odd) break; }
    }
  } finally { reader.cancel().catch(() => {}); }
  const s = seen(); odd ||= ODD.test(s.title + s.h1);
  if (!odd) return s;
  const words = t.replace(/<(script|style|noscript|svg|head)\b[\s\S]*?<\/\1>/gi, '').replace(/<\/?(?:a|b|i|em|strong|span)\b[^>]*>/gi, '').replace(/<[^>]*>/g, '\n').replace(/[^\S\n]+/g, ' ').replace(/\s*\n\s*/g, '\n').trim();
  return { ...s, size: words.length, text: words.length < 1500 ? words : undefined };
}
const ODD = /404|found|find|exist|sorry|oops|lost|missing|gone|available|error|wrong|nothing|nowhere|awkward|uh[- ]?oh|hmm/i;

// ---- contact form ----
const ABOUT = ['Something isn’t working', 'A suggestion in my report seems wrong', 'I have an idea', 'I have a question', 'Something else'];
const LONGEST = { message: 4000, website: 300, name: 100, email: 200 };
const PER_DAY = 100; // far more than a real day brings, so a flood can't fill the storage or the owner's inbox
/** Saves a message in a private database and, if email alerts are set up, sends the owner a copy. */
async function hello(request, env, ctx) {
  if (!env.MESSAGES) return fail(501, 'no-storage');
  // Browsers always say where a request comes from. A message without that wasn't sent from our page.
  if (request.headers.get('sec-fetch-site') !== 'same-origin') return fail(403, 'forbidden');
  if (env.HELLO_LIMITER) { const { success } = await env.HELLO_LIMITER.limit({ key: request.headers.get('cf-connecting-ip') || 'x' }); if (!success) return fail(429, 'busy'); }
  const raw = await request.text(); if (raw.length > 20_000) return fail(413, 'too-long');
  let d; try { d = JSON.parse(raw); } catch { return fail(400, 'form'); }
  if (!d || typeof d !== 'object') return fail(400, 'form');
  // People never see the "company" box, and nobody writes a message within 3 seconds of opening the form.
  if (d.company || !(d.took >= 3000)) return fail(422, 'automatic');
  const m = {}; for (const k of Object.keys(LONGEST)) { m[k] = typeof d[k] === 'string' ? d[k].trim() : ''; if (m[k].length > LONGEST[k]) return fail(413, 'too-long'); }
  if (!ABOUT.includes(d.about) || !m.message || (m.email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(m.email))) return fail(400, 'form');
  const now = new Date(), dayAgo = new Date(now - 86_400_000).toISOString();
  const saved = await env.MESSAGES.prepare('INSERT INTO messages (sent_at, about, message, website, name, email) SELECT ?, ?, ?, ?, ?, ? WHERE (SELECT COUNT(*) FROM messages WHERE sent_at > ?) < ?')
    .bind(now.toISOString(), d.about, m.message, m.website, m.name, m.email, dayAgo, PER_DAY).run();
  if (!saved.meta.changes) return fail(429, 'full');
  if (env.EMAIL && env.ALERT_TO && env.ALERT_FROM) {
    const when = now.toLocaleString('en-US', { timeZone: 'America/New_York', dateStyle: 'full', timeStyle: 'short' });
    const text = [`About: ${d.about}`, m.message, `Website: ${m.website || 'not given'}`, `Name: ${m.name || 'not given'}`, `Email: ${m.email || 'not given, so they don’t expect a reply'}`, `Sent ${when}, Eastern time, from the contact form on Second Look.`].join('\n\n');
    // The message is already saved, so a failed alert isn't the visitor's problem.
    const alert = env.EMAIL.send({ to: env.ALERT_TO, from: { email: env.ALERT_FROM, name: 'Second Look' }, subject: `Second Look: ${d.about}`, text }).catch((e) => console.error('alert not sent', e.code || e.name));
    if (ctx) ctx.waitUntil(alert); else await alert;
  }
  return Response.json({ ok: true }, { headers: { 'cache-control': 'no-store' } });
}

// ---- the offer to check more pages ----
/** Adds one to today's total. Only the day, "seen" or "clicked", and the number are kept. */
async function offer(request, env) {
  if (!env.MESSAGES) return fail(501, 'no-storage');
  if (request.headers.get('sec-fetch-site') !== 'same-origin') return fail(403, 'forbidden');
  const raw = await request.text(); let d; try { d = raw.length < 100 && JSON.parse(raw); } catch {}
  if (!['seen', 'clicked'].includes(d?.what)) return fail(400, 'form');
  const day = new Date().toLocaleDateString('en-CA', { timeZone: 'America/New_York' }); // year-month-day
  await env.MESSAGES.prepare('INSERT INTO offer_counts (day, what, total) VALUES (?, ?, 1) ON CONFLICT (day, what) DO UPDATE SET total = total + 1').bind(day, d.what).run();
  return Response.json({ ok: true }, { headers: { 'cache-control': 'no-store' } });
}

const KINDS = { page: /html|xhtml/i, css: /css|text\/plain/i, xml: /xml|text\/plain/i, js: /javascript|ecmascript|text\/plain/i };

export function makeHandler({ render, allow = safeUrl } = {}) {
  return async function handle(request, env = {}, ctx) {
    const here = new URL(request.url);
    const site = request.headers.get('sec-fetch-site');
    if (site && site !== 'same-origin') return fail(403, 'forbidden'); // only this tool's own page may use it
    if (env.LIMITER) { const { success } = await env.LIMITER.limit({ key: request.headers.get('cf-connecting-ip') || 'x' }); if (!success) return fail(429, 'busy'); }
    try {
      if (here.pathname === '/api/get') {
        const re = KINDS[here.searchParams.get('kind')]; if (!re) return fail(400, 'kind');
        if (!allow(here.searchParams.get('url'))) return fail(400, 'address');
        const { r, url } = await get(here.searchParams.get('url'), 'GET', allow, here.searchParams.get('screen') === 'phone' ? PHONE_UA : UA);
        const type = r.headers.get('content-type') || '';
        if (!r.ok || !re.test(type) || +r.headers.get('content-length') > MAX_BYTES) { await r.body?.cancel(); return fail(502, !r.ok ? 'status-' + r.status : 'type'); }
        let n = 0; const cap = new TransformStream({ transform(c, ctl) { n += c.byteLength; n > MAX_BYTES ? ctl.error(new Error('too big')) : ctl.enqueue(c); } });
        const charset = /charset=["']?([\w-]+)/i.exec(type)?.[1] || 'utf-8';
        // Sent as plain text so a browser can never open it as a page on this address.
        return new Response(r.body?.pipeThrough(cap) ?? '', { headers: { 'content-type': 'text/plain; charset=' + charset, 'x-final-url': url, 'x-content-type-options': 'nosniff', 'content-security-policy': "default-src 'none'; sandbox", 'cache-control': 'no-store' } });
      }
      if (here.pathname === '/api/render') {
        const raw = here.searchParams.get('url'); if (!allow(raw)) return fail(400, 'address');
        const run = render || (env.BROWSER && browserRun); if (!run) return fail(501, 'no-browser');
        const html = await run(raw, env, here.searchParams.get('screen') === 'phone');
        return new Response(html, { headers: { 'content-type': 'text/plain; charset=utf-8', 'x-final-url': raw, 'x-content-type-options': 'nosniff', 'content-security-policy': "default-src 'none'; sandbox", 'cache-control': 'no-store' } });
      }
      if (here.pathname === '/api/links' && request.method === 'POST') {
        const urls = (await request.json()).slice(0, 15).filter((u) => typeof u === 'string' && allow(u)), dead = {}, unsure = {}, seen = {};
        await Promise.all(urls.map(async (u) => {
          try {
            const { r, url } = await get(u, 'GET', allow);
            // Missing pages and server errors are broken for everyone. A refusal may only be aimed at automated visits.
            if (r.status === 404 || r.status === 410 || (r.status >= 500 && r.status !== 503)) dead[u] = r.status; else if (r.status >= 400) unsure[u] = r.status;
            if (r.status >= 400) await r.body?.cancel(); else { const o = await opening(r).catch(() => null); if (o) seen[u] = { ...o, at: url }; } // some "not found" pages claim to be fine
          } catch { unsure[u] = 0; }
        }));
        return Response.json({ checked: urls.length, dead, unsure, seen }, { headers: { 'cache-control': 'no-store' } });
      }
      if (here.pathname === '/api/hello' && request.method === 'POST') return await hello(request, env, ctx);
      if (here.pathname === '/api/offer' && request.method === 'POST') return await offer(request, env);
      return fail(404, 'not-found');
    } catch (e) {
      return fail(502, ['address', 'redirects', 'slow-down', 'day-limit'].includes(e.message) ? e.message : e.name === 'TimeoutError' ? 'timeout' : 'unreachable');
    }
  };
}

// Some sites draw a different page on a phone, so ask for the size we're about to measure.
const SCREEN = { laptop: { width: 1366, height: 768 }, phone: { width: 390, height: 760, isMobile: true, hasTouch: true } };
/** What we do on an open page before saving its code. Tests that open pages themselves run the same thing. */
export function settle() {
  const go = (top) => scrollTo({ top, behavior: 'instant' });
  // Saving the code cuts a link that holds another link into pieces, and some come out empty. Note which ones people see words in.
  const mark = () => document.querySelectorAll('a a, button button').forEach((inner) => {
    for (let el = inner.parentElement?.closest('a, button'); el; el = el.parentElement?.closest('a, button')) if (el.textContent.trim() || el.getAttribute('aria-label')?.trim() || el.querySelector('img[alt]:not([alt=""])')) el.setAttribute('data-sl-worded', '');
  });
  // Many sites load a picture only when someone scrolls to it, so go down the page once and come back up.
  return (async () => {
    for (let y = 0, i = 0; i < 25 && y < document.documentElement.scrollHeight; i++, y += innerHeight) { go(y); await new Promise((r) => setTimeout(r, 60)); }
    go(0); mark();
  })();
}
async function browserRun(url, env, phone) {
  const r = await env.BROWSER.quickAction('content', { url, viewport: phone ? SCREEN.phone : SCREEN.laptop, ...(phone && { userAgent: PHONE_UA }), gotoOptions: { waitUntil: 'networkidle2', timeout: 20000 }, addScriptTag: [{ content: `(${settle})()` }], waitForTimeout: 1800 });
  if (r.status === 429) throw new Error(/today/i.test(await r.text()) ? 'day-limit' : 'slow-down'); // free plan: one page every 10 seconds, 10 minutes a day
  const d = await r.json();
  if (!r.ok || !d.success || typeof d.result !== 'string') throw new Error('render');
  return d.result;
}

const api = makeHandler();
export default {
  async fetch(request, env, ctx) {
    const u = new URL(request.url);
    return u.pathname.startsWith('/api/') ? api(request, env, ctx) : env.ASSETS.fetch(request);
  },
};
