import { portrait } from './crew.js';
import { CHECKS, PRIORITIES, VOICES, JUDGMENT, AREAS, scores, zone, CHEER } from './checks.js';
import * as E from './engine.js';
import { IDEAS, GUIDE } from './ideas.js';
import { SELF, SELF_IDEAS } from './self.js';

const $ = (id) => document.getElementById(id);
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
const plural = (n, one, many = one + 's') => `${n} ${n === 1 ? one : many}`;
const pretty = (u) => { const x = new URL(u); return x.hostname.replace(/^www\./, '') + (x.pathname === '/' ? '' : decodeURI(x.pathname).replace(/\/$/, '')); };
const RULES = 10; // raise this when a change to the checks or the scoring would move people's scores, so old and new ones aren't compared
// A free check covers MAX_PAGES pages. While that is no more than CLOSELY, every check is a full check. OFFER_PAGES is what the paid offer would cover.
const MAX_PAGES = 3, OFFER_PAGES = 20, CLOSELY = 3, LISTED = 200, SITEMAPS = 12, MANY = 5, TOP = 3;
const number = (n) => n.toLocaleString('en');
const store = { get(k) { try { return localStorage.getItem(k); } catch { return null; } }, set(k, v) { try { localStorage.setItem(k, v); } catch {} } };

// Who makes the changes: an AI, which gets a prompt, or a person, who gets a to-do list in plain words.
let hand = store.get('sl-how') === 'hand';
const WORDS = {
  ai: { out: 'prompt', Out: 'Your prompt', tag: 'In your prompt', on: 'in your prompt', see: 'See my prompt', copy: 'Copy the prompt', text: 'Prompt text', whats: 'What’s in your prompt' },
  hand: { out: 'to-do list', Out: 'Your to-do list', tag: 'On your to-do list', on: 'on your to-do list', see: 'See my to-do list', copy: 'Copy my to-do list', text: 'To-do list text', whats: 'What’s on your to-do list' },
};
const word = (k) => WORDS[hand ? 'hand' : 'ai'][k];
let voice = VOICES[store.get('sl-voice')] ? store.get('sl-voice') : 'pro';
let home = '', found = [], total = 0, more = false, report = null, picks = new Set(), liked = new Set(), judge = new Set(['message', 'hierarchy', 'sizes', 'logo', 'path', 'everyone']);
const got = new Map(), copies = new Map();

