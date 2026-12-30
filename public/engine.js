// Loads a copy of a page (scripts removed) in a hidden frame at desktop and phone width,
// then measures it. Nothing from the checked site ever runs here.
import { CHECKS } from './checks.js';
import { motion, hiddenText } from './motion.js';
import { pickIdeas } from './ideas.js';
import { overlaps, pictures, strays } from './overlap.js';

export const DESKTOP = { w: 1366, h: 768 };
export const PHONE = { w: 390, h: 760 };
export const TABLET = { w: 820, h: 1106 }; // an iPad held upright
const SKIP_FILES = /\.(pdf|jpe?g|png|gif|webp|avif|svg|ico|mp4|webm|mov|mp3|wav|zip|docx?|xlsx?|pptx?|css|js|json|xml|txt|ics|vcf|woff2?)$/i;

export function normalize(url) {
  const u = new URL(url);
  u.hash = ''; u.search = '';
  u.pathname = u.pathname.replace(/\/(index|default)\.(html?|php)$/i, '/');
  return u.href;
}
const key = (url) => { const u = new URL(normalize(url)); return u.hostname.replace(/^www\./, '') + (u.pathname.replace(/\/+$/, '') || '/'); };
export const pageKey = key;
export const sameKey = (a, b) => key(a) === key(b);
const sameSite = (a, b) => new URL(a).hostname.replace(/^www\./, '') === new URL(b).hostname.replace(/^www\./, '');
/** Did the site send a phone a page of its own? Small differences, such as a date or a security code, don't count. */
export function sentApart(laptop, phone) {
  const [a, b] = [laptop, phone].map((h) => { const d = parse(h); return { n: d.querySelectorAll('body *').length, vp: d.querySelector('meta[name="viewport" i]')?.content || '', cls: d.body.className }; });
  return a.vp !== b.vp || a.cls !== b.cls || Math.abs(a.n - b.n) > Math.max(a.n, b.n) * 0.05;
}
const parse = (html) => new DOMParser().parseFromString(html, 'text/html');
const clean = (s) => (s || '').replace(/\s+/g, ' ').trim();
const cut = (s, n = 70) => (s.length > n ? s.slice(0, n - 1).trimEnd() + '…' : s);

function resolver(doc, pageUrl) {
  let base = pageUrl;
  try { base = new URL(doc.querySelector('base[href]')?.getAttribute('href') || '', pageUrl).href; } catch {}
  return (href) => { try { return new URL(href, base).href; } catch { return null; } };
}

/** Pages this page links to, menu links first. */
export function findPages(html, pageUrl) {
  const doc = parse(html), abs = resolver(doc, pageUrl), seen = new Map();
  const take = (sel, where) => doc.querySelectorAll(sel).forEach((a) => {
    const href = abs(a.getAttribute('href'));
    if (!href || !/^https?:/.test(href) || !sameSite(href, pageUrl) || SKIP_FILES.test(new URL(href).pathname)) return;
    const k = key(href);
    if (!seen.has(k)) seen.set(k, { url: normalize(href), label: cut(clean(a.textContent) || a.getAttribute('aria-label') || a.querySelector('img')?.alt || '', 60), where });
  });
  take('nav a[href], header a[href]', 'menu');
  take('footer a[href]', 'footer');
  take('a[href]', 'page');
  return [...seen.values()];
}
/** Bigger sites split their site map into several files. Lists those files, the one for pages first. */
export function sitemapParts(xml, pageUrl) {
  const doc = new DOMParser().parseFromString(xml, 'text/xml'), rank = (u) => (/page/i.test(u) ? 0 : /tag|categor|author|archive|image|video/i.test(u) ? 2 : 1);
  return [...doc.querySelectorAll('sitemap > loc')].map((n) => clean(n.textContent)).filter((u) => { try { return sameSite(u, pageUrl) && !/\.gz$/i.test(u); } catch { return false; } }).sort((a, b) => rank(a) - rank(b));
}
export function sitemapPages(xml, pageUrl) {
  const doc = new DOMParser().parseFromString(xml, 'text/xml');
  return [...doc.querySelectorAll('url > loc')].map((n) => clean(n.textContent))
    .filter((u) => { try { return sameSite(u, pageUrl) && !SKIP_FILES.test(new URL(u).pathname); } catch { return false; } })
    .map((url) => ({ url: normalize(url), label: '', where: 'sitemap' }));
}

/** Does the page run scripts of its own that could add or change content? Visitor counters don't count. */
export const hasScripts = (html) => [...parse(html).querySelectorAll('script')].some((x) => /^(module|text\/javascript|application\/javascript|)$/i.test(x.type) && !/googletagmanager|google-analytics|gtag\(|plausible|cloudflareinsights|clarity\.ms/.test(x.src || x.textContent));

/** True when the page arrives nearly empty and builds itself with JavaScript. */
/** Does a script draw this page again in the visitor's browser, or bring its fonts? Then the page as it arrives can have other fonts and text sizes than the one people see. */
export const redraws = (html) => /<[^>]+\s(data-framer-|data-reactroot|data-server-rendered|data-hk=|data-wf-page-hydrate|ng-version=)|id="__(next|nuxt|gatsby)"|__NEXT_DATA__|__NUXT__|self\.__next_f|__remixContext|__sveltekit|<astro-island|thunderbolt|WebFont\.load|Typekit\.load|webfont\.js|use\.typekit\.net\/\w+\.js/i.test(html);

export function needsScripts(html) {
  const doc = parse(html);
  const scripts = doc.querySelectorAll('script[src], script[type=module]').length;
  doc.querySelectorAll('script,style,noscript,template,svg').forEach((n) => n.remove());
  const words = clean(doc.body?.textContent).length;
  const shell = doc.querySelector('#root:empty, #app:empty, #__next:empty, #__nuxt:empty, app-root:empty');
  return scripts > 0 && (words < 200 || !!shell && words < 600);
}

// Some sites load styles as a "preload" that a script later switches on. Count those as styles too.
const STYLES = 'link[rel~="stylesheet" i][href], link[rel~="preload" i][as="style" i][href]';
export function styleLinks(html, pageUrl) {
  const doc = parse(html), abs = resolver(doc, pageUrl);
  return [...doc.querySelectorAll(STYLES)].map((l) => abs(l.getAttribute('href'))).filter(Boolean);
}
// Keyboard focus is acted out with a class, because really focusing the copy would steal focus from the person using this tool.
const actFocus = (css) => css.replace(/(?<!\\):focus-within\b/g, ':is(.sl-focus,:has(.sl-focus))').replace(/(?<!\\):focus(-visible)?(?![\w-])/g, '.sl-focus').replace(/(?<!\\|\((?:any-)?hover):hover(?![\w-])/g, ':is(:hover,.sl-hover)'); // pointing is acted out the same way
const fixCssUrls = (css, from) => css.replace(/url\(\s*(['"]?)(?!data:|#|https?:|blob:)([^'")]+)\1\s*\)/gi, (m, q, u) => { try { return `url("${new URL(u, from).href}")`; } catch { return m; } });

// These only bring in lettering or icons, so losing one doesn't change colors, sizes or layout.
const FONT_CSS = /^https?:\/\/(fonts\.(googleapis|bunny)\.|use\.typekit\.|p\.typekit\.|use\.fontawesome\.|kit\.fontawesome\.)|font-?awesome|\bicons?(\.min)?\.css/i;
// Handlers that only count visits or stop a click from spreading don't make something a button.
const IDLE = /\b(event|e)\.(stopPropagation|preventDefault)\(\)|\b(gtag|ga|fbq|_paq\.push|_gaq\.push|dataLayer\.push|track\w*)\s*\([^;]*\)|\breturn\s*(true|false)?\b|[\s;]/gi;
/** Whether the page's own code makes this element react to a click: 'keys' if it also listens to the keyboard, 'mouse' if not. */
function clickable(el) {
  const names = [...el.attributes].filter((a) => /^(on(click|mousedown|mouseup|pointerdown|pointerup|touchstart|touchend)$|(@|x-on:|v-on:|wire:)click(?!.*\.(outside|away))|ng-click$)/i.test(a.name) && (!a.name.startsWith('on') || a.value.replace(IDLE, '')));
  return names.length ? ([...el.attributes].some((a) => /key(down|up|press)/i.test(a.name)) ? 'keys' : 'mouse') : '';
}
/** How wide a 390px phone lays the page out, going by its viewport setting. Without one, phones pretend to be a laptop. */
export function phoneWidth(setting) {
  const get = (k) => new RegExp(`(?:^|[\\s,;])${k}\\s*=\\s*([^\\s,;]+)`, 'i').exec(setting)?.[1].toLowerCase(), w = get('width'), scale = parseFloat(get('initial-scale'));
  const width = w === 'device-width' ? PHONE.w : parseFloat(w) > 0 ? parseFloat(w) : null, zoomed = scale > 0 ? PHONE.w / scale : null;
  return Math.round(width && zoomed ? Math.max(width, zoomed) : width || zoomed || 980);
}

/** Builds a safe, script-free copy of the page. `css` maps stylesheet address to its text (or null if it failed). */
/** Many sites have a dark version for people whose device is set to dark. Measure the light one for everyone, so the same page always gets the same result. */
const lightOnly = (t) => t.replace(/\(\s*prefers-color-scheme\s*:\s*dark\s*\)/gi, '(max-width:0px)').replace(/\(\s*prefers-color-scheme\s*:\s*(light|no-preference)\s*\)/gi, '(min-width:0px)').replace(/(color-scheme\s*:\s*)(?:light\s+dark|dark\s+light)/gi, '$1light');
const DARK = /prefers-color-scheme\s*:\s*dark/i;
/** Section names a script mentions. */
const mentioned = (code) => [...code.matchAll(/["'`=]#([\w-]+)/g)].map((m) => m[1]);
export function buildCopy(html, pageUrl, css) {
  const doc = parse(html), abs = resolver(doc, pageUrl);
  const facts = {
    autoplay: [], embeds: doc.querySelectorAll('iframe').length, missingCss: 0, effects: /scrollreveal|scrolltrigger|gsap|framer-motion|lottie|data-aos|wow\.min\.js/i.test(html),
    // Section names that the page's own scripts mention, as in querySelector('a[href="#start"]') or location.hash === '#start'.
    handled: new Set([...doc.querySelectorAll('script:not([src])')].flatMap((x) => mentioned(x.textContent))),
    // The site's own script files, read later and only if a jump link seems lost. Well-known libraries never name a page's sections.
    scripts: [...new Set([...doc.querySelectorAll('script[src]')].map((x) => abs(x.getAttribute('src'))).filter((u) => u && /^https?:/.test(u) && sameSite(u, pageUrl) && !/jquery|wp-includes|polyfill|bootstrap/i.test(u)))],
    // Styles added by JavaScript are lost when a page is saved as HTML.
    lostStyles: [...doc.querySelectorAll('style[data-styled], style[data-emotion], style[data-jss]')].some((s) => !clean(s.textContent)),
  };
  // Browsers print nothing for these, and they could run code or leave the page.
  doc.querySelectorAll(STYLES).forEach((l) => { l.rel = 'stylesheet'; if (l.hasAttribute('onload')) l.dataset.slLate = '1'; });
  doc.querySelectorAll('script, noscript, meta[http-equiv], link[rel*="pre" i], link[rel*="import" i], object, embed').forEach((n) => n.remove());
  doc.querySelectorAll('iframe').forEach((f) => {
    const d = doc.createElement('div');
    for (const a of ['class', 'id', 'style']) if (f.hasAttribute(a)) d.setAttribute(a, f.getAttribute(a));
    for (const a of ['width', 'height']) { const v = f.getAttribute(a); if (v) d.style[a] ||= /%$/.test(v) ? v : parseInt(v) + 'px'; }
    d.style.maxWidth ||= '100%'; d.dataset.slEmbed = '1';
    f.replaceWith(d);
  });
  doc.querySelectorAll('video, audio').forEach((v) => {
    if (v.hasAttribute('autoplay')) v.dataset.slAutoplay = '1';
    v.removeAttribute('autoplay'); v.setAttribute('preload', 'none');
  });
  // Pictures that a script would load once someone scrolls to them.
  doc.querySelectorAll('[data-src],[data-bg],[data-background],[data-background-image],[data-lazy-src],[data-original]').forEach((el) => {
    const d = el.dataset, to = (d.src || d.lazySrc || d.original || d.bg || d.backgroundImage || d.background || '').replace(/^url\(["']?|["']?\)$/g, ''); if (!/\.(jpe?g|png|webp|avif|gif)\b|^(https?:)?\/\/\S+\/\S*(image|media|img)/i.test(to) || /\s/.test(to)) return;
    if (el.matches('img')) { if (!el.getAttribute('src') || /^data:|placeholder|blank|spacer|lazy/i.test(el.getAttribute('src'))) el.setAttribute('src', to); }
    else if (el.matches('div,section,span,a,li,figure,header') && !/url\(/.test(el.getAttribute('style') || '')) { el.style.backgroundImage = `url("${abs(to) || to}")`; el.style.backgroundSize ||= 'cover'; el.dataset.slPic = to; }
  });
  doc.querySelectorAll('img[loading]').forEach((i) => i.removeAttribute('loading'));
  doc.querySelectorAll('*').forEach((el) => {
    const act = clickable(el); if (act) el.dataset.slClick = act;
    for (const a of [...el.attributes]) if (/^on/i.test(a.name) || (/^(href|src|action|formaction|xlink:href)$/i.test(a.name) && /^\s*javascript:/i.test(a.value))) {
      if (/href/i.test(a.name)) el.dataset.slJs = '1';
      el.removeAttribute(a.name);
    }
  });
  doc.querySelectorAll('link[rel~="stylesheet" i][href]').forEach((l) => {
    const href = abs(l.getAttribute('href')), text = css.get(href);
    if (text == null) { if (!FONT_CSS.test(href) && l.getAttribute('media') !== 'print') facts.missingCss++; l.remove(); return; }
    const s = doc.createElement('style');
    // Sites often load styles late with media="print"; the script that switches them on is gone.
    const m = l.getAttribute('media');
    if (m && !(m === 'print' && l.dataset.slLate)) s.media = m;
    s.textContent = fixCssUrls(text, href);
    l.replaceWith(s);
  });
  facts.dark = [...doc.querySelectorAll('style')].some((x) => DARK.test(x.textContent) || DARK.test(x.media));
  doc.querySelectorAll('style').forEach((x) => { x.textContent = lightOnly(actFocus(x.textContent)); if (x.media) x.media = lightOnly(x.media); });
  doc.querySelectorAll('source[media]').forEach((x) => { x.media = lightOnly(x.media); });
  doc.querySelectorAll('meta[name="color-scheme" i]').forEach((x) => { if (/light/i.test(x.content)) x.content = 'light'; });
  const ring = doc.createElement('style'); ring.textContent = '@layer sl-browser{.sl-focus{outline:auto 1px}}'; doc.head.prepend(ring); // the browser's own outline: weakest rule, so any site rule beats it
  doc.querySelectorAll('base').forEach((b) => b.remove());
  const b = doc.createElement('base'); b.href = abs('') || pageUrl; doc.head.prepend(b);
  const st = doc.createElement('style'); st.setAttribute('data-sl-still', '');
  st.textContent = 'html{scroll-behavior:auto!important}*,*::before,*::after{animation-duration:.001s!important;animation-delay:0s!important;transition:none!important;pointer-events:auto!important}';
  doc.head.append(st);
  return { html: '<!doctype html>' + doc.documentElement.outerHTML, facts };
}

const wait = (ms) => new Promise((r) => setTimeout(r, ms));
export function makeFrame(host, size) {
  const f = document.createElement('iframe');
  f.setAttribute('sandbox', 'allow-same-origin'); // no scripts, no forms, no pop-ups
  f.setAttribute('aria-hidden', 'true'); f.tabIndex = -1; f.title = 'Copy of the page being checked';
  f.style.cssText = `width:${size.w}px;height:${size.h}px;border:0;display:block;max-width:none`;
  host.append(f);
  return f;
}
/** A picture that won't load here ignores the site's size limits and can look far too wide. Put a blank one of the same size in its place. */
function standIn(img) {
  const w = parseInt(img.getAttribute('width')), h = parseInt(img.getAttribute('height'));
  if (!img.complete || img.naturalWidth || !img.getAttribute('src') || !(w > 0 && h > 0)) return;
  img.dataset.slSrc = img.getAttribute('src'); img.removeAttribute('srcset'); img.closest('picture')?.querySelectorAll('source').forEach((x) => x.remove());
  img.src = `data:image/svg+xml,<svg xmlns='http://www.w3.org/2000/svg' width='${w}' height='${h}'/>`;
}
/** A contrast theme swaps a site's colors for the visitor's own. This keeps the copy we measure in the site's colors, with a browser's usual ones where it sets none. */
const OWN_COLORS = '<style>:where(html){forced-color-adjust:none;color:#000}:where(*){forced-color-adjust:none}:where(a:any-link){color:#00e}:where(button,input,select,textarea){color:#000;background-color:#fff}:where(button,input[type=button],input[type=submit],input[type=reset]){background-color:#efefef}:where(mark){background-color:#ff0;color:#000}</style>';
export async function fill(frame, html, limit = 9000) {
  if (matchMedia('(forced-colors: active)').matches) html = html.replace(/<head[^>]*>/i, (m) => m + OWN_COLORS);
  const loaded = new Promise((r) => frame.addEventListener('load', r, { once: true }));
  frame.srcdoc = html;
  await Promise.race([loaded, wait(limit)]);
  try { await Promise.race([frame.contentDocument.fonts.ready, wait(1500)]); } catch {}
  try { frame.contentDocument.querySelectorAll('img[width][height]').forEach(standIn); } catch {}
  await wait(80);
}

// ---- measuring helpers ----
const cv = Object.assign(document.createElement('canvas'), { width: 1, height: 1 }).getContext('2d', { willReadFrequently: true });
const colors = new Map();
function rgba(c) {
  if (!colors.has(c)) { cv.clearRect(0, 0, 1, 1); cv.fillStyle = '#000'; cv.fillStyle = c; cv.fillRect(0, 0, 1, 1); const d = cv.getImageData(0, 0, 1, 1).data; colors.set(c, [d[0], d[1], d[2], d[3] / 255]); }
  return colors.get(c);
}
const over = (t, b) => [0, 1, 2].map((i) => t[i] * t[3] + b[i] * (1 - t[3])).concat(1);
const lum = (c) => { const f = (v) => ((v /= 255) <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4); return 0.2126 * f(c[0]) + 0.7152 * f(c[1]) + 0.0722 * f(c[2]); };
const ratio = (a, b) => { const [x, y] = [lum(a), lum(b)].sort((p, q) => q - p); return (x + 0.05) / (y + 0.05); };
const hex = (c) => '#' + c.slice(0, 3).map((v) => Math.round(v).toString(16).padStart(2, '0')).join('');

function name(el) {
  const doc = el.ownerDocument, direct = clean(el.getAttribute('aria-label'));
  if (direct) return direct;
  const by = clean((el.getAttribute('aria-labelledby') || '').split(/\s+/).map((i) => i && doc.getElementById(i)?.textContent).filter(Boolean).join(' '));
  if (by) return by;
  let out = '';
  (function walk(n) {
    if (n.nodeType === 3) { out += n.data; return; }
    if (n.nodeType !== 1 || (n !== el && n.getAttribute('aria-hidden') === 'true')) return;
    if (n.matches('img, area, input[type=image]')) { out += ' ' + (n.alt || n.getAttribute('aria-label') || '') + ' '; return; }
    if (n !== el && n.getAttribute('aria-label')) { out += ' ' + n.getAttribute('aria-label') + ' '; return; }
    n.childNodes.forEach(walk);
  })(el);
  return clean(out) || clean(el.getAttribute('title')) || (el.matches('input:not([type=checkbox],[type=radio])') ? clean(el.value) : '');
}
// Words quoted from someone else, or shown as an example, aren't the site talking.
const unquoted = (t) => { const rest = clean(t.replace(/“[^”]*”|"[^"]*"/g, ' ')); return /[\p{L}]{3}/u.test(rest) ? rest : t; };
const LATIN = /\b(consectetur|adipiscing|eiusmod|incididunt|vivamus|pellentesque|vestibulum|donec|efficitur|aliquam|curabitur|phasellus|nullam|maecenas|praesent|quisque|suspendisse|ullamcorper|vehicula|tincidunt|sollicitudin|scelerisque|faucibus|malesuada|habitant|morbi|egestas|fermentum|bibendum|condimentum|ultricies|dignissim|porttitor|venenatis|sagittis|laoreet|nostrud|voluptate|cupidatat|proident)\b/gi;
// The words website builders and themes put in place until the owner writes their own.
const STARTER = new RegExp([
  // written about the box itself: "I'm a paragraph. Click here to add your own text"
  "^i(['’]m| am) an? (new )?(paragraph|title|heading|subtitle|button|image title|text( block)?|list item|gallery|product( detail| description| overview| info)?|(return|refund|shipping)[\\w &]* policy|testimonial|section)(?=\\s*([.,!]|$))",
  "\\b(double[- ]?click|click|tap)( here| me| on me| the edit button| edit button| edit)?,? (to|and) (add|edit|change|replace|insert|start editing)( me\\b| your own\\b|( your| this| some| the)?( [\\w-]+)? (text|content|title|heading|headline|paragraph|description|caption)\\b(?! to)|\\s*[.!]?$)",
  "\\b(add|insert|enter|write|type|put|place|edit) ((your|a|an|some|the) )?(own )?([\\w-]+ ){0,2}(text|heading|headline|title|subtitle|subheading|tagline|description|content|copy|caption|paragraph)( text)? here\\b",
  "^(your|insert|add|enter|type)( your)?( [\\w-]+){0,2} (name|logo|bio|quote|image|photo) (goes )?here[.!]?$",
  "\\byour( [\\w-]+){0,2} (text|headline|heading|title|subtitle|tagline|content|copy|description|paragraph)( text)? (goes |will go |go )?here\\b",
  "^(add (a |your )?(sub)?heading( text)?|add body text|add (a )?(title|subtitle|description)|heading( text)?|subheading|sub-?title|your (paragraph text|site title|title|headline|heading|text|logo|company name|business name|product[’']s name)|button text|text block|title text|site title|image title|example product( title)?|sample (page|text|title)|placeholder( text)?|section title|page title|text here|title here)[.!]?$",
  "\\bthis is (some|sample|placeholder|dummy|example) (text|content)\\b", "\\bthis is (the|a|an example) (heading|paragraph|headline)\\b", "\\bthis is an example page\\b", "\\bplaceholder (text|content|copy) (here|goes)\\b",
  "\\bthis is (your|a great|the perfect) (\\w+ ){0,3}(section|page|place|space|spot|description)\\b.*\\b(tell|add|describe|give|let|share|write|introduce|opportunity|to have)\\b", "^use this (space|text|section|area) to (promote|introduce|share|tell|add|describe|write)\\b",
  "\\bdescribe (your image|one of your services|your (service|product) here)\\b", "\\bpair text with an image to focus on\\b", "\\bthe way you tell your story online can make all the difference\\b", "^it all begins with an idea\\b", "^don[’']t worry about sounding professional\\b", "\\bsay something (interesting|exciting) about your\\b", "\\badd a footnote if this applies to your business\\b", "\\bsomething exciting your business offers\\b",
  "\\bjust another wordpress site\\b", "^hello world!?$", "\\bwelcome to wordpress\\. this is your first post\\b", "\\bedit or (remove|delete) (this|it)\\b.*",
  // details that belong to a template, not to a real business
  "\\b500 terry (francois|francine|a\\.? francois)\\b", "\\b(info|hello|contact|email|your|you|name|mail)@(mysite|yoursite|yourdomain|yourwebsite|yourcompany|example|domain|email)\\.(com|org|net)\\b", "\\b123-456-7890\\b",
  // blanks nobody filled in: [Your name], {{ title }}, <insert date>
  "\\[(your|insert|add|enter|company|business|client|name|date|city|phone|email|address)\\b[^\\]]{0,40}\\]", "\\{\\{[^}]{1,40}\\}\\}", "<(your|insert) [^>]{1,40}>",
].join('|'), 'i');
export function isFiller(text, lang = '') {
  const t = unquoted(text);
  if (!/^la\b/i.test(lang) && new Set((t.match(LATIN) || []).map((w) => w.toLowerCase())).size >= 3) return true;
  if (/\blorem ipsum\b|\bdolor sit amet\b/i.test(t)) return /\bdolor sit amet\b/i.test(t) || !/\b(the|is|are|was|of|and|for|with|from|what|why|how|use[sd]?|using|instead)\b/i.test(t); // an article about filler text isn't filler
  return STARTER.test(t);
}
const SELLING = /\b(sale|save|book|buy|order|offer|deal|discount|tickets?|register|sign ?up|shop|enroll?|join|subscribe|ends?|today|tonight|midnight|price|free|stock|checkout|cart|claim|get yours|reserve)\b|%|[$€£]\s?\d/i, TOLD = /\b(was|were|had|would|could|did|became|knew|saw|took|went|came)\b/i;
/** Wording that rushes or shames people. Judged a sentence at a time, because "in a hurry?" or a story's "last chance" isn't pushy. */
export function isPushy(text, el) {
  if (el?.closest('blockquote,q,cite,figcaption')) return false;
  const sentences = unquoted(text).match(/[^.!?]+[.!?]*/g) || [];
  return sentences.some((raw, i) => {
    const s = clean(raw), told = TOLD.test(s); if (!s || s.length > 200) return false;
    if (/\b(only|just) (\d+|one|two|three|four|five|a few|a couple)( more)? (?!(?:mile|km|kilomet|minute|step|page|question|chapter|stop)s?\b)([\w-]+ ){0,2}(left|remain(ing|s)?|available)\b|\b(only|just) (\d+|a few) (spots?|seats?|left)\b|\b\d+ (people|others|shoppers|visitors) (are )?(viewing|looking at|watching|have this)\b/i.test(s)) return !told;
    if (/\b(act now|don[’']t miss out|selling (out )?fast|going fast|almost gone)\b/i.test(s)) return !told;
    if (/^(so |and |but |please )?hurry\b|\bhurry[,!]|\bhurry (in|while|before)\b/i.test(s.replace(/\b(in|no|any|a|such a|never|don[’']t|not|without|need to|to|of|the) hurry\b/gi, ' ')) && !told) return true;
    if (/^(it[’']?s |this is )?(your |the )?(very )?last chance\b/i.test(s) && !told) { // needs something being sold nearby: in this sentence, the next one, or the small box around it
      if (SELLING.test(s + ' ' + (sentences[i + 1] || ''))) return true;
      const near = clean(el?.parentElement?.textContent); return sentences.length === 1 && near.length < 300 && SELLING.test(near) && !TOLD.test(near);
    }
    return /^no,? (thanks?,? ?)?(but )?i(['’]d| don[’']t| would| prefer| like| hate|[’']ll| will)\b/i.test(s) && s.length < 90 && (!el || !!el.closest('a,button,label,[role=button],dialog,[role=dialog]') || !!el.querySelector('a,button'));
  });
}
// ---- "page not found" pages that say everything is fine ----
const plain = (t) => clean(parse(t || '').body?.textContent);
const LOST = new RegExp('^(?:(?:oops|whoops|uh[- ]?oh|sorry|hmm+|oh no)[\\s!,.:…–-]*)?(?:' + [
  '(?:(?:error|http)\\s*)?404(?:\\s*error)?(?:[\\s:!,.–—-]*(?:(?:this |the )?(?:page|file) )?(?:not found|missing))?',
  '(?:(?:this|the|that|your|requested) )*(?:page|file|content|link|url|address)(?: (?:that )?(?:you|you[’\']re|you are|you were)(?: (?:are|were))?(?: (?:looking for|requested|after|wanted|tried to (?:open|reach|visit)))?)?(?: (?:(?:was |is |could |can|has |does |may )?(?:not|no longer)|(?:doesn|isn|wasn|couldn|can)[’\']t|cannot)(?: be| been| seem to be| seem to)?(?: (?:found|exists?|available|here|there|around))(?: any ?more| or .{0,40})?| (?:is |was |has |has been |may have been |might have been )?(?:missing|gone|moved|removed|deleted)(?: or .{0,40})?)',
  'not found', 'nothing (?:was )?found(?: here)?', 'we (?:can[’\']t|cannot|couldn[’\']t|could not|can not) (?:seem to )?find (?:that|this|the|your) (?:page|file|link)(?: you.{0,30})?',
].join('|') + ')[\\s!.…]*$', 'i');
const saysLost = (t) => !!t && (LOST.test(t) || t.split(/[.!]\s+/).some((x) => LOST.test(x)));
// A playful heading ("Oops! Nothing to see here") only counts when the text under it says plainly that the page is missing.
const PLAYFUL = /\b(oops|whoops|uh[- ]?oh|sorry|awkward|nothing|nowhere|lost|hmm+|wrong|error|missing|gone|404)\b/i;
const textSays = (t) => (t || '').split('\n').flatMap((x) => plain(x).split(/(?<=[.!?…])\s+/)).find((x) => LOST.test(x)) || '';
/** The words a page uses to say it's missing, or '' if it seems to be a real page. `probe` is what the site shows for an address that surely doesn't exist. */
export function missingPage(info, probe, start) {
  if (!info) return '';
  const title = plain(info.title), h1 = plain(info.h1), inTitle = title.split(/\s+[|–—·•:«»-]\s+|\s*[|]\s*/).find(saysLost);
  // An article about error pages can have the same heading, but it goes on to say more than an error page does.
  if ((info.size ?? 0) < 1500 && (saysLost(h1) || (inTitle && (!h1 || h1.length < 60)))) return saysLost(h1) ? h1 : inTitle;
  if (info.size < 4000 && /not found|(can|could)(no|n[’'])t find/i.test(h1) && saysLost(h1)) return h1; // these words are plainer than "404", so allow for a longer menu and footer
  if (info.size < 1500 && (PLAYFUL.test(h1) || PLAYFUL.test(title))) { const says = textSays(info.text); if (says) return says; }
  const same = (a, b) => a && b && plain(a.title) === plain(b.title) && plain(a.h1) === plain(b.h1);
  return h1 && probe?.own && same(info, probe) && !same(info, start) ? h1 : '';
}

// ---- countdowns ----
const GOODS = /\b(offers?|sale|deals?|discount\w*|prices?|coupon|promo\w*|voucher|cart|basket|bonus|bundle|early[- ]bird|savings?|stock)\b|% ?off/i, RUNS_OUT = /\b(ends?|ending|expir\w+|left|remaining|clos(es|ing)|held|reserved|hold(ing)?|hurry|runs? out|gone|only|last|within|valid)\b/i;
const UNITS = /\d{1,3}\s*(?:d|days?)\W*\d{1,2}\s*(?:h|hrs?|hours?)\W*\d{1,2}\s*(?:m|mins?|minutes?)|\d{1,3}\s*(?:h|hrs?|hours?)\W*\d{1,2}\s*(?:m|mins?|minutes?)\W*\d{1,2}\s*(?:s|secs?|seconds?)/i;
// Two units are also how people give a length of time ("lasts 2 hours 15 minutes"), so these need a word that counts down beside them.
const TWO = '(?:\\d{1,3}\\s*(?:h|hrs?|hours?)\\W*(?:and\\s*)?\\d{1,2}\\s*(?:m|mins?|minutes?)|\\d{1,3}\\s*(?:m|mins?|minutes?)\\W*(?:and\\s*)?\\d{1,2}\\s*(?:s|secs?|seconds?)|\\d{1,3}\\s*(?:d|days?)\\W*(?:and\\s*)?\\d{1,2}\\s*(?:h|hrs?|hours?))\\b';
const SHORT = new RegExp(`\\b(?:within|(?:ends?|ending|expires?|expiring|closes|closing|gone) in|(?:held|reserved) for)(?: the next)?\\W{0,3}${TWO}|\\b${TWO}\\s*(?:left|remaining|to go)\\b`, 'i');
const CLOCK = /\b(?:in|left|remaining)\W{0,3}\d{1,3}\s*:\s*\d{2}(?:\s*:\s*\d{2}){0,2}(?!\d|\s*(?:[ap]\.?m\b|h\b|o[’']clock|uhr))|\b\d{1,3}\s*:\s*\d{2}(?:\s*:\s*\d{2}){0,2}\s*(?:left|remaining|to go)\b|\b\d{1,3}\s*:\s*\d{2}\s*:\s*\d{2}\b|\b(?:cart|basket|items?|price)\b.{0,30}\bfor\s+\d{1,2}\s*:\s*\d{2}\b(?!\s*[ap]\.?m)/i;
/** A clock ticking down on a sale or a cart. A countdown to a real event, such as a wedding or a launch, isn't about selling. */
export const isCountdown = (text, about = text) => (CLOCK.test(text) || UNITS.test(text) || SHORT.test(text)) && GOODS.test(about) && RUNS_OUT.test(about);

const EMPTY_TITLE = /^(home|home ?page|homepage \d+|index(\.html?)?|main|main page|welcome|untitled|untitled (document|page|site)|new page|page ?\d*|document|default|title|site title|website|my (web ?)?site|my website|my blog|blank|test|react app|vite( ?\+ ?\w+)?( app)?|(create )?next(\.js)? app|nuxt app|my wordpress site)$/i;
const hiddenFromAll = (el) => !!el.closest('[aria-hidden="true"], template, [hidden]');
function shown(el) {
  if (!el.getClientRects().length) return false;
  const r = el.getBoundingClientRect();
  return r.width > 1 && r.height > 1 && getComputedStyle(el).visibility === 'visible' && !/^(inset\(50%|inset\(100%|rect\()/.test(getComputedStyle(el).clipPath || '');
}
export function snippet(el) {
  const c = el.cloneNode(false); if (c.dataset.slSrc) c.setAttribute('src', c.dataset.slSrc);
  c.removeAttribute('style'); for (const a of [...c.attributes]) if (a.name.startsWith('data-sl')) c.removeAttribute(a.name); else if (a.value.length > 90) c.setAttribute(a.name, a.value.slice(0, 80) + '…');
  const open = c.outerHTML.replace(/<\/[^>]+>$/, ''), t = cut(clean(el.textContent), 60);
  return cut(open, 260) + (t ? t + `</${el.localName}>` : '');
}
const box = (el, win) => { const r = el.getBoundingClientRect(); return [r.left + win.scrollX, r.top + win.scrollY, r.width, r.height].map(Math.round); };

/** Text on the loaded page that stays invisible without its scripts. Call it on the page as it arrives, before any script has run. */
export function unseen(frame) {
  const h = hiddenText(frame.contentDocument, clean);
  return { share: h.share, hidden: h.hidden, total: h.total, blocks: h.blocks.slice(0, 6).map((el) => ({ text: cut(clean(el.textContent), 60), snippet: snippet(el) })) };
}

/** Measures one page. Returns hits: [{id, el text, snippet, rect, view, note}] plus facts used across pages. */
export async function measure(frame, page) {
  const hits = [], state = {}, unsure = { overImage: 0, measured: 0, cut: [], faint: [], focus: 0, clicks: 0, overlap: 0, tablet: false };
  const add = (id, el, note = '', view = 'desktop', more) => {
    const h = { id, page: page.url, note, view, ...more };
    if (el) { h.text = cut(name(el) || clean(el.textContent) || el.localName, 60); h.snippet = snippet(el); if (shown(el)) h.rect = box(el, frame.contentWindow); if (view === 'phone' && parseInt(frame.style.width) !== PHONE.w) h.size = { w: parseInt(frame.style.width), h: parseInt(frame.style.height) }; }
    hits.push(h);
  };
  // state[id]: 'ran', or 'na' when the page has nothing for the check to look at. No entry means it couldn't be checked.
  const test = (id, fn, applies = true) => { try { fn(); if (state[id] !== 'ran') state[id] = applies ? 'ran' : 'na'; } catch (e) { delete state[id]; console.warn('check failed', id, e); } };
  let doc = frame.contentDocument, win = frame.contentWindow; const all = (s) => [...doc.querySelectorAll(s)];
  const reported = new Set(), spotted = new Set(); // color pairs, and text on photos, already found at laptop size
  const empties = new Map(); // the empty color of the laptop page, and of the phone page if that's another one
  const drift = new Map(); let tint = []; // see-through layers between the text and the photo that behind() last found
  const trusted = !page.facts.missingCss && !page.facts.lostStyles; // can we trust how it looks?
  const settled = page.finished || !page.redraws; // can we trust its fonts and text sizes?
  await size(frame, DESKTOP);
  const abs = (h) => { try { return new URL(h, doc.baseURI).href; } catch { return null; } };

  // --- structure (does not depend on looks) ---
  const title = clean(doc.title), h1s = all('h1').filter((h) => !hiddenFromAll(h));
  test('noTitle', () => title || add('noTitle'));
  // "Home" on its own, or with nothing after the dash, tells people nothing in a tab or a search result.
  test('vagueTitle', () => { const bare = title.replace(/^[\s|–—·•:-]+|[\s|–—·•:-]+$/g, ''); if (title && bare.split(/\s+[|–—·•:-]\s+|\s*\|\s*/).every((x) => EMPTY_TITLE.test(x))) add('vagueTitle', null, `Title: “${title}”`); }, !!title);
  test('notHttps', () => page.url.startsWith('http:') && add('notHttps'));
  test('lang', () => clean(doc.documentElement.lang) || add('lang'));
  test('metaDesc', () => clean(doc.querySelector('meta[name="description" i]')?.content) || add('metaDesc'));
  const vp = [...(page.phone ? parse(page.phone.html) : doc).querySelectorAll('meta[name="viewport" i]')].pop()?.content || '', forPhones = phoneWidth(vp) <= 480; // phones use the last one
  test('noViewport', () => forPhones || add('noViewport', null, vp ? `Phones lay this page out ${phoneWidth(vp)}px wide, then shrink it. Current setting: ${vp}` : 'There is no viewport setting'));
  test('zoomBlocked', () => { const max = /maximum-scale\s*=\s*([\d.]+)/i.exec(vp); if (/user-scalable\s*=\s*(no|0)/i.test(vp) || (max && +max[1] < 2)) add('zoomBlocked', null, `Current setting: ${vp}`); });
  test('noH1', () => h1s.length || doc.querySelector('[role=heading][aria-level="1"]') || add('noH1'));
  test('manyH1', () => { const v = h1s.filter(shown); if (v.length > 1) v.slice(1).forEach((h) => add('manyH1', h)); });
  test('headingSkip', () => { let last = 0; for (const h of all('h1,h2,h3,h4,h5,h6')) { if (hiddenFromAll(h) || !h.getClientRects().length || getComputedStyle(h).visibility !== 'visible') continue; const n = +h.localName[1]; if (last && n > last + 1) add('headingSkip', h, `Jumps from H${last} to H${n}`); last = n; } }, all('h1,h2,h3,h4,h5,h6').length > 1);
  test('landmarks', () => { const m = [!doc.querySelector('main,[role=main]') && 'main content', !doc.querySelector('nav,[role=navigation]') && all('a[href]').filter((a) => !hiddenFromAll(a)).length > 3 && 'navigation'].filter(Boolean); if (m.length) add('landmarks', null, `Not marked: ${m.join(' and ')}`); });
  // When a page's scripts haven't run, a picture with no file and a completely empty button or link are spots they fill in. Those aren't judged.
  const unfilled = (el) => !page.finished && page.scripted && (el.matches('img') ? !el.getAttribute('src') && !el.srcset && !el.closest('picture')?.querySelector('source[srcset]') : !el.childNodes.length && !el.matches('input'));
  test('altMissing', () => all('img:not([alt])').forEach((i) => { if (!hiddenFromAll(i) && !unfilled(i) && !/^(presentation|none)$/.test(i.getAttribute('role')) && !i.getAttribute('aria-label') && !(+i.getAttribute('width') === 1)) add('altMissing', i); }), all('img').length > 0);
  test('altPoor', () => all('img[alt]').forEach((i) => { const a = clean(i.alt); if (/\.(jpe?g|png|gif|webp|svg|avif)$/i.test(a) || /^(image|img|picture|photo|graphic|icon|logo image|untitled|placeholder|alt text)[\s_-]*\d*$/i.test(a) || /^(dscn?|dscf|img|pict?|pxl|gopr|mvimg|screen ?shot|photo|image|wp|p)[\s_-]?\d{3,}[\d\s_()-]*$/i.test(a)) add('altPoor', i, `Current description: “${a}”`); }));
  test('noName', () => all('button, a[href], [role=button], input[type=image]').forEach((el) => { if (!hiddenFromAll(el) && !name(el) && !el.hasAttribute('data-sl-worded') && !unfilled(el)) add('noName', el); }), all('button, a[href]').length > 0);
  if (all('img:not([alt])').some(unfilled)) delete state.altMissing;
  if (all('button, a[href], [role=button]').some((el) => !name(el) && unfilled(el))) delete state.noName;
  const fields = all('input:not([type=hidden],[type=submit],[type=button],[type=reset],[type=image]), select, textarea').filter((f) => !hiddenFromAll(f) && f.tabIndex >= 0);
  // A label's own words, without the choices or text inside a field it wraps.
  const words = (el) => { const c = el.cloneNode(true); c.querySelectorAll('select,textarea,input,button,datalist,script,style').forEach((n) => n.remove()); return /[\p{L}\p{N}]/u.test(name(c)); };
  test('noLabel', () => fields.forEach((f) => {
    const by = clean(f.getAttribute('aria-labelledby')), found = by.split(' ').map((i) => i && doc.getElementById(i)).filter(Boolean);
    if (found.some((n) => clean(n.textContent) || clean(n.getAttribute('aria-label'))) || [...(f.labels || [])].some(words) || clean(f.getAttribute('aria-label')) || clean(f.title)) return;
    add('noLabel', f, by ? 'It points to a label that isn’t on the page, or is empty' : f.labels?.length ? 'Its label is empty' : f.placeholder ? `Only has hint text: “${f.placeholder}”` : '');
  }), fields.length > 0);
  test('noKeyboard', () => {
    const own = 'a[href],button,input,select,textarea,summary,label,iframe,video,audio,[contenteditable],[data-sl-embed],[data-sl-js]', acts = '[data-sl-click],[role=button],[role=link],[role=checkbox],[role=switch]';
    const skip = (el) => !shown(el) || hiddenFromAll(el) || el.getAttribute('aria-disabled') === 'true' || el.closest(own) || el.querySelector(own + ',[tabindex="0"]') || el.parentElement?.closest('[tabindex="0"]');
    const apart = (el) => el.matches('html,body,main,form,dialog,[role=dialog]') || /overlay|backdrop|modal|lightbox/i.test(el.className); // clicking around a pop-up to close it
    const fakes = all(acts).filter((el) => !skip(el) && !apart(el));
    fakes.forEach((el) => {
      const tab = el.getAttribute('tabindex');
      if (tab === null) { if (!fakes.some((o) => o !== el && el.contains(o))) add('noKeyboard', el, 'It reacts to a click, but the Tab key skips it'); } // the innermost one is the button
      else if (+tab < 0 ? ![...el.parentElement.children].some((k) => k.tabIndex >= 0) : el.dataset.slClick === 'mouse') unsure.clicks++; // a script may handle the keyboard
    });
    // A real button or link taken out of the Tab order. That's fine when something else does the same job, so only say it needs a look.
    const real = all('a[href],button,summary,input[type=submit],input[type=button]').filter((el) => shown(el) && !hiddenFromAll(el) && !el.disabled), same = (a, b) => (a.matches('a') && b.matches('a') && a.href === b.href) || (!!name(a) && name(a).toLowerCase() === name(b).toLowerCase());
    real.filter((el) => el.tabIndex < 0 && !el.closest('[inert],[role=tab],[role=menuitem],[role=option],[role=tablist],[role=toolbar],[role=menu],[role=menubar],[role=listbox],[role=radiogroup],[role=grid],[role=tree],' + 'carousel,swiper,slick-slider,splide,glide'.split(',').map((c) => '.' + c).join())).forEach((el) => { if (!real.some((o) => o !== el && o.tabIndex >= 0 && same(el, o))) unsure.clicks++; });
    // Scripts can make anything clickable without leaving a trace. A hand cursor or a button's class name is a hint, not proof.
    if (trusted) all('body *').slice(0, 5000).forEach((el) => { if (el.matches(acts + ',svg *') || el.hasAttribute('tabindex')) return; const hand = (n) => /^(pointer|zoom-in)$/.test(getComputedStyle(n).cursor); if ((el.matches('.btn,.button') || (hand(el) && !hand(el.parentElement))) && !skip(el) && !apart(el) && !el.closest(acts) && !el.querySelector(acts)) unsure.clicks++; });
  });
  // A ticked box that can't be changed says what's included. It isn't a choice made for someone.
  test('prechecked', () => all('input[type=checkbox][checked]').filter((f) => !f.matches(':disabled')).filter((f) => f.closest('form') || /[$€£]\s?\d|\b(add|subscribe|newsletter|emails?|offers|marketing|agree|consent|insurance|donat\w+|warranty|protection)\b/i.test(clean(f.labels?.[0]?.textContent))).forEach((f) => add('prechecked', f, cut(clean(f.labels?.[0]?.textContent), 90))));
  test('groupLabels', () => { const groups = {}; all('input[type=radio][name]').forEach((r) => (groups[r.name] ||= []).push(r)); Object.values(groups).forEach((g) => { if (g.length > 1 && !g[0].closest('fieldset,[role=radiogroup],[role=group]')) add('groupLabels', g[0]); }); });
  test('longForm', () => all('form').forEach((f) => { const n = fields.filter((x) => f.contains(x) && !/radio|checkbox/.test(x.type)).length; if (n > 6 && !f.querySelector('fieldset,h2,h3,h4,[role=group]')) add('longForm', f, `${n} fields`); }));
  const vague = /^((click|tap|press) here( (for|to see|to get)( the| more| our)? ?(details|info|information|more))?|here|read more|learn more|more|see more|view more|find out more|discover more|more info|more information|more details|info|see details|view details|tap here|details|link|this|go|continue reading)[\s.!…>»→]*$/i;
  test('vagueLinks', () => all('a[href]').forEach((a) => { if (!hiddenFromAll(a) && vague.test(name(a)) && !a.getAttribute('aria-describedby')) add('vagueLinks', a); }), all('a[href]').length > 0);
  // Links nobody can see are often filled in by a script later, so they don't count. Ones in a closed menu do, because people can open it.
  const lost = [], seen = (a) => shown(a) || [...a.querySelectorAll('*')].some(shown) || !!a.closest('nav,details,[role=menu]');
  test('deadHref', () => all('a').forEach((a) => { const h = a.getAttribute('href'); if ((h === '' || /^#!?$/.test(h) || a.dataset.slJs) && a.getAttribute('role') !== 'button' && !/top/i.test(name(a))) { if (seen(a)) add('deadHref', a); else lost.push(a); } }));
  // Links that jump to a part of a page. combine() looks for the part once every page has been read.
  const spots = new Set(all('[id]').map((n) => n.id).concat(all('a[name]').map((n) => n.name))), jumps = [];
  all('a[href*="#"]').forEach((a) => {
    const href = abs(a.getAttribute('href')); if (!href || a.dataset.slJs || a.dataset.slClick || hiddenFromAll(a) || !sameSite(href, page.url)) return;
    let id = href.split('#').slice(1).join('#'); if (!id || /^(top$|!|\/|:~)|[=&]/i.test(id)) return;
    if (!/^(|link)$/.test(a.getAttribute('role') || '') || ['aria-controls', 'aria-expanded', 'aria-haspopup', 'data-toggle', 'data-bs-toggle', 'data-target', 'data-bs-target', 'data-fancybox', 'data-lightbox'].some((x) => a.hasAttribute(x))) return; // works a menu, tab or pop-up
    const raw = id; try { id = decodeURIComponent(id); } catch {}
    jumps.push({ to: href.split('#')[0], ids: [id, raw], acts: /(^|[-_])(open|close|popup|pop-up|modal|dialog|lightbox|menu|nav|search|cart|basket|login|log-in|signin|sign-in|chat|cookies?|consent|share|play|video|tab|toggle|elementor)/i.test(id), hit: { page: page.url, view: 'desktop', text: cut(name(a), 60), snippet: snippet(a), rect: shown(a) ? box(a, win) : undefined, note: `Nothing on the page is named “${cut(id, 40)}”` } });
  });
  test('vagueButtons', () => all('button, input[type=submit], [role=button]').forEach((b) => { if (/^(submit|go|ok|send|click|click here|tap here|click me|button)[\s.!…>»→]*$/i.test(name(b))) add('vagueButtons', b); }));
  const said = passages();
  test('lorem', () => said.forEach(({ el, text }) => { if (!el.closest('th,label,legend,dt,figcaption') && isFiller(text, doc.documentElement.lang)) add('lorem', el); }));
  test('pressure', () => {
    said.forEach(({ el, text }) => { if (isPushy(text, el)) add('pressure', el); });
    const clocks = [];
    // Timers are often split into boxes, with the reason for them in the heading beside it.
    all('body *').slice(0, 6000).forEach((el) => {
      if (clocks.some((c) => c.contains(el)) || el.closest('script,style,template,blockquote,table,pre,code,article time') || el.textContent.length > 160) return;
      const own = [...el.childNodes].map((n) => n.textContent).join(' ').replace(/\s+/g, ' ').trim(), named = /count-?down/i.test(el.getAttribute('class') + ' ' + el.id);
      if (!(named || CLOCK.test(own) || UNITS.test(own) || SHORT.test(own) || (/(^|[\s_-])timer/i.test(el.getAttribute('class')) && /\d/.test(own)))) return;
      let about = own; for (let p = el.parentElement, k = 0; p && p !== doc.body && k < 3 && p.textContent.length < 400; p = p.parentElement, k++) about = clean(p.textContent.replace(/([a-z])([A-Z\d])/g, '$1 $2'));
      if (named ? GOODS.test(about) && RUNS_OUT.test(about) : isCountdown(own, about) || (/timer/i.test(el.getAttribute('class')) && GOODS.test(about) && RUNS_OUT.test(about))) { let at = el; for (let c; (c = [...at.children].find((x) => isCountdown(clean(x.textContent)))); ) at = c; clocks.push(at); } // point at the line itself, not the box around it
    });
    clocks.forEach((el) => { if (!hits.some((h) => h.id === 'pressure' && h.snippet === snippet(el))) add('pressure', el, 'A countdown. Keep it only if the deadline is real'); });
  });
  test('carousel', () => { const c = all('.swiper, .carousel, .slick-slider, .splide, .glide, .owl-carousel, .flickity-enabled, [aria-roledescription=carousel], [aria-roledescription=slider]').filter((x) => !x.parentElement.closest('.swiper,.carousel,.slick-slider,.splide,[aria-roledescription=carousel]')); c.forEach((x) => add('carousel', x)); });
  test('videoCaptions', () => all('video').forEach((v) => { if (!v.dataset.slAutoplay && !v.querySelector('track[kind=captions],track[kind=subtitles]')) add('videoCaptions', v); }));
  test('soundAutoplay', () => all('[data-sl-autoplay]').forEach((v) => v.hasAttribute('muted') || add('soundAutoplay', v)));
  test('loopVideo', () => all('video[data-sl-autoplay][muted]').forEach((v) => v.controls || add('loopVideo', v)));
  test('wallOfText', () => {
    let words = 0, first = null, total = 0; const root = doc.querySelector('main') || doc.body;
    const flush = () => { if (words > 350) add('wallOfText', first, `About ${Math.round(words / 10) * 10} words without a subheading`); words = 0; first = null; };
    said.forEach(({ el, text }) => {
      if (!root.contains(el)) return; if (el.closest('h1,h2,h3,h4,h5,h6,[role=heading]')) return flush();
      const n = text.split(' ').length; if (n < 5 || (n < 20 && el.closest('li')) || el.closest('nav,table,footer') || !shown(el)) return;
      first ||= el; words += n; total += n;
    });
    flush(); if (total <= 350) state.wallOfText = 'na';
  });

  // --- the menu, for comparing pages ---
  const menuEl = doc.querySelector('header nav, nav') || doc.querySelector('header');
  const menuLinks = menuEl ? [...menuEl.querySelectorAll('a[href]')] : [];
  const menu = menuLinks.map((a) => name(a).toLowerCase()).filter(Boolean);
  const links = [...new Set(all('a[href]').map((a) => abs(a.getAttribute('href'))).filter((h) => h && /^https?:/.test(h) && sameSite(h, page.url)).map((h) => h.split('#')[0]))];
  const linkEls = new Map(); all('a[href]').forEach((a) => { const h = abs(a.getAttribute('href'))?.split('#')[0]; if (h && !linkEls.has(h)) linkEls.set(h, { text: cut(name(a), 60), snippet: snippet(a), rect: shown(a) ? box(a, win) : undefined }); });
  const reach = /contact|get in touch|\bsay[ -](hi|hello|hey)\b|\b(send|leave|drop|shoot) (me|us) (a |an )?(quick )?(message|note|line|email|text)\b|\b(message|email|e-mail|text|call|write to|talk to|ask) (me|us)\b|\breach (out|me|us)\b|\blet[’']?s (talk|chat)\b|\b(hire|work with) (me|us)\b|\bwork together\b|\bbook (a |an |your )?(free |quick |intro |discovery )*(call|chat|consultation|consult)\b|\b(enquir|inquir)(e|y|ies)\b|\b(get|request|ask for) (a |your )?(free )?quote\b|whatsapp|\/\/wa\.me\/|\/\/m\.me\//i;
  const contact = !!doc.querySelector('a[href^="mailto:"], a[href^="tel:"], a[href^="sms:"], form textarea') || all('a[href]').some((a) => /feedback|support|help ?desk/i.test(name(a) + a.getAttribute('href'))) || all('a[href],button').some((a) => reach.test(name(a) + ' ' + (a.getAttribute('href') || '')));

  // --- looks, desktop ---
  let fonts = [], h1Font = '', shapes = [];
  if (trusted) {
    test('menuCrowded', () => { const v = menuLinks.filter((a) => shown(a) && !a.closest('li li')); if (v.length > 7) add('menuCrowded', menuEl, `${v.length} links visible`); }, menuLinks.length > 0);
    // Acts out reaching each kind of link, button and tick box with the Tab key, and looks for any visible change.
    // Text boxes are left out: they show a blinking cursor.
    const tabbable = all('a[href], button, select, summary, input[type=checkbox], input[type=radio], input[type=submit], input[type=button], [role=button][tabindex="0"], [role=link][tabindex="0"]').filter((el) => el.tabIndex >= 0 && !el.disabled && shown(el) && !hiddenFromAll(el));
    test('focusHidden', () => {
      const kinds = new Map(); tabbable.forEach((el) => { const k = el.localName + '|' + el.className + '|' + (el.parentElement?.className || '') + (el.getAttribute('aria-current') ? '|current' : ''); if (!kinds.has(k)) kinds.set(k, []); kinds.get(k).push(el); });
      const look = (el) => [null, '::before', '::after'].map((x) => { const c = getComputedStyle(el, x); return [c.boxShadow, c.backgroundColor, c.backgroundImage, c.backgroundSize, c.color, c.borderTopColor, c.borderTopWidth, c.borderBottomColor, c.borderBottomWidth, c.textDecorationLine, c.textDecorationThickness, c.opacity, c.transform, c.content].join('|'); }).join('~');
      const ringed = (el) => [null, '::before', '::after'].some((x) => { const c = getComputedStyle(el, x); return c.outlineStyle !== 'none' && parseFloat(c.outlineWidth) > 0 && rgba(c.outlineColor)[3] > 0.1; });
      let bad = 0, seen = 0; const waiting = [];
      (function walk(list) { for (const r of list) { if (r.type !== 1) { if (r.cssRules) walk(r.cssRules); continue; } if (!/\.sl-focus/.test(r.selectorText) || !(/[1-9a-z]/.test(r.style.outlineWidth + r.style.boxShadow.replace('none', '') + r.style.borderColor) || /auto|solid|dashed|dotted|double/.test(r.style.outline))) continue;
        for (const sel of r.selectorText.split(/,(?![^(]*\))/)) { const m = /^(.*[\s>+~])([^\s>+~]*\.sl-focus.*)$/.exec(sel.trim()); try { if (m && !doc.querySelector(m[1].replace(/[\s>+~]+$/, ''))) waiting.push(m[2]); } catch {} } } })([...doc.styleSheets].flatMap((x) => { try { return [...x.cssRules]; } catch { return []; } }));
      const asleep = (el) => { el.classList.add('sl-focus'); const yes = waiting.some((x) => { try { return el.matches(x); } catch { return false; } }); el.classList.remove('sl-focus'); return yes; };
      for (const els of [...kinds.values()].slice(0, 80)) {
        const el = els[0], near = [el, el.nextElementSibling, el.previousElementSibling, el.labels?.[0], ...el.children, el.parentElement, el.parentElement?.parentElement].filter(Boolean);
        const before = near.map(look), had = near.map(ringed);
        el.classList.add('sl-focus'); const visible = near.some((n, k) => (ringed(n) && !had[k]) || look(n) !== before[k]); el.classList.remove('sl-focus');
        if (!el.getAttribute('class')) el.removeAttribute('class');
        seen += els.length;
        // Home-made controls often draw their own outline with a script, which this copy can't run, so say we don't know.
        // Some sites switch their outline on with a script once someone presses Tab, or finish drawing themselves later.
        if (!visible && (!el.matches('a, button, select, summary, input') || !settled || asleep(el))) unsure.focus++;
        else if (!visible) { bad += els.length; add('focusHidden', el, `Nothing changes when this is reached with the Tab key${els.length > 1 ? ` (${els.length} places)` : ''}`, 'desktop', { n: els.length }); }
      }
      hits.filter((h) => h.id === 'focusHidden').forEach((h) => (h.sev = bad / seen >= 0.5 ? 1 : bad / seen >= 0.15 ? 0.7 : 0.4));
    }, tabbable.length > 0);
    if (!page.isHome) state.noAction = 'na';
    else test('noAction', () => {
      // The color of a button can be on the link itself or on a box just inside it.
      const filled = (n) => { const s = getComputedStyle(n), r = n.getBoundingClientRect(); return shown(n) && r.top + win.scrollY < DESKTOP.h && r.height >= 28 && r.width >= 28 && (rgba(s.backgroundColor)[3] > 0.1 || parseFloat(s.borderTopWidth) > 0 || s.backgroundImage !== 'none'); };
      const buttony = (a) => filled(a) || [...a.querySelectorAll('div,span,p,h2,h3,h4')].slice(0, 6).some((n) => filled(n) && n.getBoundingClientRect().height < 110);
      if (!all('a[href], button, input[type=submit], [role=button]').some((a) => !a.closest('header, nav, [role=dialog], dialog') && buttony(a))) add('noAction');
    });
    contrast('desktop', DESKTOP);
    overlapping('desktop', DESKTOP);
    test('picsOverlap', () => pictures(doc, win, DESKTOP, { shown, rgba, clean }).slice(0, 6).forEach(({ el, by }) => { const n = (x) => cut(clean(x.getAttribute('alt')) || (x.currentSrc || x.src || /url\(["']?([^"')]*)/.exec(getComputedStyle(x).backgroundImage)?.[1] || '').split('/').pop().split(/[?#]/)[0] || 'a picture', 40); add('picsOverlap', el, `“${n(by)}” covers part of “${n(el)}”`); }), photos(1200).length > 1);
    if (settled) test('outOfLine', () => strays(doc, win, DESKTOP, { texts: textNodes(), shown, clean }).slice(0, 6).forEach(({ el, gap }) => add('outOfLine', el, `Starts ${gap}px to the left of the text above and below it`)), textNodes().length > 5);
    // Ways to get in touch that share a screen. The bottom of the page and the contact page are where people expect several.
    test('contactRepeat', () => {
      const asks = /\b(contact|call|get in touch|quote|estimate|let.?s (chat|talk)|(email|text|message) us|enquire|enquiry|inquire|book (now|online|a|an)|schedule)\b|\d{3}\W{0,2}\d{3}\W?\d{4}/i;
      const at = all('a[href],button,[role=button]').filter((a) => shown(a) && !a.closest('footer,[role=contentinfo]') && (/^(tel|mailto|sms):|\/contact/i.test(a.getAttribute('href') || '') && /\p{L}{3}|\d{4}/u.test(name(a)) || (name(a).length < 40 && asks.test(name(a))))).map((el) => {
        let pin = false; for (let p = el; p && p !== doc.body; p = p.parentElement) if (/fixed|sticky/.test(getComputedStyle(p).position)) pin = true;
        const r = el.getBoundingClientRect(); return { el, pin, x: r.left, y: r.top + win.scrollY, w: r.width, h: r.height };
      }).filter((a) => a.x < DESKTOP.w && a.x + a.w > 0);
      const each = at.filter((a, i) => !at.slice(0, i).some((b) => Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x) > 0.5 * Math.min(a.w, b.w) && Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y) > 0.5 * Math.min(a.h, b.h))); // a box and its words can be two links in one place
      let most = []; for (const s of [0, ...each.filter((a) => !a.pin).map((a) => Math.max(0, a.y - 100))]) { const seen = each.filter((a) => (a.pin ? a.y < DESKTOP.h : a.y >= s && a.y + a.h <= s + DESKTOP.h)); if (seen.length > most.length) most = seen; }
      if (most.length > 2) most.forEach((a) => add('contactRepeat', a.el, `One of ${most.length} ways to get in touch on screen at the same time${a.pin ? '. This one stays in view as you scroll' : ''}`));
    }, !/contact/i.test(page.url));
    const fam = new Map();
    if (settled) textNodes().forEach((el) => { const f = getComputedStyle(el).fontFamily.split(',')[0].replace(/["']/g, '').trim(); if (!/icon|awesome|symbol|emoji|mono|consol|courier|menlo/i.test(f)) fam.set(f.toLowerCase().replace(/[_-]/g, ' ').replace(/ (variable|fallback)$/, ''), f); });
    fonts = [...fam.entries()];
    if (settled) state.manyFonts = fonts.length ? 'ran' : 'na';
    // Small print is normal in footers and beside prices, so a few small labels don't count.
    if (settled) {
      const read = textNodes().filter((el) => !el.closest('footer,sup,sub,time,code,pre,svg,small,figcaption,[aria-hidden=true],[class*=copyright],[class*=badge],[class*=skip]') && !/^(©|copyright|skip to)/i.test(clean(el.textContent)) && el.getBoundingClientRect().right > 0 && el.getBoundingClientRect().bottom + win.scrollY > 0);
      const words = (el) => clean([...el.childNodes].filter((n) => n.nodeType === 3).map((n) => n.data).join(' ')).split(' ').filter((w) => /\p{L}{2}/u.test(w)).length;
      test('smallLaptop', () => {
        const px = (el) => Math.round(parseFloat(getComputedStyle(el).fontSize) * 10) / 10, little = [];
        read.forEach((el) => {
          const s = px(el); if (s < 1) return;
          if (el.closest('p, li, dd, blockquote') && !el.closest('nav,header') && clean(el.textContent).length > 60) { if (s < 13.4) add('smallLaptop', el, `${s}px`); } else if (words(el) && s <= 12) little.push([el, s]);
        });
        if (little.length > 2 || little.some(([el, s]) => s < 10.9 && words(el) > 2)) little.forEach(([el, s]) => add('smallLaptop', el, `${s}px`, 'desktop', { sev: s < 11 ? 0.7 : 0.5 }));
      }, read.length > 0);
    }
    const h = h1s.find(shown); if (h && settled) h1Font = getComputedStyle(h).fontFamily.split(',')[0].replace(/["']/g, '').trim();
    // Corner shape of filled, button-sized buttons. Icon-only buttons are left out, because round ones are normal.
    test('buttonMix', () => all('button, a[href], [role=button], input[type=submit]').forEach((el) => {
      if (!shown(el) || !/[a-z]{2}/i.test(clean(el.textContent) || el.value || '')) return;
      const cs = getComputedStyle(el), r = el.getBoundingClientRect(), rad = cs.borderTopLeftRadius, px = parseFloat(rad) * (/%/.test(rad) ? r.height / 100 : 1);
      if (/^(transparent|rgba\(.*, 0\))$/.test(cs.backgroundColor) || r.height < 28 || r.height > 72 || r.width < 60 || r.width > 420 || el.closest('nav,[role=navigation],[role=tablist]')) return;
      if (['TopRight', 'BottomLeft', 'BottomRight'].some((k) => cs[`border${k}Radius`] !== rad)) return; // joined button groups
      shapes.push({ shape: px < 2 ? 'square' : px >= r.height / 2 - 2 ? 'pill-shaped' : 'rounded', text: cut(name(el) || clean(el.textContent), 60), snippet: snippet(el), rect: box(el, frame.contentWindow) });
    }));
  }

  // --- movement, and what the page does to feel lively ---
  let lively = null;
  if (page.hidden) test('hiddenUntilMotion', () => { const h = page.hidden; if (h.share >= 0.1 && h.hidden >= 200) h.blocks.forEach((b) => add('hiddenUntilMotion', null, `About ${Math.round(h.share * 100)}% of this page’s text is invisible until a script or animation shows it`, 'desktop', b)); }, page.hidden.total > 0);
  if (trusted) {
    await size(frame, DESKTOP);
    try {
      const m = motion(doc, { finished: page.finished, effects: page.facts.effects }, { rgba, lum, shown, name });
      m.hits.forEach(([id, el, note, more]) => add(id, el, note, 'desktop', more));
      state.flashing = m.moving ? 'ran' : 'na'; state.motionForced = m.big ? 'ran' : 'na'; if (!m.unsure) state.endlessMotion = m.nonstop ? 'ran' : 'na';
      unsure.motion = m.unsure; lively = m.offered;
    } catch (e) { console.warn('check failed', 'motion', e); }
  }

  // --- looks, tablet ---
  // The laptop copy is laid out again at tablet size, so this opens nothing extra. That only works if the site shows tablets the same page:
  // when its phone page is a different one, or scripts redraw it and we have no phone page to compare, a tablet could get something else.
  if (!trusted || !forPhones) state.tabletFit = 'na';
  else if (page.phone ? page.phone.apart || !page.phone.finished : page.redraws) { state.tabletFit = 'na'; unsure.tablet = true; }
  else {
    await size(frame, TABLET);
    test('tabletFit', () => { runsOff('tabletFit', TABLET, 'tablet'); hiddenRows(); });
  }

  // --- looks, phone ---
  // Some sites draw a different page on a phone. Use that one if we have it.
  const info = { title: doc.title, h1: h1s[0]?.innerHTML || '', size: clean(doc.body.textContent).length, text: said.map((x) => x.text).join('\n') };
  let sure = settled, own = false; // `sure`: can we trust text sizes and positions on a phone?
  if (page.phone && forPhones) { await fill(frame, page.phone.html); doc = frame.contentDocument; win = frame.contentWindow; sure = own = page.phone.finished; } else if (page.redraws && page.finished && forPhones) sure = false;
  // A page set to 320px wide is laid out that way, then enlarged to fill the phone. `zoom` is how much.
  const SMALL = forPhones && phoneWidth(vp) < PHONE.w && page.phone ? { w: phoneWidth(vp), h: Math.round(PHONE.h * phoneWidth(vp) / PHONE.w) } : PHONE, zoom = PHONE.w / SMALL.w;
  await size(frame, SMALL);
  if (!own && lost.length) test('deadHref', () => lost.filter((l) => l.isConnected && seen(l)).forEach((l) => add('deadHref', l, '', 'phone'))); // hidden on a laptop, but showing on a phone
  if (trusted) {
    if (!forPhones) ['overflow', 'tinyText', 'tapTiny'].forEach((id) => (state[id] = 'na')); // already reported as not set up for phones
    else {
      test('overflow', () => runsOff('overflow', SMALL, 'phone'));
      const paras = textNodes().filter((el) => el.closest('p, li, dd, blockquote') && !el.closest('footer, figcaption, small, nav, header') && clean(el.textContent).length > 60);
      // A short line has to be smaller than a paragraph to count, because labels and captions are often a little small.
      const fine = textNodes().filter((el) => !paras.includes(el) && !el.closest('footer,nav,header,sup,sub,time,code,pre,svg,[aria-hidden=true],[class*=copyright],[class*=badge]') && clean([...el.childNodes].filter((n) => n.nodeType === 3).map((n) => n.data).join(' ')).split(' ').filter((w) => /[\p{L}]{2}/u.test(w)).length >= 3 && !/^(©|copyright|skip to)/i.test(clean(el.textContent)) && el.getBoundingClientRect().right > 0 && el.getBoundingClientRect().bottom + win.scrollY > 0);
      if (sure) test('tinyText', () => { fine.forEach((el) => { const s = parseFloat(getComputedStyle(el).fontSize) * zoom; if (s < 10.9 && s > 1) add('tinyText', el, `${+s.toFixed(1)}px`, 'phone', { sev: 0.6 }); }); paras.forEach((el) => { const s = parseFloat(getComputedStyle(el).fontSize) * zoom; if (s < 13.9) add('tinyText', el, `${+s.toFixed(1)}px`, 'phone'); }); }, paras.length + fine.length > 0);
      if (sure) test('smallText', () => paras.forEach((el) => { const s = parseFloat(getComputedStyle(el).fontSize) * zoom; if (s >= 13.9 && s < 14.9) add('smallText', el, `${+s.toFixed(1)}px`, 'phone'); }));
      const targets = all('a[href], button, input:not([type=hidden]), select, [role=button]').filter((el) => {
        if (!shown(el) || hiddenFromAll(el) || el.disabled) return false;
        if (getComputedStyle(el).display === 'inline') { const t = clean(el.parentElement.textContent); if (t.length > clean(el.textContent).length + 12) return false; } // a link inside a sentence
        const r = el.getBoundingClientRect(); return r.right > 0 && r.left < SMALL.w && r.bottom + win.scrollY > 0;
      });
      const dims = (el) => { let r = el.getBoundingClientRect(); const l = el.labels?.[0]; if (l && /radio|checkbox/.test(el.type)) { const q = l.getBoundingClientRect(); r = { width: Math.max(r.width, q.width), height: Math.max(r.height, q.height) }; } for (const k of el.children) { const q = k.getBoundingClientRect(); if (getComputedStyle(el).display === 'inline' && q.height > r.height) r = q; } return [Math.round(r.width * zoom), Math.round(r.height * zoom)]; };
      test('tapTiny', () => {
        // WCAG 2.2: a small target is fine if a 24px circle around it touches no other target.
        const t = targets.map((el) => { const [w, h] = dims(el), b = el.getBoundingClientRect(); return { el, w, h, small: w < 24 || h < 24, b, x: b.left + b.width / 2, y: b.top + b.height / 2 }; });
        t.filter((a) => a.small).forEach((a) => {
          const crowded = t.some((o) => o !== a && !o.el.contains(a.el) && !a.el.contains(o.el) && (o.small ? Math.hypot(a.x - o.x, a.y - o.y) < 23.5 : Math.hypot(a.x - Math.max(o.b.left, Math.min(a.x, o.b.right)), a.y - Math.max(o.b.top, Math.min(a.y, o.b.bottom))) < 11.5));
          if (crowded) add('tapTiny', a.el, `${a.w} by ${a.h}px, close to another one`, 'phone');
        });
      }, targets.length > 0);
      contrast('phone', SMALL);
      overlapping('phone', SMALL);
      test('tapSmall', () => targets.filter((el) => { const s = getComputedStyle(el); return el.matches('button, input[type=submit], [role=button]') || rgba(s.backgroundColor)[3] > 0.1 || parseFloat(s.borderTopWidth) > 0; }).forEach((el) => { const [w, h] = dims(el); if (w >= 24 && h >= 24 && h < 40 && !/radio|checkbox/.test(el.type)) add('tapSmall', el, `${w} by ${h}px`, 'phone'); }));
    }
  }
  // A page that's too wide for a phone is usually too wide for a tablet as well. Say it once.
  if (hits.some((h) => h.id === 'overflow')) for (let i = hits.length; i--; ) if (hits[i].id === 'tabletFit' && !/out of view/.test(hits[i].note)) hits.splice(i, 1);
  win.scrollTo(0, 0);

  /** The page's words, one entry per paragraph, heading or other block. Links and bold words stay part of their sentence. */
  function passages() {
    const w = doc.createTreeWalker(doc.body, 4), blocks = new Map(), of = new Map(); let n;
    const block = (el) => { if (!of.has(el)) of.set(el, el.parentElement && el !== doc.body && getComputedStyle(el).display.startsWith('inline') && !el.matches('button,[role=button]') ? block(el.parentElement) : el); return of.get(el); };
    while ((n = w.nextNode())) { const p = n.parentElement; if (!n.data.trim() || p.closest('style,script,template,svg,code,pre')) continue; const el = block(p); blocks.set(el, (blocks.get(el) || '') + n.data); }
    return [...blocks].map(([el, text]) => ({ el, text: clean(text) }));
  }
  function textNodes() {
    const w = doc.createTreeWalker(doc.body, 4), set = new Set(); let n;
    while ((n = w.nextNode()) && set.size < 2500) { const p = n.parentElement; if (clean(n.data).length > 1 && !set.has(p) && !p.closest('style,script,svg,template,select,option') && shown(p)) set.add(p); }
    return [...set];
  }
  /** Text with something else on top of it. On a page that isn't finished, things may still move, so that only gets a mention. */
  function overlapping(view, screen) {
    const look = () => overlaps(doc, win, screen, { texts: textNodes(), shown, rgba, clean, scripted: page.finished && view === 'phone' && !own });
    if (!(view === 'phone' ? sure : settled)) { try { unsure.overlap += look().length; } catch (e) { console.warn('check failed', 'covered', e); } delete state.covered; return; }
    test('covered', () => look().slice(0, 12).forEach(({ el, by, sev }) => {
      const seen = by.children.length ? [...by.querySelectorAll('*')].find((n) => shown(n) && n.getBoundingClientRect().width > 4 && [...n.childNodes].some((c) => c.nodeType === 3 && clean(c.data).length > 1)) : by; // skip words that only screen readers get
      const what = cut(by.matches('a,button,[role=button]') ? name(by) || clean(by.textContent) : clean((seen || by).textContent), 40), kind = by.matches('img,picture,video') ? 'A picture' : by.matches('button,[role=button]') ? 'A button' : by.matches('a[href]') ? 'A link' : clean(by.textContent) ? 'The text' : 'A box';
      add('covered', el, `${kind}${what ? ` “${what}”` : ''} sits on top of it or runs into it`, view, { sev });
    }), textNodes().length > 0);
  }
  /** Anything that makes the page wider than the screen, or gets sliced off at its edge. */
  function runsOff(id, screen, view) {
    const wide = Math.max(doc.documentElement.scrollWidth, getComputedStyle(doc.documentElement).overflowX === 'hidden' ? 0 : doc.body.scrollWidth);
    const clipped = [doc.documentElement, doc.body].some((e) => /hidden|clip/.test(getComputedStyle(e).overflowX));
    cutOff(id, screen, view);
    if (wide <= screen.w + 4 || clipped) return;
    const inScroller = (el) => { for (let p = el.parentElement; p && p !== doc.body; p = p.parentElement) if (/auto|scroll|hidden|clip/.test(getComputedStyle(p).overflowX) || (page.finished && parseFloat(p.style.width || p.style.minWidth) > screen.w)) return true; };
    let c = all('body *').filter((el) => shown(el) && el.getBoundingClientRect().right > screen.w + 4 && !inScroller(el));
    c = c.filter((el) => ![...el.children].some((k) => c.includes(k)));
    if (!c.length) add(id, null, `The page is ${wide}px wide on a ${screen.w}px screen`, view);
    c.slice(0, 6).forEach((el) => add(id, el, `Reaches ${Math.round(el.getBoundingClientRect().right)}px on a ${screen.w}px screen`, view));
  }
  /** A row of tabs or menu links that slides sideways, with some of them out of view. On a phone people expect that. On a tablet there's room to wrap. */
  function hiddenRows() {
    const rows = all('body *').filter((el) => {
      const c = getComputedStyle(el); if (!/auto|scroll/.test(c.overflowX) || el.scrollWidth <= el.clientWidth + 8 || !shown(el) || hiddenFromAll(el)) return false;
      return !/carousel|slider|swiper|slick|splide|glide|marquee|ticker|gallery/i.test(el.className?.baseVal ?? el.className) && !(page.finished && [...el.querySelectorAll('[style]')].some((k) => parseFloat(k.style.width || k.style.minWidth) > TABLET.w)); // moves by design, or sized by a script for a laptop
    });
    rows.filter((el) => !rows.some((o) => o !== el && el.contains(o))).slice(0, 6).forEach((el) => {
      const items = [...el.querySelectorAll('a[href], button, [role=tab], [role=button], label')].filter((k) => shown(k) && !k.querySelector('img,picture,video') && clean(k.textContent) && clean(k.textContent).length <= 40), edge = el.getBoundingClientRect();
      if (items.length < 3) return;
      const tops = items.map((k) => { const r = k.getBoundingClientRect(); return r.top + r.height / 2; }); if (Math.max(...tops) - Math.min(...tops) > 12) return; // not one row
      if (items.reduce((n, k) => n + clean(k.textContent).length, 0) < clean(el.textContent).length * 0.8) return; // a table, code or cards that happen to hold links
      const away = items.filter((k) => { const r = k.getBoundingClientRect(); return r.left + r.width / 2 > edge.right || r.left + r.width / 2 < edge.left; }); if (!away.length) return;
      add('tabletFit', el, `${away.length} of ${items.length} are out of view until you slide the row sideways: ${cut(away.map((k) => clean(k.textContent)).join(', '), 90)}`, 'tablet', { sev: 0.7 });
    });
  }
  /** Text or buttons that start on the screen and get sliced off at its edge, with no way to scroll to the rest. */
  function cutOff(id, screen, view) {
    const edge = (el) => { // where the element is sliced, and whether by the page itself or by a box inside it
      for (let p = el.parentElement; p; p = p.parentElement) {
        const c = getComputedStyle(p);
        if (/auto|scroll/.test(c.overflowX) && p !== doc.body && p !== doc.documentElement) return null;
        if (page.finished && parseFloat(p.style.width || p.style.minWidth) > screen.w) return null; // a script sized this for the laptop view we opened it in
        if (c.animationName !== 'none' || /carousel|slider|swiper|slick|splide|glide|marquee|ticker/i.test(p.className?.baseVal ?? p.className)) return null; // moves by design
        if (/hidden|clip/.test(c.overflowX)) return p === doc.body || p === doc.documentElement ? { x: screen.w, page: true } : { x: Math.min(screen.w, p.getBoundingClientRect().right) };
      }
      return null;
    };
    const found = [], check = (el, rects) => {
      if (hiddenFromAll(el) || getComputedStyle(el).textOverflow === 'ellipsis' || getComputedStyle(el).animationName !== 'none') return;
      if (!rects.some((q) => q.right > 60 && q.width > 4)) return;
      const e = edge(el); if (!e) return;
      const q = rects.find((x) => x.width > 4 && x.height > 4 && x.left >= -4 && x.left < e.x - 8 && x.right > e.x + 8); if (!q) return;
      if (e.page) found.push(el); else if (view === 'phone' && unsure.cut.length < 5) unsure.cut.push(cut(name(el) || clean(el.textContent), 60));
    };
    textNodes().forEach((el) => { const range = doc.createRange(); check(el, [...el.childNodes].filter((n) => n.nodeType === 3 && clean(n.data).length > 1).flatMap((n) => { range.selectNodeContents(n); return [...range.getClientRects()]; })); });
    all('button, input:not([type=hidden]), select, textarea').filter(shown).forEach((el) => { if (!found.includes(el)) check(el, [el.getBoundingClientRect()]); });
    found.filter((el) => !found.some((o) => o !== el && o.contains(el))).slice(0, 6).forEach((el) => add(id, el, `Cut off at the edge of a ${screen.w}px screen, with no way to scroll to the rest`, view));
  }
  /** Large photos and videos, with their place on the page. */
  function photos(least = 20000) {
    return all('body *').slice(0, 6000).flatMap((el) => {
      const c = el.matches('img,video,canvas,[data-sl-embed]') ? null : getComputedStyle(el).backgroundImage; if (c !== null && (!/url\(/.test(c) || /url\(["']?(data:|[^)]*\.svg)/i.test(c))) return [];
      const r = el.getBoundingClientRect(); if (r.width * r.height < least || r.height < 30 || !shown(el)) return [];
      return [{ el, left: r.left, right: r.right, top: r.top + win.scrollY, bottom: r.bottom + win.scrollY }];
    });
  }
  function contrast(view, screen) {
    const count = { unsure: 0, measured: 0, faint: 0 }, pics = photos(), onPics = new Map();
    const overPic = (el) => { const r = el.getBoundingClientRect(), y = r.top + win.scrollY; return pics.some((p) => p.left < r.right && p.right > r.left && p.top < y + r.height && p.bottom > y && !el.contains(p.el)); };
    test('contrast', () => {
      const groups = new Map();
      for (const el of textNodes()) {
        if (el.closest('[disabled],[aria-disabled=true]')) continue;
        const cs = getComputedStyle(el), px = parseFloat(cs.fontSize), large = px >= 24 || (px >= 18.66 && +cs.fontWeight >= 700), need = large ? 3 : 4.5;
        if (rgba(cs.webkitTextFillColor || cs.color)[3] === 0 || (cs.textShadow !== 'none' && (cs.textShadow.match(/rgba?\([^)]*\)/g) || ['']).some((x) => !x || rgba(x)[3] > 0.05))) { count.unsure++; continue; }
        // Quick look using ancestors, then confirm likely failures with what is really behind the text.
        const quick = behind(ancestors(el));
        if (quick === 'faded') { count.unsure++; continue; }
        const fgc = rgba(cs.color);
        const near = overPic(el);
        if (typeof quick !== 'string' && !near && ratio(over(fgc, quick), quick) >= need && getComputedStyle(el).position === 'static') { count.measured++; continue; }
        const r0 = [...el.childNodes].find((n) => n.nodeType === 3 && clean(n.data).length > 1); const range = doc.createRange(); range.selectNodeContents(r0);
        let r = range.getClientRects()[0]; if (!r) continue; if (r.left >= screen.w || r.right <= 0) continue; // parked off screen, such as a closed menu
        win.scrollTo(0, r.top + win.scrollY - screen.h / 2); r = range.getClientRects()[0];
        const x = r.left + Math.min(r.width / 2, 40), y = r.top + r.height / 2;
        const stack = doc.elementsFromPoint(x, y), at = stack.findIndex((s) => s === el || el.contains(s));
        if (at < 0) { count.unsure++; continue; } // covered, clipped or off screen
        const bg = behind(stack.slice(at));
        if (bg === 'photo' || bg === 'video') {
          // A dark or light layer over the photo can make the text safe whatever the photo shows.
          const [dark, light] = [[0, 0, 0, 1], [255, 255, 255, 1]].map((c) => tint.reduceRight((under, top) => over(top, under), c)), [a, b] = [dark, light].map((c) => ratio(over(fgc, c), c));
          if (a >= need && b >= need && (lum(fgc) > lum(light) || lum(fgc) < lum(dark))) { count.measured++; continue; }
          const k = clean(el.textContent).toLowerCase(); if (k.length > 2 && !spotted.has(k)) { spotted.add(k); onPics.set(el, `${hex(over(fgc, [255, 255, 255, 1]))} text on a ${bg}${bg === 'video' ? ', so what’s behind it keeps changing' : ''}`); }
        }
        if (typeof bg === 'string') { count.unsure++; continue; }
        const fg = over(fgc, bg), q = ratio(fg, bg);
        if (q >= need - 0.005) { count.measured++; continue; }
        if (!(view === 'phone' && page.phone ? page.phone.finished : page.finished) && page.scripted && unstyled(el, cs)) { count.unsure++; continue; } // its real color may come with a script we didn't run
        if (q < 1.2) { // practically invisible. It may be hidden on purpose, so it's named in the report but never scored.
          const words = clean(el.textContent);
          if (near || !(view === 'phone' ? sure : settled) || el.closest('[aria-hidden=true]') || !/\p{L}{3}/u.test(words) || (fgc[3] < 0.3 && px >= 48)) { count.unsure++; continue; } // decoration, or we may have misread it
          count.faint++; if (!unsure.faint.some((f) => f.text === cut(words, 70))) unsure.faint.push({ text: cut(words, 70), colors: `${hex(fg)} on ${hex(bg)}` });
          continue;
        }
        count.measured++;
        const k = hex(fg) + hex(bg) + need;
        if (!groups.has(k)) groups.set(k, { el, n: 0, sev: q / need >= 0.9 ? 0.4 : q / need >= 0.65 ? 0.7 : 1, note: `${hex(fg)} on ${hex(bg)} is ${(Math.floor(q * 100) / 100).toFixed(2)}:1, needs ${need}:1` });
        groups.get(k).n++;
      }
      // Hint text inside empty form boxes has its own color.
      for (const el of all('input[placeholder],textarea[placeholder]')) {
        const hint = clean(el.placeholder); if (!hint || el.value || el.disabled || hiddenFromAll(el) || !shown(el) || /^(hidden|submit|button|checkbox|radio|range|color|file)$/.test(el.type)) continue;
        const r = el.getBoundingClientRect(); if (r.left >= screen.w || r.right <= 0 || r.width < 20) continue;
        const cs = getComputedStyle(el, '::placeholder'), c = rgba(cs.color), see = c[3] * (cs.opacity === '' ? 1 : +cs.opacity), bg = behind(ancestors(el)), px = parseFloat(cs.fontSize) || 16, need = px >= 24 ? 3 : 4.5;
        if (see < 0.05) continue; // hidden on purpose, for a label that moves
        if (typeof bg === 'string') { count.unsure++; continue; }
        const fg = over([c[0], c[1], c[2], see], bg), q = ratio(fg, bg); if (q < 1.1) { count.unsure++; continue; }
        count.measured++; if (q >= need - 0.005) continue;
        const k = 'hint' + hex(fg) + hex(bg); if (!groups.has(k)) groups.set(k, { el, n: 0, sev: q / need >= 0.9 ? 0.4 : q / need >= 0.65 ? 0.7 : 1, note: `The hint “${cut(hint, 40)}” is ${hex(fg)} on ${hex(bg)}, which is ${(Math.floor(q * 100) / 100).toFixed(2)}:1, needs ${need}:1` });
        groups.get(k).n++;
      }
      win.scrollTo(0, 0);
      [...onPics].slice(0, 12).forEach(([el, note]) => add('onPhoto', el, note, view));
      groups.forEach((g, k) => { if (reported.has(k)) return; reported.add(k); add('contrast', g.el, g.note + (g.n > 1 ? ` (${g.n} places)` : ''), view, { n: g.n, sev: g.sev }); });
    });
    const looked = count.unsure + count.measured + count.faint;
    state.onPhoto = pics.length ? 'ran' : state.onPhoto || 'na';
    if (!looked) state.contrast ??= 'na'; else if (count.measured / looked < 0.5) delete state.contrast; // mostly unreadable to us, so not checked
    if (count.unsure >= unsure.overImage) Object.assign(unsure, { overImage: count.unsure }); unsure.measured = Math.max(unsure.measured, count.measured);
  }
  /** Is this text still in the browser's own color, so the site hasn't given it one? */
  function unstyled(el, cs) { const c = rgba(cs.color); return el.closest('a') ? /^0,0,238,|^85,26,139,/.test(c + ',') : c[0] + c[1] + c[2] === 0; }
  function ancestors(el) { const a = []; for (let p = el; p; p = p.parentElement) a.push(p); return a; }
  // Color painted by a wide shadow or a ::before/::after layer can't be read from the element itself.
  function painted(s, c) {
    if (/ \d{3,}(\.\d+)?(e\+\d+)?px/.test(c.boxShadow)) return true;
    return ['::before', '::after'].some((x) => { const q = getComputedStyle(s, x); return q.content !== 'none' && q.content !== 'normal' && /absolute|fixed/.test(q.position) && (rgba(q.backgroundColor)[3] > 0.02 || q.backgroundImage !== 'none' || q.boxShadow !== 'none') && parseFloat(q.width) * parseFloat(q.height) > 3000; });
  }
  /** Is this the box of a photo that slides as you scroll? Those are parked out of view until their part of the page comes up. */
  function drifts(s) {
    if (!drift.has(s)) drift.set(s, !s.matches('html,body,main') && s.childElementCount < 6 && [...s.children].some((k) => getComputedStyle(k).position === 'fixed' && [k, ...k.querySelectorAll('img,video,div')].slice(0, 5).some((m) => (m.matches('img,video') || /url\(/.test(getComputedStyle(m).backgroundImage)) && m.getBoundingClientRect().width > s.getBoundingClientRect().width * 0.6)));
    return drift.get(s);
  }
  function behind(stack) {
    const layers = tint = [];
    for (const s of stack) {
      if (s.matches('video,[data-sl-embed]')) return 'video'; if (s.matches('img,picture,canvas') && !/\.svg/i.test(s.currentSrc || s.src || '')) return 'photo';
      if (s.matches('img,svg,svg *')) return 'image';
      if (drifts(s)) return 'photo';
      const c = getComputedStyle(s);
      if (+c.opacity < 0.99 || c.mixBlendMode !== 'normal' || (c.filter !== 'none' && c.filter)) return 'faded';
      if (/url\(/.test(c.backgroundImage) && !/gradient|url\(["']?(data:|[^)]*\.svg)/i.test(c.backgroundImage) && s.getBoundingClientRect().height > 40) return 'photo';
      if (c.backgroundImage !== 'none' || c.borderImageSource !== 'none' || painted(s, c)) return 'image';
      const b = rgba(c.backgroundColor); if (b[3] > 0) layers.push(b); if (b[3] > 0.99) break;
    }
    return layers.reduceRight((under, top) => over(top, under), blank());
  }
  /** The color of an empty page: white, or near-black on a site that says it is always dark. */
  function blank() {
    if (empties.has(doc)) return empties.get(doc);
    const d = doc.createElement('i'); d.style.cssText = 'background:Canvas!important;display:none!important'; doc.documentElement.append(d);
    const c = win.matchMedia('(forced-colors: active)').matches ? null : rgba(win.getComputedStyle(d).backgroundColor); d.remove(); // forced colors are the visitor's own, not the site's
    empties.set(doc, c?.[3] === 1 ? c : [255, 255, 255, 1]); return empties.get(doc);
  }
  return { info, jumps, spots, handled: page.facts.handled, scripts: page.facts.scripts, settled: !!page.finished, exact: settled && sure, url: page.url, title, hits, state, menu, links, linkEls, contact, fonts, h1Font, shapes, trusted, unsure, lively, embeds: page.facts.embeds, dark: page.facts.dark };
}

async function size(frame, s) {
  frame.style.width = s.w + 'px'; frame.style.height = s.h + 'px';
  frame.contentWindow.scrollTo(0, 0);
  frame.contentDocument.body?.getBoundingClientRect();
  await wait(150);
}

/** How serious a problem is here, from 0 to 1: one near miss costs far less than the same problem all over the site. */
const SPREADS = ['altMissing', 'noName', 'noLabel', 'noKeyboard', 'focusHidden', 'brokenLinks', 'lorem', 'tapTiny', 'tinyText', 'altPoor', 'vagueLinks', 'deadHref', 'lostJump', 'smallLaptop'];
function severity(id, hits) {
  const worst = Math.max(...hits.map((h) => h.sev ?? 1)), n = hits.reduce((t, h) => t + (h.n || 1), 0);
  if (id === 'contrast') return worst * (n === 1 ? 0.6 : n < 5 ? 0.8 : 1);
  return SPREADS.includes(id) ? worst * (n === 1 ? 0.7 : n < 5 ? 0.85 : 1) : worst;
}

/** Checks that need more than one page, then groups everything by suggestion. */
/** Before a jump link is called lost, looks in the site's own script files for its name. `read` gets a file's text, or null if it couldn't be opened. */
export async function readScripts(pages, read) {
  const lost = pages.flatMap((p) => p.jumps.flatMap((j) => { const to = pages.find((q) => sameKey(q.url, j.to)); return to?.settled && !j.acts && !j.ids.some((i) => to.spots.has(i) || p.handled.has(i) || to.handled.has(i)) ? [p, to] : []; }));
  await Promise.all([...new Set(lost)].map(async (p) => {
    const files = await Promise.all(p.scripts.slice(0, SCRIPTS).map(read));
    p.unread = p.scripts.length > SCRIPTS || files.includes(null); // then we can't be sure, so the link isn't judged
    files.forEach((t) => t && mentioned(t).forEach((n) => p.handled.add(n)));
  }));
}
const SCRIPTS = 25;
export function combine(pages, homeUrl, links) {
  const hits = pages.flatMap((p) => p.hits), checks = {};
  // For each check: 'ran' on every page it applies to, 'part' on only some, 'none' at all, or 'na' if there was nothing to look at.
  for (const id of Object.keys(CHECKS)) {
    const ran = pages.filter((p) => p.state[id] === 'ran').length, lost = pages.filter((p) => !p.state[id]).length;
    checks[id] = { state: lost ? (ran ? 'part' : 'none') : ran ? 'ran' : 'na', missed: lost / (ran + lost || 1) };
  }
  const set = (id, state, missed = state === 'none' ? 1 : 0) => (checks[id] = { state, missed });
  ['dupTitle', 'navChanges', 'noHome', 'headingMix'].forEach((id) => set(id, 'none')); // these need pages to compare
  if (pages.length < 2) { set('dupTitle', 'na'); set('noHome', 'na'); } // one page has nothing to clash with
  if (pages.length > 1) {
    set('dupTitle', 'ran'); set('noHome', 'ran');
    const by = {}; pages.forEach((p) => p.title && (by[p.title] ||= []).push(p));
    Object.values(by).filter((g) => g.length > 1).forEach((g) => g.forEach((p) => hits.push({ id: 'dupTitle', page: p.url, note: `Title: “${p.title}”` })));
    const menus = pages.filter((p) => p.menu.length > 1), count = {};
    menus.forEach((p) => { const k = [...new Set(p.menu)].sort().join('|'); (count[k] ||= []).push(p); });
    set('navChanges', menus.length > 1 ? 'ran' : 'na'); set('headingMix', pages.length > 2 ? 'none' : 'na');
    const usual = Object.values(count).sort((a, b) => b.length - a.length)[0];
    if (usual && usual.length >= 2) {
      const u = new Set(usual[0].menu);
      menus.forEach((p) => { const m = new Set(p.menu), same = [...m].filter((x) => u.has(x)).length; if (same / Math.max(u.size, m.size) < 0.6) hits.push({ id: 'navChanges', page: p.url, note: `Menu here: ${cut([...m].join(', '), 140)}` }); });
    }
    pages.forEach((p) => { if (!sameKey(p.url, homeUrl) && !p.links.some((l) => sameKey(l, homeUrl))) hits.push({ id: 'noHome', page: p.url, note: '' }); });
  }
  // Compare pages with each other, using only pages whose styles loaded.
  const heads = pages.filter((p) => p.h1Font), byFont = {}; heads.forEach((p) => (byFont[p.h1Font.toLowerCase()] ||= []).push(p));
  const main = Object.values(byFont).sort((a, b) => b.length - a.length)[0];
  const vague = pages.filter((p) => p.trusted && !p.exact).length;
  if (heads.length > 2) { set('headingMix', vague ? 'part' : 'ran', vague / pages.length); if (main.length > heads.length / 2) heads.filter((p) => !main.includes(p)).forEach((p) => hits.push({ id: 'headingMix', page: p.url, note: `${p.h1Font} here, ${main[0].h1Font} on most pages` })); }
  const kinds = new Map(); pages.forEach((p) => p.shapes.forEach((s) => { const k = kinds.get(s.shape) || new Map(); if (!k.has(s.text)) k.set(s.text, { ...s, page: p.url }); kinds.set(s.shape, k); }));
  if (checks.buttonMix.state === 'ran' && pages.reduce((n, p) => n + p.shapes.length, 0) < 3) set('buttonMix', 'na');
  const used = [...kinds.values()].filter((k) => k.size > 1); // one odd button isn't a pattern
  if (used.length > 2) used.forEach((k) => [...k.values()].slice(0, 2).forEach(({ shape, ...s }) => hits.push({ id: 'buttonMix', view: 'desktop', ...s, note: `Corners are ${shape}` })));
  const fonts = [...new Map(pages.flatMap((p) => p.fonts)).values()];
  if (fonts.length > 3) hits.push({ id: 'manyFonts', page: homeUrl, note: `Found: ${fonts.join(', ')}` });
  if (pages.length) { set('noContact', 'ran'); if (!pages.some((p) => p.contact)) hits.push({ id: 'noContact', page: homeUrl, note: '' }); }
  const { dead, unsure, untested, tested } = links;
  set('brokenLinks', !tested && !untested ? 'na' : tested && !unsure.size && !untested ? 'ran' : tested ? 'part' : 'none', (unsure.size + untested) / (tested + untested || 1));
  pages.forEach((p) => p.links.forEach((l) => { if (dead.has(l)) hits.push({ id: 'brokenLinks', page: p.url, view: 'desktop', ...p.linkEls.get(l), note: typeof dead.get(l) === 'string' ? `Goes to ${l}, which opens but says “${cut(dead.get(l), 60)}”` : `Goes to ${l} (error ${dead.get(l)})` }); }));
  // Jumps can only be judged on pages we opened, and only for sure once that page's scripts have run.
  let sure = 0; const unsureJumps = new Set();
  pages.forEach((p) => p.jumps.forEach((j) => {
    const to = pages.find((q) => sameKey(q.url, j.to)); if (!to) return;
    const byScript = j.ids.some((i) => p.handled.has(i) || to.handled.has(i)) || p.unread || to.unread; // a script on the page looks out for this link, so the click may do something else
    if (j.ids.some((i) => to.spots.has(i))) sure++; else if (to.settled && !j.acts && !byScript) { sure++; hits.push({ id: 'lostJump', ...j.hit }); } else unsureJumps.add(p.url);
  }));
  set('lostJump', unsureJumps.size ? (sure ? 'part' : 'none') : sure ? 'ran' : 'na', unsureJumps.size ? unsureJumps.size / pages.length : 0);
  const order = Object.keys(CHECKS), groups = new Map();
  hits.forEach((h) => { if (!groups.has(h.id)) groups.set(h.id, []); groups.get(h.id).push(h); });
  const findings = [...groups].map(([id, h]) => ({ id, sev: severity(id, h), hits: h, pages: [...new Set(h.map((x) => x.page))] })).sort((a, b) => order.indexOf(a.id) - order.indexOf(b.id));
  // Only say something works if it was checked everywhere and nothing turned up.
  const measured = pages.reduce((n, p) => n + p.unsure.measured, 0), over = pages.reduce((n, p) => n + p.unsure.overImage, 0), cutUnsure = pages.some((p) => p.unsure.cut.length);
  const good = order.filter((id) => checks[id].state === 'ran' && !groups.has(id) && CHECKS[id].good && !(id === 'contrast' && (over / (over + measured) > 0.1 || pages.some((p) => p.unsure.faint.length))) && !(id === 'overflow' && cutUnsure) && !(id === 'tabletFit' && (groups.has('overflow') || pages.some((p) => p.unsure.tablet))) && !(id === 'focusHidden' && pages.some((p) => p.unsure.focus)) && !(id === 'noKeyboard' && pages.some((p) => p.unsure.clicks || !p.trusted)) && !(id === 'noViewport' && (groups.has('overflow') || checks.overflow.state !== 'ran')))
    .map((id) => (id === 'contrast' && over ? `Text stands out clearly from its background in all ${measured} places we could measure` : CHECKS[id].good));
  return { findings, good, checks, jumps: [...unsureJumps], ideas: pickIdeas(pages.map((p) => p.lively).filter(Boolean)) };
}