// ---- talking to our own small server ----
const REASONS = {
  address: 'That doesn’t look like a public website address. Check the spelling, for example yoursite.com.',
  unreachable: 'We couldn’t reach that website. Check the spelling, and that the site opens in your browser.',
  timeout: 'The website took too long to answer. Try again in a minute.',
  type: 'That address isn’t a web page. Enter the page’s own address, not a file.',
  busy: 'That’s a lot of checks in a short time. Wait a minute, then try again.',
  redirects: 'That address keeps sending us somewhere else, so we couldn’t open it.',
};
// AI tools: name, links that open inside the tool (its own page, with the person's work in a frame or behind a sign-in), and where it puts sites online.
// A site that's online gets checked like any other, unless the tool sends us to its own pages to sign in.
const AIS = [
  ['Claude', /^claude\.(ai|site)\//],
  ['ChatGPT', /^(chatgpt\.com|chat\.openai\.com)\//, /\.chatgpt\.site$/, /(^|\.)(chatgpt|openai)\.com$/],
  ['Gemini', /^(gemini\.google\.com\/|g\.co\/gemini\/)/],
  ['Google AI Studio', /^(aistudio\.google\.com\/|ai\.studio\/.)/, /\.ai\.studio$/, /^(accounts|aistudio)\.google\.com$/],
  ['Copilot', /^copilot\.microsoft\.com\//],
  ['Perplexity', /^perplexity\.ai\//],
  ['Grok', /^grok\.com\//],
  ['DeepSeek', /^chat\.deepseek\.com\//],
  ['Manus', /^manus\.im\/share\//],
  ['Lovable', /^lovable\.dev\/projects\//, /\.(lovable\.app|lovableproject\.com)$/, /(^|\.)lovable\.dev$/],
  ['v0', /^v0\.(app|dev)\/chat\//, /\.vusercontent\.net$/, /^(v0\.(app|dev)|vercel\.com)$/],
  ['Bolt', /^bolt\.new\/~\//, /\.bolt\.host$/, /^bolt\.new$/],
  ['Replit', /^replit\.com\/@/, /\.replit\.(dev|app)$/, /^replit\.com$/],
  ['Base44', /^app\.base44\.com\//, /\.base44\.app$/, /(^|\.)base44\.com$/],
  ['Figma Make', /^figma\.com\/make\//],
];
const partsOf = (raw) => { try { const u = new URL(/^https?:\/\//i.test(raw) ? raw : 'https://' + raw); return { host: u.hostname.replace(/^www\./, ''), path: u.pathname }; } catch { return { host: '', path: '' }; } };
/** The message for a link that opens inside an AI tool, or nothing. */
function insideAI(raw) {
  const { host, path } = partsOf(raw), ai = AIS.find(([, inside]) => inside.test(host + path));
  return ai ? `It looks like that link opens inside ${ai[0]}, so we can’t check it. We’d see ${ai[0]}’s own page instead of yours, and the score would be wrong. Put your page online at its own web address, then check that one. ${ai[0]} can tell you how.` : '';
}
/** The message for a site an AI tool made that isn't open to everyone: it refused us, or sent us to the tool's own pages. */
function notPublic(raw, code, final) {
  const { host } = partsOf(raw), ai = AIS.find(([, , sites]) => sites?.test(host));
  return ai && (/^status-40[13]$/.test(code) || (final && ai[3].test(partsOf(final).host))) ? `It looks like that page was made with ${ai[0]} and isn’t open to everyone yet, so we can’t check it. In ${ai[0]}, publish it so anyone can open it without signing in, then check the address it gives you.` : '';
}
/** Says so while the address is being entered, and takes it back once the address changes. */
function warnOfAI(box, note) { $(box).addEventListener('input', () => { const now = insideAI($(box).value.trim()), old = $(note).textContent; if (now !== old && (now || /^It looks like that/.test(old))) { $(note).textContent = now; $(box).setAttribute('aria-invalid', String(!!now)); } }); }
const reason = (code) => REASONS[code] || (/^status-(401|403|429|503)$/.test(code) ? 'The website refused the request. Some sites block automated visits or need a login.' : /^status-404$/.test(code) ? 'That page doesn’t exist on the site (error 404).' : /^status-/.test(code) ? `The website answered with an error (${code.slice(7)}).` : 'Something went wrong while opening that page. Try again.');
async function ask(path) {
  let r; try { r = await fetch(path); } catch { throw new Error('unreachable'); }
  if (!r.ok) throw new Error((await r.json().catch(() => ({}))).error || 'unknown');
  try { return { text: await r.text(), url: r.headers.get('x-final-url') }; } catch { throw new Error('type'); }
}
// Our server can't fetch its own address, so when someone checks this tool with itself, the browser opens the page directly.
const isOurs = (url) => new URL(url).host === location.host;
async function askOurs(url) { const r = await fetch(url).catch(() => { throw new Error('unreachable'); }); if (!r.ok) throw new Error('status-' + r.status); return { text: await r.text(), url }; }
const load = (url, kind, screen = '') => { const k = kind + screen + url; if (!got.has(k)) { const p = isOurs(url) ? askOurs(url) : ask(`/api/get?kind=${kind}&url=${encodeURIComponent(url)}${screen && '&screen=' + screen}`); got.set(k, p); p.catch(() => got.delete(k)); } return got.get(k); };

// The free plan that opens JavaScript sites takes one page every 10 seconds, so wait our turn.
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let nextTurn = 0; const finished = new Map();
async function finishedPage(url, tell = () => {}, tries = 4, screen = 'laptop') {
  const k = screen + url; if (finished.has(k)) return finished.get(k);
  for (let i = 0; i < tries; i++) {
    const w = nextTurn - Date.now(); if (w > 0) { tell(' Opening it with its scripts running takes 10 to 20 seconds a page.'); await sleep(w); }
    nextTurn = Date.now() + 10500;
    try { const r = await ask(`/api/render?url=${encodeURIComponent(url)}${screen === 'phone' ? '&screen=phone' : ''}`); finished.set(k, r); return r; } catch (e) { if (e.message !== 'slow-down') throw e; }
  }
  throw new Error('slow-down');
}

const amount = (html) => new DOMParser().parseFromString(html, 'text/html').body.textContent.replace(/\s+/g, ' ').length;
/** Opens a page. If it builds itself with JavaScript, asks for the finished version. `closely` asks for that whenever a page has scripts. */
async function openPage(url, tell, closely) {
  const p = await openLaptop(url, tell, closely);
  if (closely === undefined || p.empty || isOurs(p.url)) return p;
  // Some sites send phones a page of their own, and some draw a different one in the browser. Get the one a phone would show.
  const m = await load(p.url, 'page', 'phone').catch(() => null), apart = m && E.sentApart(p.raw || p.html, m.text);
  if (closely && p.finished && (p.built || apart || E.redraws(p.html))) try { p.phone = { html: (await finishedPage(p.url, tell, 2, 'phone')).text, url: p.url, finished: true }; } catch {}
  if (!p.phone && apart) p.phone = { html: m.text, url: m.url, finished: !E.redraws(m.text) && !E.needsScripts(m.text) };
  if (!p.phone && p.raw && E.redraws(p.html)) p.phone = { html: p.raw, url: p.url, finished: false };
  return p;
}
async function openLaptop(url, tell, closely) {
  const p = await load(url, 'page');
  if (!E.needsScripts(p.text)) {
    if (!E.hasScripts(p.text)) return { html: p.text, url: p.url, finished: true };
    // Only trust the finished version if it is still the same page, and not a “prove you’re human” screen.
    if (closely) try { const r = await finishedPage(p.url, tell, 2); if (amount(r.text) > amount(p.text.replace(/<(script|style|noscript)\b[\s\S]*?<\/\1>/gi, '')) * 0.6) return { html: r.text, url: p.url, finished: true, raw: p.text }; } catch {}
    return { html: p.text, url: p.url };
  }
  let limit = false;
  try { const r = await finishedPage(p.url, tell); if (!E.needsScripts(r.text)) return { html: r.text, url: p.url, finished: true, built: true }; } catch (e) { limit = /slow-down|day-limit/.test(e.message); }
  return { html: p.text, url: p.url, empty: true, limit };
}

// ---- screens ----
const SCREENS = ['start', 'pick', 'busy', 'report'];
const TITLE = document.title;
function name(id) { const site = id === 'start' ? '' : pretty(home); document.title = { start: TITLE, pick: `Choose pages on ${site}`, busy: `Checking ${site}`, report: `Report for ${site}` }[id] + (id === 'start' ? '' : ' | Second Look'); }
function show(id) { name(id); SCREENS.forEach((s) => ($(s).hidden = s !== id)); $('where').textContent = id === 'start' ? '' : pretty(home); if (id !== 'start') { scrollTo({ top: 0, behavior: 'instant' }); $('h-' + id).focus({ preventScroll: true }); } else offerLast(); }
// The browser's Back and Forward buttons move between the screens. A check in progress and its report share one step.
let run = 0; // goes up when a check starts or is left, so an abandoned one stops itself
function step(s, replace, id) { try { history[replace ? 'replaceState' : 'pushState']({ s, id, home }, ''); } catch {} }
const arrived = history.state; step('start', true); try { history.scrollRestoration = 'manual'; } catch {}
addEventListener('popstate', (e) => {
  const s = e.state?.s; run++;
  if (s === 'report' && report) show('report'); else if ((s === 'pick' || s === 'report') && found.length) reopenPages(); else show('start');
});
document.querySelector('.brand').onclick = (e) => { if (e.ctrlKey || e.metaKey || e.shiftKey) return; e.preventDefault(); if (!$('start').hidden) { blink(); blip(); return scrollTo({ top: 0, behavior: 'instant' }); } run++; step('start'); show('start'); scrollTo({ top: 0, behavior: 'instant' }); };
// The logo's eyes blink when the page opens. Tapping it on the front page blinks again, with a soft sound that never plays by itself.
function blink() { const v = document.querySelector('.brand svg'); v.classList.remove('blink'); v.getBoundingClientRect(); v.classList.add('blink'); }
let ac;
function blip() {
  try {
    ac ??= new AudioContext(); ac.resume();
    for (const [after, pitch] of [[0.05, 560], [0.47, 640]]) {
      const t = ac.currentTime + 0.02 + after, o = ac.createOscillator(), g = ac.createGain();
      o.frequency.setValueAtTime(pitch, t); o.frequency.exponentialRampToValueAtTime(pitch * 1.9, t + 0.07);
      g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(0.2, t + 0.012); g.gain.exponentialRampToValueAtTime(0.0001, t + 0.15);
      o.connect(g).connect(ac.destination); o.start(t); o.stop(t + 0.17);
    }
  } catch {} // no sound is fine
}
setTimeout(blink, 700);
/** Back at the list: if everything ticked has been checked, tick the next set instead. */
function reopenPages() {
  const on = found.filter((f) => f.on), next = unchecked();
  if (next.length && on.every((f) => f.done)) { found.forEach((f) => (f.on = next.includes(f))); $('pick-note').textContent = `${plural(found.filter((f) => f.done).length, 'page')} done so far. ${next.length === 1 ? 'The last one is' : `The next ${next.length} are`} picked for you.`; }
  drawPages(); show('pick'); scrollToPage(Math.max(0, found.findIndex((f) => f.on)));
}
// Links to a part of this page only scroll, so they don't add extra Back steps.
document.addEventListener('click', (e) => {
  const a = e.target.closest?.('a[href^="#"]'), to = a && $(a.getAttribute('href').slice(1)); if (!to || e.ctrlKey || e.metaKey || e.shiftKey) return;
  e.preventDefault(); const shut = to.closest('details:not([open])'); if (shut) shut.open = true; to.tabIndex = -1; to.focus({ preventScroll: true }); to.scrollIntoView();
});
function voices() {
  document.querySelectorAll('[data-voices]').forEach((box) => {
    const set = box.dataset.voices;
    box.innerHTML = Object.entries(VOICES).map(([k, v]) => `<label><input type="radio" name="voice-${set}" value="${k}" ${k === voice ? 'checked' : ''}><span>${set === 'start' ? `<b>${esc(v.name)}</b><small>${esc(v.about)}</small>` : esc(v.short)}</span></label>`).join('');
    box.onchange = (e) => { voice = e.target.value; store.set('sl-voice', voice); sample(); document.querySelectorAll('[data-voices] input').forEach((i) => (i.checked = i.value === voice)); if (report) document.querySelectorAll('[data-say]').forEach((p) => (p.textContent = (CHECKS[p.dataset.say] || IDEAS[p.dataset.say.slice(5)])[voice])); if (report) { cheer(); easy(); } strengths(); };
  });
}
/** The simplest style says up front that the steps in an opened fix are for the person's AI, not for them. */
function easy() {
  document.querySelectorAll('[data-easy]').forEach((p) => {
    const id = p.dataset.easy, on = id.startsWith('idea:') ? liked.has(id.slice(5)) : picks.has(id); p.hidden = voice !== 'eli5' || hand;
    if (id === 'notHttps') p.textContent = `This one is usually a setting where your website is hosted, so you may need to switch it on yourself. ${on ? 'You’ve ticked it, so your AI can' : 'Tick it, and your AI can'} walk you through it.`; // only the account's owner can usually do this
    else p.textContent = `You don’t have to do this yourself. ${on ? 'You’ve ticked it, so your AI gets these steps.' : 'Tick it, and your AI gets these steps.'}`;
  });
}
/** Everything that depends on who makes the changes. */
function wording() {
  $('report').classList.toggle('hand', hand);
  document.querySelectorAll('[data-word]').forEach((x) => (x.textContent = word(x.dataset.word)));
}
document.querySelectorAll('[data-how]').forEach((box) => {
  box.innerHTML = [['ai', 'With AI'], ['hand', 'Without AI']].map(([k, t]) => `<label><input type="radio" name="how-${box.dataset.how}" value="${k}"><span>${t}</span></label>`).join('');
  const mark = () => document.querySelectorAll('[data-how] input').forEach((i) => (i.checked = (i.value === 'hand') === hand)); mark();
  box.onchange = (e) => { hand = e.target.value === 'hand'; store.set('sl-how', e.target.value); mark(); if (report) { copiedText = ''; update(); copySaid(''); } };
});
/** The coach opens with what's working, using only checks that ran and passed. */
function strengths() {
  const good = (report && voice === 'coach' && report.good) || [], rest = good.length - 3;
  $('strengths').hidden = !good.length;
  $('strengths').innerHTML = good.length ? `<b>${good.length === 1 ? 'Here’s something' : 'Here’s what'} you’re already getting right</b><ul class="ticks">${good.slice(0, 3).map((g) => `<li>${esc(g)}</li>`).join('')}</ul>${rest > 0 ? `<a href="#h-good">And ${rest} more</a>` : ''}` : '';
}
const sample = () => ($('sample').innerHTML = `<div><b>${esc(VOICES[voice].name)}</b><small>If your text is too pale, we’d say:</small>“${esc(CHECKS.contrast[voice])}”</div>`);

// ---- kept on this device ----
// The latest report and page list, so a refresh, or a phone that reloads the tab, doesn't lose them. Nothing is sent anywhere.
const saved = (k) => { try { return JSON.parse(store.get(k)); } catch { return null; } };
const savePages = () => store.set('sl-pages', JSON.stringify({ home, found, total, more, note: $('pick-note').textContent }));
function saveReport() {
  if (!report?.id || !report.pages.length) return; // the preview's saved results have no id, and a check that couldn't read anything mustn't replace a good report
  const put = (r) => { try { localStorage.setItem('sl-report', JSON.stringify({ at: r.id, report: r, picks: [...picks], liked: [...liked], judge: [...judge] })); return true; } catch { return false; } };
  // Very large reports may not fit, so keep fewer examples of each problem.
  if (!put(report) && !put({ ...report, findings: report.findings.map((f) => ({ ...f, hits: f.hits.slice(0, 40) })) })) try { localStorage.removeItem('sl-report'); } catch {}
}
const noteOf = (p) => (p?.note || '').replace(/The first \d are picked\. /, ''); // notes saved before 2026-12-30 had this in them
function openSaved(s) { const p = saved('sl-pages'); report = s.report; home = report.home; found = p?.home === home ? p.found : []; total = p?.total || found.length; more = !!p?.more; $('pick-note').textContent = noteOf(p); judge = new Set(s.judge); draw(new Set(s.picks), new Set(s.liked)); }
/** After a reload, go back to the screen the person was on. On a new visit, offer the last report. */
function resume(was) {
  try {
    const s = saved('sl-report'), p = saved('sl-pages');
    if (was?.s === 'report' && s && s.at === was.id) { history.replaceState(was, ''); openSaved(s); return returnTo(s.at); }
    if (/report|pick/.test(was?.s) && p?.found.length && p.home === was.home) { home = p.home; found = p.found; total = p.total || found.length; more = !!p.more; $('pick-note').textContent = noteOf(p); step('pick', true); drawPages(); return show('pick'); }
  } catch (e) { console.warn('could not reopen the saved report', e); report = null; ['sl-report', 'sl-pages'].forEach((k) => store.set(k, 'null')); show('start'); }
  offerLast();
}
/** Remembers which part of the report is on screen, by what's there and not by distance, since the page can change height. */
const PLACES = '#report .item, #report h2, #areas li';
function keepPlace() {
  if (!report?.id || $('report').hidden) return;
  const all = [...document.querySelectorAll(PLACES)], i = all.findLastIndex((x) => x.getClientRects().length && x.getBoundingClientRect().top <= 1), open = [...document.querySelectorAll('#report details[open]')].map((d) => d.id || d.dataset.id);
  try { sessionStorage.setItem('sl-place', JSON.stringify({ at: report.id, i, by: i < 0 ? scrollY : all[i].getBoundingClientRect().top, open })); } catch {}
}
addEventListener('pagehide', keepPlace); document.addEventListener('visibilitychange', () => document.hidden && keepPlace());
/** After a refresh, goes back to that part. The lettering can arrive late and move things, so it settles once more unless the person has scrolled. */
function returnTo(at) {
  let p; try { p = JSON.parse(sessionStorage.getItem('sl-place')); } catch {} if (p?.at !== at) return;
  (p.open || []).forEach((id) => { const d = $(id) || document.querySelector(`#report details[data-id="${id}"]`); if (d) d.open = true; });
  let last; const go = () => { const x = document.querySelectorAll(PLACES)[p.i]; scrollTo({ top: x ? x.getBoundingClientRect().top + scrollY - p.by : p.i < 0 ? p.by : 0, behavior: 'instant' }); last = scrollY; };
  requestAnimationFrame(() => { go(); document.fonts?.ready.then(() => Math.abs(scrollY - last) < 2 && go()); });
}
/** The report kept on this device, if it has anything in it. */
const goodSaved = () => { const s = saved('sl-report'); return s?.report?.pages?.length ? s : null; };
function offerLast() {
  const s = goodSaved(); $('last').hidden = !s; if (!s) return;
  $('last').querySelector('span').innerHTML = `Your last report: ${esc(pretty(s.report.home))}<span class="wide">, ${new Date(s.at).toLocaleDateString('en', { month: 'long', day: 'numeric' })}</span>`;
}
$('last-open').onclick = () => { const s = saved('sl-report'); if (!s) return offerLast(); run++; openSaved(s); if (found.length) step('pick'); step('report', false, s.at); };
$('kept-open').onclick = () => { const s = goodSaved(); if (!s) return ($('kept').hidden = true); run++; openSaved(s); step('report', true, s.at); };
$('forget').onclick = () => { ['sl-report', 'sl-pages', 'sl-url', 'sl-voice', 'sl-how', 'sl-whom', 'sl-offer'].forEach((k) => { try { localStorage.removeItem(k); } catch {} }); try { sessionStorage.removeItem('sl-place'); } catch {} $('url').value = ''; offerLast(); $('forgot').textContent = 'Deleted from this browser.' + (report ? ' The report on screen stays until you leave it.' : ''); if (report) delete report.id; };

// ---- the offer to check more pages ----
// A test to see whether anyone would pay. Nothing is for sale yet: the button says so, and we add one to a daily total.
// This browser remembers that it was counted, so each one counts once.
const counted = new Set((store.get('sl-offer') || '').split(' ').filter(Boolean));
function count(what) {
  if (counted.has(what)) return; counted.add(what); store.set('sl-offer', [...counted].join(' '));
  fetch('/api/offer', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ what }), keepalive: true }).catch(() => {});
}
/** Shown after a check when the site has pages left. A sample report has no id and gets no offer. */
function drawOffer(left, of) {
  $('offer').hidden = !(left && report.id && report.pages.length); $('offer-soon').textContent = ''; $('offer-go').hidden = false;
  $('offer-n').textContent = `This check covered ${report.pages.length} of the ${report.more ? 'more than ' : ''}${number(of)} pages we found.`;
}
$('offer-max').textContent = OFFER_PAGES;
$('offer-go').onclick = () => {
  count('clicked'); $('offer-soon').innerHTML = `<b>Coming soon.</b> This isn’t ready yet, so there’s nothing to pay. Your click tells us someone wants it. Until then, you can keep checking ${MAX_PAGES} pages at a time for free.`;
  $('offer-soon').focus(); $('offer-go').hidden = true;
};
new IntersectionObserver(([x]) => x.isIntersecting && count('seen'), { threshold: 0.5 }).observe($('offer-go'));

// ---- contact form ----
let helloAt = 0;
$('hello-open').onclick = () => { const open = $('hello').hidden; $('hello').hidden = !open; $('hello-open').setAttribute('aria-expanded', open); if (open) { helloAt = Date.now(); $('hello-done').textContent = ''; $('about').focus({ preventScroll: true }); $('h-hello').scrollIntoView(); } };
$('hello').onsubmit = async (e) => {
  e.preventDefault(); const form = $('hello'), btn = form.querySelector('.go'), val = (id) => $(id).value.trim(), about = form.querySelector('[name=about]:checked')?.value;
  if (btn.disabled) return;
  const wrong = [
    ['about', !about && 'Pick the one that fits best.', form.querySelector('[name=about]')],
    ['message', !val('message') && 'Write your message here first.'],
    ['email', val('email') && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(val('email')) && 'That doesn’t look like a full email address. Check it, or leave this empty.'],
  ].filter(([id, why]) => { $(id + '-err').textContent = why || ''; if (id !== 'about') $(id).setAttribute('aria-invalid', !!why); return why; });
  $('hello-err').textContent = ''; if (wrong.length) return (wrong[0][2] || $(wrong[0][0])).focus();
  btn.disabled = true; btn.textContent = 'Sending…';
  let code; try {
    const r = await fetch('/api/hello', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ about, message: val('message'), website: val('website'), name: val('name'), email: val('email'), company: $('company').value, took: Date.now() - helloAt }) });
    code = r.ok && (await r.json()).ok ? 'ok' : (await r.json()).error;
  } catch { code = 'offline'; }
  btn.disabled = false; btn.textContent = 'Send message';
  if (code !== 'ok') return ($('hello-err').textContent = { busy: 'That’s a few messages in a row. Wait a minute, then press Send again.', full: 'We’ve had a lot of messages today. Please try again tomorrow.', automatic: 'That was quick enough to look automatic. Wait a few seconds, then press Send again.' }[code] || 'Your message didn’t send. It’s still here, so check your connection and press Send again.');
  const reply = val('email'); form.reset(); form.hidden = true; $('hello-open').setAttribute('aria-expanded', false);
  $('hello-done').textContent = reply ? 'Thank you! Your message is on its way to us, and we’ll reply by email if it needs an answer.' : 'Thank you! Your message is on its way to us.'; $('hello-open').textContent = 'Write another message'; $('hello-open').focus({ preventScroll: true });
};

// ---- 1. home page ----
warnOfAI('url', 'url-err');
$('ask').addEventListener('submit', async (e) => {
  e.preventDefault();
  const btn = e.submitter || $('ask').querySelector('.go'), raw = $('url').value.trim();
  const err = (m) => { $('url-err').textContent = m; $('url').setAttribute('aria-invalid', String(!!m)); if (m) $('url').focus(); };
  err('');
  if (!raw) return err('Enter your website’s address first.');
  if (insideAI(raw)) return err(insideAI(raw));
  let url; try { url = new URL(/^https?:\/\//i.test(raw) ? raw : 'https://' + raw).href; } catch { return err(REASONS.address); }
  btn.disabled = true; btn.textContent = 'Looking for pages…'; startFresh();
  try {
    let p;
    try { p = await openPage(url); } catch (x) { if (/^https?:/i.test(raw) || !/unreachable|timeout/.test(x.message)) throw x; p = await openPage(url.replace('https:', 'http:')); }
    if (notPublic(url, '', p.url)) throw new Error('private');
    home = E.normalize(p.url); store.set('sl-url', raw);
    found = [{ url: home, label: 'Home page', where: 'home', on: true }];
    const seen = new Set([E.pageKey(home)]); more = false;
    const add = (l) => { for (const x of l) { if (seen.size >= 20000) { more = true; break; } const k = E.pageKey(x.url); if (!seen.has(k)) { seen.add(k); if (found.length < LISTED) found.push(x); } } };
    add(E.findPages(p.html, p.url));
    await Promise.race([siteMap(p.url, add), sleep(15000).then(() => 'late')]).then((x) => x === 'late' && (more = true));
    total = seen.size;
    found.forEach((f, i) => (f.on = i < CLOSELY));
    $('pick-note').textContent = p.empty ? 'This site builds its pages with JavaScript, and we couldn’t load the finished version. You can still add pages by address, but they may not be checkable.'
      : found.length === 1 ? 'We only found the home page. If your site has more, add them below.'
        : `We found ${more ? 'more than ' : ''}${number(total)} pages from your menu, links and site map${total > LISTED ? `, and list the first ${LISTED} here` : ''}. Similar pages usually share the same problems, so one of each kind is enough.`;
    report = null; $('add-err').textContent = $('add-note').textContent = ''; drawPages(); step('pick'); savePages(); show('pick');
  } catch (x) { err(notPublic(url, x.message === 'private' ? 'status-401' : x.message) || reason(x.message)); }
  btn.disabled = false; btn.textContent = 'Find my pages';
});

/** Reads the site map, wherever the site keeps it, and any smaller files it is split into. */
async function siteMap(url, add) {
  const read = (u) => load(u, 'xml').then((r) => r.text, () => ''), at = (path) => new URL(path, url).href;
  let maps = [await read(at('/sitemap.xml'))];
  if (!/<loc/i.test(maps[0])) { // not in the usual place, so ask robots.txt
    const named = [...(await read(at('/robots.txt'))).matchAll(/^\s*sitemap:\s*(\S+)/gim)].map((m) => m[1]).filter((u) => { try { return new URL(u).hostname.replace(/^www\./, '') === new URL(url).hostname.replace(/^www\./, ''); } catch { return false; } });
    maps = await Promise.all((named.length ? named : [at('/sitemap_index.xml')]).slice(0, SITEMAPS).map(read));
  }
  maps.forEach((x) => add(E.sitemapPages(x, url)));
  const parts = maps.flatMap((x) => E.sitemapParts(x, url)); if (parts.length > SITEMAPS) more = true;
  (await Promise.all(parts.slice(0, SITEMAPS).map(read))).forEach((x) => add(E.sitemapPages(x, url)));
}

// ---- 2. choose pages ----
function drawPages() {
  $('pages').innerHTML = found.map((f, i) => `<li><label><input type="checkbox" data-i="${i}" ${f.on ? 'checked' : ''}><span>${i + 1}. ${esc(f.label || pretty(f.url).split('/').pop().replace(/[-_]/g, ' '))}<small>${esc(pretty(f.url))}${f.done ? ` <b>${f.done}</b>` : ''}</small></span></label></li>`).join('');
  countPages();
}
/** The first pages that haven't been checked yet, for a full check. */
const nextThree = () => found.filter((f) => !f.done).slice(0, CLOSELY);
/** One button for each set of pages a single check can hold, such as "Pages 21 to 40". */
function drawBatches() {
  const sets = MAX_PAGES <= CLOSELY && found.length > CLOSELY ? [] : Array.from({ length: Math.ceil(found.length / MAX_PAGES) }, (_, b) => [b * MAX_PAGES, Math.min((b + 1) * MAX_PAGES, found.length)]);
  const isOn = (from, to) => found.every((f, i) => !!f.on === (i >= from && i < to));
  const label = (from, to) => (sets.length < 2 ? 'Pick all' : to - from === 1 ? `Page ${to}` : `Pages ${from + 1} to ${to}`);
  const set = nextThree(), full = set.length === CLOSELY && found.length > CLOSELY, three = full && found.every((f) => !!f.on === set.includes(f));
  const html = (full ? `<button type="button" class="quiet" data-three aria-pressed="${three}">${found.some((f) => f.done) ? 'Next' : 'First'} ${CLOSELY} pages</button>` : '') + [...sets, [0, 0]].map(([from, to]) => `<button type="button" class="quiet" data-from="${from}" data-to="${to}" aria-pressed="${isOn(from, to)}">${to ? label(from, to) : 'Pick none'}</button>`).join('');
  const now = document.activeElement?.closest?.('#batches') && document.activeElement, had = now && (now.dataset.to ? `[data-to="${now.dataset.to}"]` : '[data-three]');
  $('batches').innerHTML = html; if (had) $('batches').querySelector(had)?.focus();
}
/** Brings a page into view inside the list, without moving the whole screen. */
function scrollToPage(i) { const row = $('pages').children[i]; if (row) $('pages').scrollTop += row.getBoundingClientRect().top - $('pages').getBoundingClientRect().top; }
/** Why the button won't start a check yet, if it won't. The button stays reachable, so everyone can find out. */
const blocked = () => { const n = found.filter((f) => f.on).length; return !n ? 'No pages are picked. Tick at least one above.' : n > MAX_PAGES ? `${n} pages are picked. You can check ${MAX_PAGES} at a time, so untick ${n - MAX_PAGES === 1 ? 'one' : n - MAX_PAGES} above.` : ''; };
function countPages() { drawBatches(); const n = found.filter((f) => f.on).length, stop = blocked(); $('scan').setAttribute('aria-disabled', String(!!stop)); $('kind-tip').classList.toggle('stop', !!stop); $('pick-now').textContent = found.length > CLOSELY && n === CLOSELY && found.slice(0, CLOSELY).every((f) => f.on && !f.done) ? `The first ${CLOSELY} are picked.` : ''; $('kind-tip').textContent = stop || found.length <= CLOSELY ? stop : n <= CLOSELY ? 'This will be a full check: every page is read completely, at laptop, tablet and phone size.' : 'This will be a quick overview: only the home page is read completely, so some findings on the others may be missed.'; $('scan').textContent = !n ? 'Pick at least one page' : n > MAX_PAGES ? `Pick ${MAX_PAGES} or fewer (${n} picked)` : `Check ${plural(n, 'page')}`; }
$('pages').onchange = (e) => { found[e.target.dataset.i].on = e.target.checked; countPages(); };
$('batches').onclick = (e) => { const b = e.target.closest('button'); if (!b) return; const three = 'three' in b.dataset && nextThree(); found.forEach((f, i) => (f.on = three ? three.includes(f) : i >= +b.dataset.from && i < +b.dataset.to)); drawPages(); scrollToPage(three ? found.indexOf(three[0]) : +b.dataset.from); };
// After a full check the next set is another full check, and after an overview it's another overview.
const unchecked = () => found.filter((f) => !f.done).slice(0, report && (report.asked || []).length <= CLOSELY ? CLOSELY : MAX_PAGES);
$('closer').onclick = () => { const first = (report.asked || []).slice(0, CLOSELY); found.forEach((f) => (f.on = first.some((u) => E.sameKey(f.url, u)))); drawPages(); check(true); };
document.querySelectorAll('[data-next]').forEach((b) => (b.onclick = () => { const next = unchecked(); found.forEach((f) => (f.on = next.includes(f))); drawPages(); check(true); }));
$('choose').onclick = () => history.back();
/** Forget the copies of pages opened earlier, so a new check sees the site as it is now. */
function startFresh() { got.clear(); finished.clear(); }
document.querySelectorAll('[data-recheck]').forEach((b) => (b.onclick = () => {
  const asked = (report.asked || [...report.pages, ...report.skipped].map((p) => p.url)).slice(0, MAX_PAGES); startFresh();
  asked.forEach((u) => { if (!found.some((f) => E.sameKey(f.url, u))) found.push({ url: u, label: '', where: 'you' }); });
  total = Math.max(total, found.length); found.forEach((f) => (f.on = asked.some((u) => E.sameKey(f.url, u)))); drawPages(); check(true);
}));
warnOfAI('more', 'add-err');
$('add').onsubmit = (e) => {
  e.preventDefault(); const raw = $('more').value.trim(); $('add-err').textContent = $('add-note').textContent = '';
  const inside = insideAI(raw); $('more').setAttribute('aria-invalid', String(!!inside)); if (inside) return ($('add-err').textContent = inside);
  let u; try { u = new URL(/^https?:/i.test(raw) ? raw : raw.startsWith('/') ? raw : raw.includes('.') && !raw.includes(' ') ? 'https://' + raw : '/' + raw, home); } catch {}
  if (!raw || !u) return ($('add-err').textContent = 'Enter the page’s address, such as /about.');
  if (u.hostname.replace(/^www\./, '') !== new URL(home).hostname.replace(/^www\./, '')) return ($('add-err').textContent = `That’s a different website. Add pages from ${pretty(home)}.`);
  const old = found.find((f) => E.sameKey(f.url, u.href));
  if (old) {
    const n = found.indexOf(old), tail = u.hash ? '#' : u.search ? '?' : ''; // the list keeps one entry for a page, whatever follows a # or ?
    $('add-note').textContent = `${old.on ? `That page is already picked. It’s number ${n + 1} on your list.` : `That page was already on your list, so we picked it for you. It’s number ${n + 1}.`}${tail ? ` The part after the ${tail} doesn’t make it a separate page. We check the page as it first opens.` : ''}`;
    old.on = true; $('more').value = ''; drawPages(); return scrollToPage(n);
  }
  total++; found.push({ url: E.normalize(u.href), label: '', where: 'you', on: true });
  $('add-note').textContent = `Added as number ${found.length} on your list.`;
  $('more').value = ''; drawPages(); $('pages').lastElementChild.scrollIntoView({ block: 'nearest' });
};

// ---- 3. check ----
$('scan').onclick = () => { const stop = blocked(); if (!stop) return check(false); $('kind-tip').textContent = ''; setTimeout(() => ($('kind-tip').textContent = blocked()), 50); }; // said again for anyone who presses it
// With CLOSELY pages or fewer, each one is opened with its scripts running (a full check). Otherwise only the home page is, to spare the free allowance (a quick overview).
/** A copy of the page with its styles and without its scripts, ready to measure. */
async function copyOf(p) {
  const css = new Map();
  await Promise.all([...new Set(E.styleLinks(p.html, p.url))].map(async (u) => css.set(u, await load(u, 'css').then((r) => r.text, () => null))));
  return E.buildCopy(p.html, p.url, css);
}
/** What changed since the last check. Null unless it's a fair comparison: same pages, same kind of check, same rules, and the same things measured. */
function compare(was, now) {
  if (!was?.pages || was.rules !== now.rules || !now.pages.length) return null;
  const score = (r) => scores(r.findings, r.pages.length, undefined, r.checks).all, list = (r) => r.pages.map((p) => E.pageKey(p.url)).sort().join('\n');
  const blind = (r) => Object.entries(r.checks).filter(([, c]) => /part|none/.test(c.state)).map(([id]) => id).join(), ids = (r) => r.findings.map((f) => f.id);
  if (score(was) === null || score(now) === null || list(was) !== list(now) || blind(was) !== blind(now) || was.limits.unfinished !== now.limits.unfinished || was.asked?.length !== now.asked.length) return null;
  const a = ids(was), b = ids(now); return { score: score(was), fixed: a.filter((x) => !b.includes(x)), fresh: b.filter((x) => !a.includes(x)) };
}
async function check(fromReport) {
  const earlier = report?.id && report.pages.length ? report : goodSaved()?.report; // to say what got better
  const list = found.filter((f) => f.on), pages = [], skipped = []; let unfinished = 0; const steps = list.length + 1, fresh = new Map(), marks = new Map(), me = ++run, id = Date.now(); savePages(); step('report', fromReport, id);
  show('busy'); $('bar').value = 0;
  const frame = E.makeFrame($('stage'), E.DESKTOP);
  for (const [i, f] of list.entries()) {
    if (me !== run) return frame.remove();
    $('busy-now').textContent = `Checking page ${i + 1} of ${list.length}: ${f.label || pretty(f.url)}`; marks.set(f, 'Couldn’t be checked');
    try {
      const p = await openPage(f.url, (t) => me === run && ($('busy-now').textContent = `Checking page ${i + 1} of ${list.length}: ${f.label || pretty(f.url)}.${t}`), list.length <= CLOSELY || E.sameKey(f.url, home));
      if (p.limit) marks.set(f, ''); // worth another try later
      if (p.empty) skipped.push({ url: f.url, why: p.limit ? 'This page builds itself with JavaScript, and today’s free allowance for opening those is used up. Try again tomorrow. Nothing on it was judged.' : 'This page builds itself with JavaScript, and the finished version couldn’t be loaded. Nothing on it was judged.' });
      else if (pages.some((q) => E.sameKey(q.url, p.url))) skipped.push({ url: f.url, why: 'This address leads to a page that was already checked.' }), marks.set(f, 'Checked');
      else {
        const copy = await copyOf(p), small = p.phone && (await copyOf(p.phone)), url = E.normalize(p.url); if (!p.finished) unfinished++;
        // Look for text that stays hidden without scripts, on the page as it arrives.
        let hidden; if (!p.built) { await E.fill(frame, p.raw ? (await copyOf({ ...p, html: p.raw })).html : copy.html); if (!copy.facts.missingCss) hidden = E.unseen(frame); }
        if (p.raw || p.built) await E.fill(frame, copy.html);
        pages.push(Object.assign(await E.measure(frame, { url, isHome: E.sameKey(url, home), facts: copy.facts, finished: !!p.finished, scripted: E.hasScripts(p.html), redraws: !!p.built || E.redraws(p.html), phone: small && { html: small.html, finished: p.phone.finished, apart: E.sentApart(copy.html, small.html) }, hidden }), { isHome: E.sameKey(url, home) }));
        fresh.set(url, copy.html); if (small) fresh.set('phone ' + url, small.html); marks.set(f, 'Checked');
      }
    } catch (x) { console.warn(f.url, x); skipped.push({ url: f.url, why: reason(x.message) }); }
    if (me !== run) return frame.remove();
    $('bar').value = (i + 1) / steps;
  }
  frame.remove();
  $('busy-now').textContent = 'Testing the links between your pages';
  const dead = new Map(), unsure = new Map(), links = [...new Set(pages.flatMap((p) => p.links))].filter((l) => !pages.some((p) => E.sameKey(p.url, l))), test = links.slice(0, 150); let tested = 0;
  const ours = test.filter(isOurs), theirs = test.filter((l) => !isOurs(l));
  await Promise.all(ours.map((l) => fetch(l, { method: 'HEAD' }).then((r) => { tested++; if (!r.ok) dead.set(l, r.status); }, () => { tested++; unsure.set(l, 0); })));
  // One address that surely doesn't exist shows what this site's "not found" page looks like, even when it claims to be fine.
  const probe = new URL('/no-such-page-' + Math.random().toString(36).slice(2, 10), home).href, seen = new Map(), batch = isOurs(home) ? theirs : [probe, ...theirs];
  for (let i = 0; i < batch.length && me === run; i += 15) try { const r = await fetch('/api/links', { method: 'POST', body: JSON.stringify(batch.slice(i, i + 15)) }); const d = await r.json(); if (r.ok) { tested += d.checked - (batch[i] === probe ? 1 : 0); Object.entries(d.dead).forEach(([k, v]) => dead.set(k, v)); Object.entries(d.unsure).forEach(([k, v]) => unsure.set(k, v)); Object.entries(d.seen || {}).forEach(([k, v]) => seen.set(k, v)); } } catch {}
  dead.delete(probe); unsure.delete(probe);
  const lost = seen.get(probe), start = pages.find((p) => p.isHome)?.info; if (lost) lost.own = lost.at === probe; seen.delete(probe); // sent elsewhere, such as the home page, tells us nothing
  const gone = [...seen].map(([l, info]) => [l, E.missingPage(info, lost, start)]).filter(([, says]) => says);
  const look = (l) => { const { title, h1 } = seen.get(l); return title + '\n' + h1; }, alike = (l) => gone.filter(([x]) => look(x) === look(l)).length;
  gone.forEach(([l, says]) => { if (alike(l) < 4 || alike(l) < seen.size / 2) dead.set(l, says); }); // if most pages look alike, they build themselves with scripts and we can't tell
  for (const p of pages.filter((q) => !q.isHome)) { // the same for pages that were picked: there's nothing on them to judge
    const says = E.missingPage(p.info, lost, start); if (!says || !p.settled) continue;
    pages.splice(pages.indexOf(p), 1); skipped.push({ url: p.url, why: `This page opens, but it says “${says}”, so there was nothing to check.` });
    pages.forEach((q) => q.links.forEach((l) => { if (E.sameKey(l, p.url)) dead.set(l, says); }));
  }
  if (me !== run) return;
  marks.forEach((v, f) => (f.done = v)); // only once the report is ready, so nothing is marked without results
  if (pages.length) copies.clear(); fresh.forEach((v, k) => copies.set(k, v));
  // A script file that's missing can't handle a link. One we couldn't open might.
  await E.readScripts(pages, (u) => load(u, 'js').then((r) => r.text, (x) => (/^(type|status-4(04|10))$/.test(x.message) ? '' : null))); if (me !== run) return;
  const { findings, good, checks, ideas, jumps } = E.combine(pages, home, { dead, unsure, tested, untested: links.length - tested });
  report = {
    id, rules: RULES, home, asked: list.map((f) => f.url), findings, good, checks, ideas, skipped, total: Math.max(total, found.length), more, pages: pages.map((p) => ({ url: p.url, title: p.title })),
    limits: { dark: pages.some((p) => p.dark), overImage: pages.reduce((n, p) => n + p.unsure.overImage, 0), untrusted: pages.filter((p) => !p.trusted).map((p) => p.url), embeds: pages.reduce((n, p) => n + p.embeds, 0), untested: links.length - tested, unsureLinks: [...unsure].filter(([u]) => !skipped.some((x) => E.sameKey(x.url, u))), unfinished, cut: pages.filter((p) => p.unsure.cut.length).map((p) => p.url), tablet: pages.filter((p) => p.unsure.tablet).map((p) => p.url), faint: [...new Map(pages.flatMap((p) => p.unsure.faint.map((f) => [f.text, { ...f, page: p.url }])).reverse()).values()].reverse(), focus: pages.filter((p) => p.unsure.focus).map((p) => p.url), jumps, clicks: pages.filter((p) => p.unsure.clicks).map((p) => p.url), sizes: pages.filter((p) => p.trusted && !p.exact).map((p) => p.url), overlap: pages.filter((p) => p.unsure.overlap).map((p) => p.url), motion: pages.filter((p) => p.unsure.motion).map((p) => p.url) },
  };
  report.before = compare(earlier, report);
  draw(); savePages(); saveReport();
}

// ---- 4. report ----
/** The few fixes that open the report: critical ones first, then whatever costs the most. "Your call" items are never among them. */
function topFixes() {
  const rank = (f) => (CHECKS[f.id].pri === 'critical' ? 1 : 0) + f.sev / 2, best = report.findings.filter((f) => CHECKS[f.id].pri !== 'call').sort((a, b) => rank(b) - rank(a)).slice(0, TOP);
  return report.findings.filter((f) => best.includes(f)); // in the same order as the prompt
}
function draw(chosen, ideas) {
  const { findings, pages, skipped } = report; picks = chosen || new Set(topFixes().map((f) => f.id));
  const w = saved('sl-whom'); if (w?.home === report.home) $('whom').value = w.text; else if (whomHome !== report.home) $('whom').value = ''; whomHome = report.home;
  liked = ideas || new Set(); drawIdeas(); show('report');
  const top = topFixes(), rest = findings.filter((f) => !top.includes(f)), by = (p) => rest.filter((f) => CHECKS[f.id].pri === p), few = top.length === 1 ? 'this fix' : `these ${top.length} fixes`;
  const kept = !pages.length && report.id ? goodSaved() : null, same = kept?.report.home === report.home, all = pages.length ? scores(findings, pages.length, undefined, report.checks).all : null;
  $('kept').hidden = !kept; if (kept) $('kept').querySelector('span').textContent = `Your last report${same ? '' : ` for ${pretty(kept.report.home)}`} is still here.`;
  $('h-report').textContent = !pages.length ? `We couldn’t check ${!same ? 'this site' : skipped.length === 1 ? 'this page' : 'these pages'}` : top.length ? `Start with ${few}` : findings.length ? 'Nothing you have to fix' : scores(findings, pages.length, undefined, report.checks).all === null ? 'We could only check part of this site' : report.limits.faint?.length ? `${plural(report.limits.faint.length, 'thing')} to look at yourself` : `No problems found on ${pages.length === 1 ? 'this page' : `these ${pages.length} pages`}, in what we could measure`;
  // The score comes before this heading on the page, so people who listen from here on would miss it.
  if (pages.length) $('h-report').insertAdjacentHTML('afterbegin', `<span class="sr">${all === null ? 'There’s no overall score this time.' : `Your score is ${all} out of 100, ${zone(all).name}.`} </span>`);
  const whys = pages.length ? [] : [...new Set(skipped.map((s) => s.why.replace(/ Nothing on it was judged\.$/, '')))], none = skipped.length === 1 ? 'We couldn’t read the page you picked, so nothing was checked.' : `We couldn’t read any of the ${skipped.length} pages you picked, so nothing was checked.`; // when nothing could be read, say why right away
  $('sum').innerHTML = !pages.length ? esc(`${none}${whys.length === 1 ? ' ' + whys[0] : ''}`) : `We checked ${plural(pages.length, 'page')} on ${esc(pretty(report.home))} as a laptop, a tablet and a phone.${skipped.length ? ` ${plural(skipped.length, 'page')} couldn’t be checked.` : ''}${top.length ? ` ${top.length === 1 ? 'This one matters' : 'These matter'} most, and ${top.length === 1 ? 'it’s' : 'they’re'} ticked for your <span data-word="out"></span>.${rest.length ? ' The rest is below for when you’re ready.' : ''}` : ''}`;
  $('whys').hidden = whys.length < 2; $('whys').innerHTML = whys.map((w) => `<li><b>${esc(skipped.filter((s) => s.why.startsWith(w)).slice(0, 3).map((s) => pretty(s.url)).join(', '))}</b>: ${esc(w)}</li>`).join('');
  const wide = (report.asked || pages).length > CLOSELY, rough = report.limits.unfinished > 0; // `rough`: some pages were read without their scripts
  $('kind').innerHTML = !report.id || !pages.length ? '' : !rough ? '<b>Full check.</b> We read every page completely, so this is as accurate as Second Look gets.'
    : wide ? `<b>Quick overview.</b> We read ${pages.length - report.limits.unfinished > 1 ? `${pages.length - report.limits.unfinished} of these pages` : 'only your home page'} completely and took a lighter look at the rest. For the most accurate results, check ${CLOSELY} pages at a time.`
      : `<b>Partly a full check.</b> We couldn’t read ${report.limits.unfinished === pages.length ? 'these pages' : plural(report.limits.unfinished, 'page')} completely this time, so some things may be missing. Try again later for a fuller result.`;
  $('closer').hidden = !(report.id && rough && wide && found.length); $('closer').textContent = `Check the first ${CLOSELY} more closely`;
  strengths();
  $('first').hidden = !top.length; $('first').innerHTML = top.map(item).join('');
  $('opening').classList.toggle('alone', !top.length); $('scorecard').hidden = !pages.length;
  document.querySelectorAll('.door').forEach((d) => (d.open = d.id === 'd-areas' && !top.length)); // with nothing to fix, the good news is in there
  const n = (k) => by(k).length, ideaCount = report.ideas?.offer.length || 0;
  $('d-rest').hidden = !rest.length; $('rest-n').textContent = [n('critical') && `${n('critical')} critical`, n('nice') && `${n('nice')} nice to have`, n('call') && `${n('call')} that ${n('call') === 1 ? 'is' : 'are'} your call`].filter(Boolean).join(', ') + (n('critical') ? `. After your first 3, do the critical ${n('critical') === 1 ? 'one' : 'ones'} next.` : '. Come back to these when you’re ready.');
  $('dyn-n').textContent = ideaCount ? `${plural(ideaCount, 'optional idea')} from Ziggy.` : 'You already have everything on our list.';
  const left = found.length ? unchecked().length : 0;
  $('again').hidden = found.length < 2 && !report.id; $('choose').hidden = $('or-back').hidden = found.length < 2; $('then').hidden = !report.id; // a sample report has no id and can't be run again
  const asked = (report.asked || [...pages, ...skipped]).length; document.querySelectorAll('[data-recheck]').forEach((b) => { b.hidden = !report.id; b.textContent = `Check ${asked === 1 ? 'this page' : asked > MAX_PAGES ? `the first ${MAX_PAGES} pages` : 'these pages'} again`; });
  $('more-pages').hidden = !left; document.querySelectorAll('[data-next]').forEach((b) => { b.hidden = !left; b.textContent = left === 1 ? 'Check the last page' : `Check the next ${left} pages`; });
  const of = report.total || pages.length;
  drawOffer(left, of);
  $('covered').textContent = scores(findings, pages.length || 1, undefined, report.checks).all === null ? 'There’s no overall score this time. What we did check is scored below.' : of > pages.length ? `This score covers ${pages.length} of ${report.more ? 'more than ' : 'the '}${number(of)} pages we found.` : pages.length === 1 ? 'This score covers the only page we found.' : `This score covers all ${pages.length} pages we found.`;
  const old = report.before, score = scores(findings, pages.length || 1, undefined, report.checks).all, named = (l) => l.slice(0, 3).map((id) => `“${CHECKS[id].title}”`).join(', ') + (l.length > 3 ? ` and ${l.length - 3} more` : '');
  $('since').hidden = !old; $('since').innerHTML = old ? `<b>${score === old.score ? `Still ${score}, the same as your last check.` : `${score > old.score ? 'Up' : 'Down'} from ${old.score} to ${score} since your last check.`}</b>${old.fixed.length ? ` Fixed: ${esc(named(old.fixed))}.` : ''}${old.fresh.length ? ` New: ${esc(named(old.fresh))}.` : ''}` : '';
  $('d-areas').hidden = !pages.length;
  $('areas').innerHTML = Object.entries(AREAS).map(([k, a]) => `<li id="a-${k}"><div class="who"><div><h3>${a.name}</h3><p>${a.about}</p></div>${portrait(k)}</div><div class="read"><b></b> <span></span></div><div class="meter"><i></i><em></em></div><small></small></li>`).join('') + '<li class="next" id="a-next"><h3></h3><p></p><a></a></li>';
  $('groups').innerHTML = Object.entries(PRIORITIES).map(([k, p]) => by(k).length ? `<section class="group ${k}" id="g-${k}"><header><div><h2>${p.name}</h2><p>${p.blurb}</p></div><button type="button" class="quiet" data-group="${k}"></button></header>${by(k).map(item).join('')}</section>` : '').join('');
  $('good').innerHTML = report.good.map((g) => `<li>${esc(g)}</li>`).join('') || '<li>Nothing to list yet.</li>'; $('n-good').textContent = `(${report.good.length})`;
  const L = report.limits;
  $('not').innerHTML = [
    ...(L.faint || []).slice(0, 5).map((f) => `<b>“${esc(f.text)}”</b>${pages.length > 1 ? ` on ${esc(pretty(f.page))}` : ''} is almost the same color as its background (${esc(f.colors)}), so people can’t see it. Is it hidden on purpose, or is it a mistake?`),
    L.faint?.length > 5 && `${L.faint.length - 5} more pieces of text that are almost the same color as their background.`,
    ...skipped.map((s) => `<b>${esc(pretty(s.url))}</b>: ${esc(s.why)}`),
    ...L.untrusted.map((u) => `<b>${esc(pretty(u))}</b>: some of its styling couldn’t be loaded, so colors, sizes and phone layout were left out.`),
    L.sizes?.length && `Fonts and text sizes${L.overlap?.length ? '' : ', or whether text overlaps,'} on ${esc(L.sizes.slice(0, 3).map(pretty).join(', '))}${L.sizes.length > 3 ? ` and ${L.sizes.length - 3} more` : ''}. Scripts change how ${L.sizes.length === 1 ? 'this page looks' : 'these pages look'} after ${L.sizes.length === 1 ? 'it loads' : 'they load'}, and we didn’t want to guess.${pages.length > CLOSELY ? ` Check ${CLOSELY} pages or fewer at a time to include them.` : ''}`,
    L.overlap?.length && `Whether something covers the text on ${esc(L.overlap.slice(0, 3).map(pretty).join(', '))}${L.overlap.length > 3 ? ` and ${L.overlap.length - 3} more` : ''}. It looked that way before the page finished loading, so open ${L.overlap.length === 1 ? 'it' : 'them'} on a laptop and a phone to see.`,
    L.unfinished > 0 && `${L.unfinished === pages.length ? 'Anything your pages’ scripts add or change after they load' : `On ${plural(L.unfinished, 'page')}, anything scripts add or change after the page loads`}. ${pages.length > CLOSELY ? `To include it, check ${CLOSELY} pages or fewer at a time.` : 'We couldn’t open the finished version this time.'}`,
    ...(L.unsureLinks || []).slice(0, 5).map(([u, s]) => `Your link to <b>${esc(pretty(u))}</b>: ${s === 401 || s === 403 ? `it refused us (error ${s}). Open it yourself to see if visitors can get in.` : s ? `it answered with error ${s}. Open it yourself to see if it works.` : 'it didn’t answer. Open it yourself to see if it works.'}`),
    L.unsureLinks?.length > 5 && `${L.unsureLinks.length - 5} more links that didn’t answer us normally.`,
    L.cut?.length && `Whether some text is cut off on a phone, on ${esc(L.cut.slice(0, 3).map(pretty).join(', '))}${L.cut.length > 3 ? ` and ${L.cut.length - 3} more` : ''}. Part of it is hidden by the box it’s in, which can be on purpose.`,
    L.tablet?.length && `How ${esc(L.tablet.slice(0, 3).map(pretty).join(', '))}${L.tablet.length > 3 ? ` and ${L.tablet.length - 3} more` : ''} ${L.tablet.length === 1 ? 'fits' : 'fit'} a tablet. The site shows laptops and phones different pages, so we can’t tell which one a tablet gets. Open it on a tablet to see.`,
    report.ideas && 'Movement made by scripts, such as effects that follow scrolling. We only see movement and hover effects made with styles.',
    L.motion?.length && `Whether the constant movement on ${esc(L.motion.slice(0, 3).map(pretty).join(', '))} can be paused. A script may add the button.`,
    L.focus?.length && `Whether some custom-built controls show an outline when you reach them with the Tab key, on ${esc(L.focus.slice(0, 3).map(pretty).join(', '))}${L.focus.length > 3 ? ` and ${L.focus.length - 3} more` : ''}. Try it yourself.`,
    L.jumps?.length && `Whether some links that jump to a section work, on ${esc(L.jumps.slice(0, 3).map(pretty).join(', '))}${L.jumps.length > 3 ? ` and ${L.jumps.length - 3} more` : ''}. We couldn’t find the section, but a script may add it or open something instead. Click them to be sure.`,
    L.clicks?.length && `Whether some things that look clickable work with a keyboard, on ${esc(L.clicks.slice(0, 3).map(pretty).join(', '))}${L.clicks.length > 3 ? ` and ${L.clicks.length - 3} more` : ''}. Scripts may run them, and we can’t see that. Press Tab and check that you can reach each one, then press Enter.`,
    report.checks?.contrast?.state === 'none' && !L.untrusted.length && 'Text contrast, because most of the text sits on pictures or layered backgrounds.',
    pages.length === 1 && 'Whether your pages match each other. That takes two or more pages.',
    L.overImage && `Contrast of text over pictures, gradients or layered backgrounds. ${report.findings.some((f) => f.id === 'onPhoto') ? 'The spots on photos and videos are listed under “Text sits on a photo or video”.' : 'Check it by eye.'}`,
    L.dark && 'Your site’s dark version, which people see when their device is set to dark. We checked the light one. Switch your device to dark mode and look through it yourself.',
    L.embeds && `What’s inside ${plural(L.embeds, 'embedded item')}, such as videos, maps or forms from other services.`,
    L.untested > 0 && `${plural(L.untested, 'link')} on your site ${L.untested === 1 ? 'wasn’t' : 'weren’t'} tested.`,
    'Anything that appears only after a click, such as pop-ups, menus and form errors.',
    '<b id="not-access">Some accessibility needs a person to judge</b>, such as whether image descriptions are right, whether color is the only clue, and whether the Tab key moves in a sensible order. A high Accessibility score is a good sign, but it isn’t proof that a site meets accessibility standards.',
    'Pages behind a login.',
    'Whether real people find it easy. Watching two or three people use your site will show you more than any tool.',
  ].filter(Boolean).map((t) => `<li>${t}</li>`).join('');
  $('n-not').textContent = `(${$('not').children.length})`;
  $('judge').querySelectorAll('label').forEach((l) => l.remove());
  $('judge').insertAdjacentHTML('beforeend', JUDGMENT.map((j) => `<label><input type="checkbox" value="${j.id}" ${judge.has(j.id) ? 'checked' : ''}><span>${j.label}</span></label>`).join(''));
  update();
}
function item(f) {
  const c = CHECKS[f.id], n = f.hits.filter((h) => h.snippet).length;
  const where = report.pages.length > 1 ? (f.pages.length === report.pages.length ? 'On every page checked' : f.pages.length === 1 ? `On ${pretty(f.pages[0])}` : `On ${f.pages.length} of ${report.pages.length} pages`) : '';
  return `<article class="item"><input type="checkbox" id="p-${f.id}" data-pick="${f.id}" ${picks.has(f.id) ? 'checked' : ''}><div><span class="in-it" data-word="tag"></span>
    <h3><label for="p-${f.id}">${esc(c.title)}</label></h3><p class="at"><b class="${c.pri}">${PRIORITIES[c.pri].name}</b>${where || n > 1 ? `: ${[where, n > 1 && plural(n, 'example')].filter(Boolean).join(', ').replace(/^On/, 'on')}` : ''}</p>
    <p class="say" data-say="${f.id}">${esc(c[voice])}</p>
    <details data-id="${f.id}"><summary>Why it matters, where it is and how to fix it<span class="sr">: ${esc(c.title)}</span></summary><div class="how"><p class="easy" data-easy="${f.id}"></p><p><b>Why it matters:</b> ${esc(c.why)}</p><div class="by-ai"><p><b>How to fix it:</b> ${esc(c.fix)}</p><p><b>You’ll know it’s done when:</b> ${esc(c.done)}</p></div><div class="by-hand"><p><b>How to fix it yourself:</b> ${esc(SELF[f.id])}</p><p><b>If someone else does it, tell them:</b> ${esc(c.fix)}</p></div><ul class="spots"></ul></div></details></div></article>`;
}
/** Optional ideas. They sit outside the findings, so nothing here can reach the score. */
function drawIdeas() {
  const I = report.ideas, box = $('d-dynamic'); box.hidden = !I; if (!I) return;
  $('d-have').innerHTML = I.have.length ? `<b>You already have:</b><ul class="ticks">${I.have.map((h) => `<li>${esc(h)}</li>`).join('')}</ul>` : '';
  $('d-none').hidden = !!I.offer.length;
  $('d-list').innerHTML = I.offer.map(({ id, seen }) => { const c = IDEAS[id]; return `<article class="item"><input type="checkbox" id="i-${id}" data-idea="${id}" ${liked.has(id) ? 'checked' : ''}><div><span class="in-it" data-word="tag"></span>
    <h3><label for="i-${id}">${esc(c.title)}</label></h3><p class="at">${esc(seen)}</p><p class="say" data-say="idea:${id}">${esc(c[voice])}</p>
    <details><summary>Why, when to skip it and how<span class="sr">: ${esc(c.title)}</span></summary><div class="how"><p class="easy" data-easy="idea:${id}"></p><p><b>Why you might want it:</b> ${esc(c.why)}</p><p><b>When to skip it:</b> ${esc(c.skip)}</p><p class="by-ai"><b>How to do it:</b> ${esc(c.how)}</p><p class="by-hand"><b>How to do it yourself:</b> ${esc(SELF_IDEAS[id])}</p></div></details></div></article>`; }).join('');
}
$('d-list').addEventListener('change', (e) => { const id = e.target.dataset.idea; if (!id) return; e.target.checked ? liked.add(id) : liked.delete(id); update(); tell(e.target.checked ? 'Added' : 'Removed'); });
/** One entry per distinct problem, with the pages it appears on. */
function spots(f) {
  const m = new Map();
  f.hits.forEach((h, i) => { const k = (h.snippet || '') + '|' + (h.snippet ? h.note.replace(/ \(\d+ places\)/, '') : h.note); if (!m.has(k)) m.set(k, { ...h, i, pages: [] }); const s = m.get(k); if (!s.pages.includes(h.page)) s.pages.push(h.page); if (!s.rect && h.rect) Object.assign(s, { rect: h.rect, page: h.page, i }); });
  return [...m.values()];
}
$('report').addEventListener('toggle', (e) => {
  const d = e.target; if (!d.open || !d.dataset.id || d.dataset.done) return; d.dataset.done = 1;
  const f = report.findings.find((x) => x.id === d.dataset.id), all = spots(f);
  d.querySelector('.spots').innerHTML = all.slice(0, 12).map((s) => {
    const can = s.rect && (!report.shots || report.shots[`${f.id}-${s.i}`]);
    return `<li><span class="pg">${esc(s.pages.slice(0, 4).map(pretty).join(', '))}${s.pages.length > 4 ? ` and ${s.pages.length - 4} more` : ''}${s.view === 'phone' ? ', on a phone' : s.view === 'tablet' ? ', on a tablet' : ''}</span>${s.text && !/^(img|a|button|input|select|textarea|video)$/.test(s.text) ? `<br><b>${esc(s.text)}</b>` : ''}${s.note ? `<br>${esc(s.note)}` : ''}${s.snippet ? `<code>${esc(s.snippet)}</code>` : ''}${can ? `<button type="button" class="quiet" data-show="${s.i}">${showLabel('Show me', f, s)}</button>` : ''}</li>`;
  }).join('') + (all.length > 12 ? `<li>And ${all.length - 12} more like these.</li>` : '');
}, true);
const showLabel = (word, f, h) => `${word}<span class="sr"> ${esc(CHECKS[f.id].title)}, on ${esc(pretty(h.page))}${h.text ? `, ${esc(h.text)}` : ''}</span>`;
const relabel = (btn, word) => (btn.firstChild.data = word);
$('report').addEventListener('change', (e) => { const id = e.target.dataset.pick; if (!id) return; e.target.checked ? picks.add(id) : picks.delete(id); update(); tell(e.target.checked ? 'Added' : 'Removed'); });
$('report').addEventListener('click', (e) => {
  const g = e.target.dataset.group;
  if (g) { const ids = listed(g), on = !ids.every((i) => picks.has(i)); ids.forEach((i) => { on ? picks.add(i) : picks.delete(i); $('p-' + i).checked = on; }); update(); return tell(on ? `Added ${ids.length}` : `Removed ${ids.length}`); }
  if (e.target.dataset.show !== undefined) reveal(e.target);
});
async function reveal(btn) {
  const li = btn.closest('li'), old = li.querySelector('.view'); if (old) { old.remove(); relabel(btn, 'Show me'); return; }
  document.querySelectorAll('.view').forEach((v) => { relabel(v.closest('li').querySelector('[data-show]'), 'Show me'); v.remove(); });
  relabel(btn, 'Hide');
  const id = btn.closest('details').dataset.id, h = report.findings.find((f) => f.id === id).hits[btn.dataset.show], size = h.view === 'phone' ? { ...E.PHONE, ...h.size } : h.view === 'tablet' ? E.TABLET : E.DESKTOP, k = h.view === 'phone' && copies.has('phone ' + h.page) ? 'phone ' + h.page : h.page;
  const v = document.createElement('div'); v.className = 'view'; v.setAttribute('role', 'img'); v.setAttribute('aria-label', `Part of ${pretty(h.page)} with the problem outlined`);
  if (h.view === 'phone') v.style.maxWidth = '390px'; li.append(v);
  if (report.shots) { v.innerHTML = `<img alt="" src="${report.shots[`${id}-${btn.dataset.show}`]}">`; return; }
  const scale = v.clientWidth / size.w, tall = Math.min(size.h, 460 / scale); v.style.height = tall * scale + 'px';
  if (!copies.has(k)) try { const p = await openPage(h.page, undefined, false); copies.set(k, (await copyOf((h.view === 'phone' && p.phone) || p)).html); } catch {} // the report came back after a refresh
  if (!v.isConnected) return; if (!copies.has(k)) { v.style.height = 'auto'; v.removeAttribute('role'); v.innerHTML = '<p class="help">We couldn’t open that page again just now.</p>'; return; }
  const f = E.makeFrame(v, { w: size.w, h: size.h }); f.style.transform = `scale(${scale})`;
  await E.fill(f, copies.get(k)); if (!v.isConnected) return;
  const [x, y, w, t] = h.rect, w0 = f.contentWindow; w0.scrollTo(0, Math.max(0, y + t / 2 - tall / 2));
  const m = document.createElement('i'), top = y - w0.scrollY; m.style.cssText = `left:${(x - 6) * scale}px;top:${(top - 6) * scale}px;width:${(w + 12) * scale}px;height:${(t + 12) * scale}px`; v.append(m);
}
const listed = (k) => [...document.querySelectorAll(`#g-${k} [data-pick]`)].map((i) => i.dataset.pick);
/** The part of the report that holds the first suggestions. */
const startAt = () => ($('first').hidden ? Object.keys(PRIORITIES).map((k) => 'g-' + k).find($) : 'h-report');
function update() {
  wording(); track(); easy(); saveReport();
  document.querySelectorAll('[data-group]').forEach((b) => { const ids = listed(b.dataset.group); b.innerHTML = `${ids.every((i) => picks.has(i)) ? 'Untick these' : 'Tick all of these'}<span class="sr">: ${PRIORITIES[b.dataset.group].name}</span>`; });
  const old = $('out').value; $('out').value = hand ? writeList() : writePrompt(); $('copy').disabled = $('copy-top').disabled = !picks.size && !judge.size && !liked.size;
  $('count').textContent = `${plural(picks.size, 'fix', 'fixes')}${liked.size ? ` and ${plural(liked.size, 'idea')}` : ''} ${word('on')}`;
  if (old !== $('out').value) copySaid(old && old === copiedText ? `${word('Out')} has changed, so copy it again.` : '');
  // The same fixes, in the same order and with the same numbers, as in the prompt text.
  const mine = report.findings.filter((f) => picks.has(f.id)), first = startAt();
  const ideas = (report.ideas?.offer || []).filter((i) => liked.has(i.id));
  $('fix-head').textContent = `${ideas.length ? 'Fixes and ideas' : 'Fixes'} you picked (${mine.length + ideas.length})`;
  $('fix-list').innerHTML = mine.map((f) => `<li><span>${esc(CHECKS[f.id].title)}</span><button type="button" data-drop="${f.id}" aria-label="Remove: ${esc(CHECKS[f.id].title)}">Remove</button></li>`).join('')
    + ideas.map(({ id }) => `<li><span>${esc(IDEAS[id].title)} <small>Idea</small></span><button type="button" data-drop="idea:${id}" aria-label="Remove: ${esc(IDEAS[id].title)}">Remove</button></li>`).join('');
  $('fix-many').hidden = mine.length <= MANY; $('fix-none').hidden = !!(mine.length + ideas.length);
  $('fix-none').innerHTML = first ? `No fixes yet. Tick a suggestion and it appears here and ${word('on')}. <a href="#${first}">Go to the suggestions</a>` : report.pages.length ? `This check found nothing to fix, so your ${word('out')} only has the questions below.` : `We couldn’t read ${$('kept').hidden ? 'your site' : 'anything this time'}, so there are no fixes to list. ${word('Out')} only has the questions below.`;
}
let copiedText = '', quiet;
/** A short message by the count at the bottom, read aloud by screen readers. */
function tell(message) { clearTimeout(quiet); $('added').innerHTML = `${message}<span class="sr">. ${$('count').textContent}</span>`; quiet = setTimeout(() => ($('added').textContent = ''), 4000); }
$('fix-list').onclick = (e) => {
  const id = e.target.dataset.drop; if (!id) return;
  const at = [...$('fix-list').children].indexOf(e.target.closest('li')); if (id.startsWith('idea:')) { liked.delete(id.slice(5)); $('i-' + id.slice(5)).checked = false; } else { picks.delete(id); $('p-' + id).checked = false; } update(); tell('Removed');
  ($('fix-list').querySelectorAll('button')[at] || $('fix-list').querySelector('li:last-child button') || $('fix-head')).focus();
};
// The bar at the bottom leads to the prompt, so it steps aside once the prompt is on screen.
new IntersectionObserver(([x]) => $('dock').classList.toggle('away', x.isIntersecting), { rootMargin: '0px 0px -35% 0px' }).observe($('prompt'));
/** Fills in the health tracker: today's score, and where the ticked fixes would take it. */
function track() {
  const { findings, pages } = report; if (!pages.length) return;
  const now = scores(findings, pages.length, undefined, report.checks), then = scores(findings, pages.length, picks, report.checks), z = now.all === null ? { id: 'unscored', name: 'No score' } : zone(now.all);
  $('dial').className = 'dial ' + z.id; $('dial').style.setProperty('--n', now.all ?? 0); $('dial').style.setProperty('--t', then.all ?? 0);
  $('dial-n').textContent = now.all ?? '–'; $('dial').querySelector('.sr').hidden = now.all === null; $('dial-z').textContent = z.name;
  $('dial-then').textContent = now.all === null ? 'Too much couldn’t be checked to give an overall score.' : '';
  if (then.all > now.all) $('dial-then').innerHTML = `Your picked fixes would take it <span class="sr">from ${now.all} </span>to ${then.all}.`;
  for (const [k, a] of Object.entries(AREAS)) {
    const li = $('a-' + k); li.querySelector('.meter').hidden = now[k] === null;
    if (now[k] === null) { const found = findings.filter((f) => a.checks.includes(f.id)).length, some = k === 'match' && pages.length > 1 && (found || report.checks?.navChanges?.state === 'ran'); li.className = 'unknown'; li.querySelector('.read span').textContent = some ? 'No score' : 'Not checked'; li.querySelector('small').textContent = some ? `${found ? `${plural(found, 'thing')} to look at below. We` : 'We compared your menus, but we'} couldn’t compare everything, so this isn’t part of your score.` : `${k === 'match' && pages.length < 2 ? 'Check two or more pages to compare them.' : k === 'match' && !report.limits.untrusted.length ? 'These pages had no shared menu or headings to compare.' : 'We couldn’t load enough of the page to judge this.'} It isn’t part of your score.`; continue; }
    const zn = zone(now[k]), mine = findings.filter((f) => a.checks.includes(f.id)), costs = mine.filter((f) => CHECKS[f.id].pri !== 'call').length;
    li.className = zn.id + (zn.id === 'healthy' ? '' : ' worried'); li.querySelector('b').textContent = now[k]; li.querySelector('.read span').textContent = zn.name;
    li.querySelector('i').style.left = now[k] + '%'; const g = li.querySelector('em'); g.hidden = then[k] <= now[k]; g.style.left = then[k] + '%';
    li.querySelector('small').textContent = then[k] > now[k] ? `${then[k]} with your picked fixes` : costs ? plural(costs, 'thing') + ' to improve' : 'Nothing to fix in what was measured';
    if (k === 'access' && now[k] === 100) li.querySelector('small').insertAdjacentHTML('beforeend', '. <a href="#not-access">See what needs a person</a>');
  }
  if (Object.keys(AREAS).every((k) => now[k] === null)) { $('a-next').hidden = true; return; }
  const [low, area] = Object.entries(AREAS).filter(([k]) => now[k] !== null).reduce((m, e) => (now[e[0]] < now[m[0]] ? e : m)), first = startAt(), next = $('a-next');
  next.querySelector('h3').textContent = now[low] < 80 ? `Start with ${area.name.toLowerCase()}` : now.all === null ? 'Look at what’s missing' : 'In good shape';
  next.querySelector('p').textContent = now[low] < 80 ? 'It’s your lowest score, so it has the most room to improve.' : now.all === null ? 'What we could check is healthy, but important parts weren’t checked.' : 'Every area we checked is in the healthy zone. What’s left is polish.';
  const gaps = now.all === null && now[low] >= 80;
  next.querySelector('a').href = gaps ? '#h-not' : first ? '#' + first : '#prompt'; next.querySelector('a').textContent = gaps ? 'See what wasn’t checked' : first ? 'See what to fix' : word('see');
  if (report.limits.faint?.length && !findings.some((f) => CHECKS[f.id].pri !== 'call')) {
    next.querySelector('h3').textContent = 'Some words are nearly invisible'; next.querySelector('p').textContent = 'They’re almost the same color as their background. Only you know if they’re hidden on purpose.';
    next.querySelector('a').href = '#h-not'; next.querySelector('a').textContent = 'See which words';
  }
  cheer();
}
/** When there's nothing anyone has to fix, the crew celebrates in place of the dark bar. It says so if part of the check was missing. */
function cheer() {
  const { findings, pages, skipped, limits: L } = report, li = $('a-next'); if (!pages.length || !li) return;
  const now = scores(findings, pages.length, undefined, report.checks), calls = findings.length;
  if (now.all === null || L.faint?.length || findings.some((f) => CHECKS[f.id].pri !== 'call')) return;
  const one = pages.length === 1, who = one ? 'This page' : `These ${pages.length} pages`, missed = Object.entries(AREAS).filter(([k]) => now[k] === null && !(k === 'match' && one)).map(([, a]) => `“${a.name}”`);
  const gaps = [missed.length && `We couldn’t fully check ${missed.length > 1 ? missed.slice(0, -1).join(', ') + ' or ' + missed.at(-1) : missed[0]}.`, skipped.length && `${plural(skipped.length, 'page')} couldn’t be opened.`, L.unfinished > 0 && `We couldn’t read ${L.unfinished === pages.length ? (one ? 'it' : 'them') : plural(L.unfinished, 'page')} completely, so something may be missing.`].filter(Boolean);
  const say = CHEER[calls ? 'calls' : 'clear'][voice];
  if (!li.classList.contains('cheer')) {
    li.classList.add('cheer'); li.insertAdjacentHTML('afterbegin', `<div class="squad" aria-hidden="true">${Object.keys(AREAS).map((k) => `<span${now[k] === null ? ' class="unknown"' : ''}>${portrait(k)}</span>`).join('')}</div>`);
    new IntersectionObserver(([x], o) => { if (x.isIntersecting) { li.classList.add('hop'); o.disconnect(); } }, { threshold: 0.6 }).observe(li);
  }
  li.querySelector('h3').textContent = calls ? 'Nothing you have to fix!' : gaps.length ? 'Nothing to fix in what we checked!' : 'Nothing to fix!';
  li.querySelector('p').textContent = [say[0].replace('{who}', who).replace('{passed}', one ? 'passes' : 'pass'), ...gaps, (hand && !calls ? 'Next, look at what software can’t judge, such as whether your main message is clear. Those questions are on your to-do list.' : say[1]).replace('{left}', calls === 1 ? 'There’s one suggestion' : `There are ${calls} suggestions`)].join(' ');
  li.querySelector('a').href = calls ? '#g-call' : '#prompt'; li.querySelector('a').textContent = calls ? 'See what’s optional' : word('see');
}
// Who the site is for, in the person's own words. It's kept with the site's address, so another site starts empty.
let whomHome = '';
$('whom').oninput = () => { if (report.id) store.set('sl-whom', JSON.stringify({ home: report.home, text: $('whom').value })); update(); };
$('judge').onchange = (e) => { e.target.checked ? judge.add(e.target.value) : judge.delete(e.target.value); update(); };

const copySaid = (t) => ($('copied').textContent = $('copied-top').textContent = t);
async function copyOut(said) { try { await navigator.clipboard.writeText($('out').value); copiedText = $('out').value; const left = report.findings.filter((f) => CHECKS[f.id].pri === 'critical' && !picks.has(f.id)).length; copySaid(''); $(said).textContent = `Copied. ${hand ? 'Paste it into your notes or an email, work through it' : 'Paste it into your AI, make the changes'}, then come back and check again.${left ? ` ${left === 1 ? '1 more critical fix is' : `${left} more critical fixes are`} waiting, and we’ll pick the next ones for you then.` : ''}`; } catch { $('out').focus(); $('out').select(); $('copied').textContent = 'Your browser blocked copying. The text is selected, so copy it by hand.'; }}
$('copy').onclick = () => copyOut('copied'); $('copy-top').onclick = () => copyOut('copied-top'); // the second one is for phones, where the first is far down

function writePrompt() {
  const chosen = report.findings.filter((f) => picks.has(f.id)), asks = JUDGMENT.filter((j) => judge.has(j.id)), ideas = (report.ideas?.offer || []).filter((i) => liked.has(i.id)), whom = $('whom').value.trim().replace(/\s+/g, ' ');
  if (!chosen.length && !asks.length && !ideas.length) return 'Tick at least one suggestion above, and your prompt will appear here.';
  const out = [`I'm improving my website, ${report.home}. ${chosen.length ? `A UX check of ${plural(report.pages.length, 'page')} found ${chosen.length === 1 ? 'the problem below. Please fix it' : 'the problems below. Please fix them, starting at the top'}.` : ideas.length ? 'Please help me make it feel more dynamic.' : 'Please review it for me.'}`,
    ...(whom ? ['', `Who my site is for: ${whom}`, 'Keep these people in mind when you suggest wording, design or anything else.'] : []), '',
    'How to work:', ...(chosen.length || ideas.length ? ['- First, keep a copy of my site as it is now, somewhere you won’t change it, and tell me how to go back to it. If you can’t make one, tell me how, and wait until I say it’s done.'] : []),
    '- If you can’t see or edit my site’s code, tell me which files or pages to paste first.',
    '- Keep my design, brand colors, wording and features the same except where a fix' + (ideas.length ? ' or idea' : '') + ' needs a change.',
    '- When a problem appears on many pages, fix it once in the shared code (template, component or stylesheet).',
    '- Open and look at each page below yourself first, at laptop, tablet and phone size. If you can’t open them, ask me for screenshots.',
    '- Before changing anything, confirm that each problem is really there, because you can see things an automated check can’t. If it’s already handled or isn’t really a problem, leave it alone and tell me why.',
    '- If a fix needs a decision or facts from me, such as real wording or a real link, ask. Don’t make it up.'];
  let n = 0;
  for (const [k, p] of Object.entries(PRIORITIES)) {
    const g = chosen.filter((f) => CHECKS[f.id].pri === k); if (!g.length) continue;
    out.push('', `## ${p.name}`);
    for (const f of g) {
      const c = CHECKS[f.id], s = spots(f); n++;
      out.push('', `${n}. ${c.title}`, `Why: ${c.why}`, `Fix: ${c.fix}`, `Done when: ${c.done}`, 'Where:');
      s.slice(0, 8).forEach((x) => out.push(`- ${x.pages.length === report.pages.length && x.pages.length > 1 ? 'every page checked' : x.pages.slice(0, 5).map((u) => new URL(u).pathname).join(', ') + (x.pages.length > 5 ? ` and ${x.pages.length - 5} more` : '')}${x.note ? `: ${x.note}` : ''}${x.snippet ? `\n  ${x.snippet}` : ''}`));
      if (s.length > 8) out.push(`- and ${s.length - 8} more like these, so search the whole site for the same pattern`);
    }
  }
  if (ideas.length) {
    out.push('', '## Ideas to make it more dynamic', 'These are optional style ideas, not problems. First look at my site’s style, then adapt each one to match it, using my colors and fonts. Keep movement small and quick, turn it off for people whose device asks for reduced motion, and never hide content until a script runs. If an idea doesn’t suit my site, tell me why and skip it.');
    ideas.forEach(({ id, seen }) => { const c = IDEAS[id]; n++; out.push('', `${n}. ${c.title}`, `Why: ${c.why}`, `How: ${c.how}`, `Skip it if it doesn’t fit: ${c.skip}`, `What the check saw: ${seen}`); });
  }
  if (chosen.length || asks.length) out.push('', '## What the check may have missed',
    `It catches many common problems, but not everything.${report.limits.unfinished > 0 ? ' It also couldn’t read some of these pages completely, so look at them with extra care.' : ''} Look over each page as a first-time visitor would and tell me about anything obvious that isn’t listed above, especially things that cover or run into each other${judge.has('message') ? '' : ', and a main message that doesn’t say what this is or who it’s for'}. Say which page and what size you saw it at. Don’t change these yet. Let me choose.`,
    'Pages to look at:', ...report.pages.map((p) => `- ${p.url}`));
  if (asks.length) out.push('', '## Also review', 'These need your judgment. Don’t change anything yet. Tell me what you see, why it matters and what you suggest, and let me choose.', ...asks.map((a) => `- ${a.ask}`));
  if (chosen.length || ideas.length) out.push('', 'When you finish, show me what changed. For each numbered item, say where it is and what it was before and after. List anything you skipped and why, and anything you couldn’t check. Then tell me what to check myself on a phone and with the Tab key.');
  return out.join('\n');
}

/** The same picks as a list for a person: what to do in plain words, then the exact details for anyone who works on the code. */
function writeList() {
  const chosen = report.findings.filter((f) => picks.has(f.id)), looks = JUDGMENT.filter((j) => judge.has(j.id)), ideas = (report.ideas?.offer || []).filter((i) => liked.has(i.id));
  if (!chosen.length && !looks.length && !ideas.length) return 'Tick at least one suggestion above, and your to-do list will appear here.';
  const out = [`To-do list for ${report.home}`, `From a Second Look check of ${plural(report.pages.length, 'page')}.`];
  if (chosen.length || ideas.length) out.push('', 'Before you start, save a copy of your site, or of each page you’ll change, so you can go back if something goes wrong.');
  let n = 0;
  if (chosen.length) out.push('', 'FIXES, MOST IMPORTANT FIRST');
  for (const f of chosen) {
    const c = CHECKS[f.id], s = spots(f); n++;
    out.push('', `[ ] ${n}. ${c.title}`, `Priority: ${PRIORITIES[c.pri].name}`, `Why: ${c.why}`, `What to do: ${SELF[f.id]}`, 'Where:');
    s.slice(0, 8).forEach((x) => out.push(`- ${[(x.pages.length === report.pages.length && x.pages.length > 1 ? 'Every page checked' : x.pages.slice(0, 5).map(pretty).join(', ') + (x.pages.length > 5 ? ` and ${x.pages.length - 5} more` : '')) + (x.view === 'phone' ? ', on a phone' : x.view === 'tablet' ? ', on a tablet' : ''), thing(x), x.note].filter(Boolean).join(': ')}`));
    if (s.length > 8) out.push(`- And ${s.length - 8} more like these.`);
  }
  if (ideas.length) out.push('', 'OPTIONAL IDEAS', ...ideas.flatMap(({ id }) => ['', `[ ] ${++n}. ${IDEAS[id].title}`, `Why: ${IDEAS[id].why}`, `What to do: ${SELF_IDEAS[id]}`]));
  if (looks.length) out.push('', 'QUESTIONS TO ASK YOURSELF', 'Software can’t judge these. Ask a friend who hasn’t seen your site, too.', ...looks.map((j) => `[ ] ${j.label}`));
  if (chosen.length) out.push('', 'IF SOMEONE ELSE WORKS ON YOUR SITE, SEND THEM THIS TOO', ...chosen.map((f, i) => `${i + 1}. ${CHECKS[f.id].title}: ${CHECKS[f.id].fix}`));
  out.push('', 'When your changes are online, run Second Look again to see if your score went up.');
  return out.join('\n');
}
/** What a person would look for on the page: its words, or a picture's file name. */
function thing(x) {
  if (x.text && !/^(img|a|button|input|select|textarea|video)$/.test(x.text)) return `“${x.text}”`;
  if (!/^<img/.test(x.snippet || '')) return '';
  const file = x.snippet.match(/\ssrc="(?!data:)([^"?#]+)/)?.[1].split('/').pop(); return file ? `the picture ${file}` : 'a picture';
}

const areas = Object.entries(AREAS);
$('n-areas').textContent = ['zero', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine'][areas.length] || areas.length;
$('crew').innerHTML = areas.map(([k, a]) => `<li class="c-${k}">${portrait(k)}<div><h3>${a.name}</h3><p><b>${a.who}</b> ${a.job[0].toLowerCase() + a.job.slice(1)}</p></div></li>`).join('');
$('huddle').innerHTML = areas.map(([k]) => portrait(k)).join('');
$('door-crew').innerHTML = areas.map(([k]) => portrait(k)).join('');
$('busy-crew').innerHTML = [...areas.map(([k]) => k), 'ideas'].map(portrait).join('');
document.querySelectorAll('[data-guide]').forEach((x) => (x.innerHTML = portrait('ideas')));
// The sample report on the front page. The overall score is the average of these, as in a real one.
const SAMPLE = { access: 58, phone: 74, nav: 82, content: 80, match: 90, trust: 90 };
$('s-areas').innerHTML = areas.map(([k, a]) => `<li class="${zone(SAMPLE[k]).id}">${portrait(k)}<span>${a.name}</span><b>${SAMPLE[k]}</b></li>`).join('');
$('s-why').textContent = CHECKS.contrast.coach;
$('sample-report').setAttribute('aria-label', `Example report. Overall score 79 out of 100, needs care. ${areas.map(([k, a]) => `${a.name} ${SAMPLE[k]}`).join(', ')}. Below the scores are one suggested fix, for text that’s too faint, and the start of the prompt.`);
$('guide-job').innerHTML = `<b>${GUIDE.name}</b> ${GUIDE.job}`;
$('n-checks').textContent = Object.keys(CHECKS).length;
$('full').querySelector('h2').textContent = `See all ${Object.keys(CHECKS).length} things we look for`;
$('lists').innerHTML = areas.map(([k, a]) => `<section class="c-${k}"><header>${portrait(k)}<h3>${a.name}</h3></header><ul>${a.checks.map((id) => `<li>${CHECKS[id].title}</li>`).join('')}</ul></section>`).join('')
  + `<section class="c-ideas"><header>${portrait('ideas')}<h3>${GUIDE.title}</h3></header><p>Optional ideas. Skipping them won’t lower your score:</p><ul>${Object.values(IDEAS).map((c) => `<li>${c.title}</li>`).join('')}</ul></section>`;
voices(); sample(); $('url').value = store.get('sl-url') || '';
// Used by the tests and by the saved-results preview.
window.secondLook = { get report() { return report; }, open(r) { report = r; home = r.home; draw(); }, start() { show('start'); } };
resume(arrived);
