// Looks at movement, hover effects and visual depth in the script-free copy of a page.
// Movement that works against visitors becomes a finding. What the page already has decides which ideas are offered.
const REDUCE = /\(\s*prefers-reduced-motion\s*(:\s*reduce\s*)?\)/g, NO_PREFERENCE = /\(\s*prefers-reduced-motion\s*:\s*no-preference\s*\)/g, CAN_HOVER = /\(\s*(any-)?hover\s*:\s*hover\s*\)/g;
const YES = '(min-width: 0px)', NO = '(max-width: 0px)';
const PARTS = [null, '::before', '::after'];
const SLIDES = '.swiper,.carousel,.slick-slider,.splide,.glide,.owl-carousel,.flickity-enabled,[aria-roledescription=carousel]';

/** Every rule on the page, including those inside media queries, layers and so on. */
function rules(doc) {
  const media = [], keyframes = new Map();
  const walk = (list) => { for (const r of list) { if (r.type === 4) media.push(r); if (r.type === 7) keyframes.set(r.name, r); else if (r.cssRules && r.type !== 1) walk(r.cssRules); } };
  for (const s of doc.styleSheets) { try { if (s.media.length) media.push(s); walk(s.cssRules); } catch {} }
  return { media: media.map((r) => ({ r, was: r.media.mediaText })), keyframes };
}
/** Acts out a device that does or doesn't ask for reduced motion, and that has a mouse. */
function device(media, reduced) {
  media.forEach(({ r, was }) => { const now = was.replace(NO_PREFERENCE, reduced ? NO : YES).replace(REDUCE, reduced ? YES : NO).replace(CAN_HOVER, YES); if (r.media.mediaText !== now) r.media.mediaText = now; });
}
const restore = (media) => media.forEach(({ r, was }) => { if (r.media.mediaText !== was) r.media.mediaText = was; });
const seconds = (v) => (/ms$/.test(v) ? parseFloat(v) / 1000 : parseFloat(v) || 0);
const nth = (list, i) => { const l = list.split(/,\s*/); return l[i % l.length]; };

function lengths(text, size, win) { // "10px" or "50%" in pixels
  const m = /(-?[\d.]+)(px|%|vw|vh|r?em)?/.exec(text || ''); if (!m) return 0;
  return +m[1] * ({ '%': size / 100, vw: win.innerWidth / 100, vh: win.innerHeight / 100, em: 16, rem: 16 }[m[2]] ?? 1);
}
/** What an animation does: how far it moves in pixels, how much it turns and grows, and how its brightness changes. */
function effect(rule, box, win, tone) {
  const frames = [...rule.cssRules].flatMap((k) => k.keyText.split(',').map((t) => ({ at: parseFloat(t), s: k.style }))).sort((a, b) => a.at - b.at);
  const xs = [], ys = [], turns = [], sizes = [], opacity = [], light = [];
  for (const { s } of frames) {
    const t = s.transform || '', args = (name) => new RegExp(`${name}\\(([^)]*)\\)`).exec(t)?.[1].split(',') || [];
    const both = args('translate'), three = args('translate3d'), own = (s.translate || '').split(' ');
    if (t || s.translate || s.left || s.right || s.marginLeft || s.top) {
      xs.push(lengths(args('translateX')[0] || both[0] || three[0] || own[0] || s.left || s.right || s.marginLeft, box.width, win));
      ys.push(lengths(args('translateY')[0] || both[1] || three[1] || own[1] || s.top, box.height, win));
    }
    const turn = args('rotate(?:Z|X|Y)?')[0] || s.rotate; if (turn) turns.push(parseFloat(turn) * (/turn/.test(turn) ? 360 : /rad/.test(turn) ? 57.3 : 1) || 0);
    const grow = args('scale(?:3d|X|Y)?')[0] || s.scale; if (grow) sizes.push(parseFloat(grow));
    if (s.opacity !== '') opacity.push(+s.opacity);
    if (s.visibility) opacity.push(s.visibility === 'hidden' ? 0 : 1);
    if (s.backgroundColor && !/var\(/.test(s.backgroundColor)) light.push(tone(s.backgroundColor));
  }
  const ends = frames.some((f) => f.at === 0) && frames.some((f) => f.at === 100); // a missing end means "the normal look"
  const spread = (l, rest) => { const v = ends ? l : [...l, rest]; return l.length ? Math.max(...v) - Math.min(...v) : 0; };
  return { distance: Math.max(spread(xs, 0), spread(ys, 0)), turn: spread(turns, 0), grow: spread(sizes, 1), opacity: ends ? opacity : opacity.length ? [1, ...opacity, 1] : [], light };
}
/** Times per second the brightness drops sharply and comes back. */
function flashes(fx, time, direction) {
  const drops = (l, by) => { if (l.length < 2) return 0; const loop = /alternate/.test(direction) ? [...l, ...l.slice(0, -1).reverse()] : [...l, l[0]]; let n = 0, high = loop[0]; for (const v of loop) { if (v > high) high = v; if (high - v >= by) { n++; high = v; } } return n; };
  return Math.max(drops(fx.opacity, 0.3), drops(fx.light, 0.1)) / (time * (/alternate/.test(direction) ? 2 : 1));
}

// Closed menus, hints and pop-ups are meant to be hidden until someone opens them.
const CLOSED = 'nav,dialog,[role=dialog],[role=menu],[role=tooltip],[role=tabpanel],[aria-hidden=true],[hidden],[popover],' + ['tooltip', 'popover', 'dropdown', 'submenu', 'sub-menu', 'mega-menu', 'megamenu', 'navigation', 'navbar', 'modal', 'drawer', 'offcanvas'].map((w) => `[class*="${w}" i]:not(html,body)`).join(',') + ',' + SLIDES;

/** Text that takes up room on the page but is invisible until a script or animation shows it. */
export function hiddenText(doc, tidy) {
  const win = doc.defaultView, walker = doc.createTreeWalker(doc.body, 4), blocks = new Map(), checked = new Map(); let node, total = 0, hidden = 0;
  const veil = (el) => { // the in-flow element that hides this one, null if visible, false if it doesn't count
    if (!el || el === doc.documentElement) return null; if (checked.has(el)) return checked.get(el);
    const c = win.getComputedStyle(el); let v;
    if (c.display === 'none' || el.matches(CLOSED)) v = false;
    else { const up = veil(el.parentElement); v = up !== null ? up : (/fixed|absolute/.test(c.position) ? (+c.opacity < 0.05 || c.visibility === 'hidden' ? false : null) : +c.opacity < 0.05 || c.visibility === 'hidden' ? el : null); }
    checked.set(el, v); return v;
  };
  while ((node = walker.nextNode())) {
    const el = node.parentElement, text = tidy(node.data); if (text.length < 2 || el.closest('script,style,noscript,template,svg,select')) continue;
    const r = el.getBoundingClientRect(); if (r.width < 20 || r.height < 8) continue;
    // A label inside a button that shows on hover isn't page text either.
    const by = veil(el); if (by === false || (by && by.parentElement.closest('a,button'))) continue;
    total += text.length; if (by) { hidden += text.length; if (!blocks.has(by)) blocks.set(by, el); }
  }
  return { share: total ? hidden / total : 0, hidden, total, blocks: [...blocks.values()] };
}

/** `t` holds the measuring helpers from engine.js. Runs last, because it briefly lets the page's own timing apply. */
export function motion(doc, page, t) {
  const win = doc.defaultView, { media, keyframes } = rules(doc), still = doc.querySelector('style[data-sl-still]');
  const out = { hits: [], unsure: false, moving: 0, big: 0, offered: null };
  const css = (el, part) => win.getComputedStyle(el, part), size = (el) => el.getBoundingClientRect();
  const tone = (c) => { const v = t.rgba(c); return v[3] < 0.1 ? 1 : t.lum(v); };
  still.disabled = true; device(media, false);
  try {
    const found = [];
    for (const el of [...doc.body.querySelectorAll('*')].slice(0, 5000)) {
      for (const part of PARTS) {
        const c = css(el, part); if (c.animationName === 'none' || (part && /^(none|normal)$/.test(c.content)) || !t.shown(el)) continue;
        c.animationName.split(/,\s*/).forEach((name, i) => {
          const rule = keyframes.get(name); if (!rule || nth(c.animationPlayState, i) === 'paused') return;
          const r = size(el), box = part ? { width: parseFloat(c.width) || r.width, height: parseFloat(c.height) || r.height } : r;
          const time = seconds(nth(c.animationDuration, i)), scrolls = !!c.animationTimeline && nth(c.animationTimeline, i) !== 'auto', count = nth(c.animationIterationCount, i);
          if (time < 0.05 && !scrolls) return;
          const fx = effect(rule, box, win, tone), area = box.width * box.height, endless = count === 'infinite' && !scrolls;
          const rate = scrolls ? 0 : flashes(fx, time, nth(c.animationDirection, i));
          const moves = fx.distance >= 10 || fx.turn >= 10 || fx.grow >= 0.1, blinks = fx.opacity.length > 1 && Math.max(...fx.opacity) - Math.min(...fx.opacity) >= 0.5;
          found.push({ el, part, i, area, endless, moves, blinks, flashing: rate > 3 && (endless || count * time * rate > 3) && area >= 21800, rate, big: area >= 2500 && (fx.distance >= 40 || (fx.turn >= 45 && area >= 10000) || (fx.grow >= 0.5 && area >= 10000) || (endless && moves)) });
        });
      }
    }
    out.moving = found.length;
    const marquees = [...doc.querySelectorAll('marquee')].filter(t.shown);
    const canStop = [...doc.querySelectorAll('button,[role=button],input[type=checkbox]')].some((b) => /\b(pause|stop)\b/i.test(t.name(b)));
    const once = (list) => { const kinds = new Map(); list.forEach((f) => { const k = f.el.localName + f.el.className; if (!kinds.has(k)) kinds.set(k, { ...f, n: 0 }); kinds.get(k).n++; }); return [...kinds.values()]; };
    once(found.filter((f) => f.flashing)).forEach((f) => out.hits.push(['flashing', f.el, `Flashes about ${Math.round(f.rate)} times a second`, { n: f.n }]));
    const nonstop = [...found.filter((f) => f.endless && !f.flashing && f.area >= 2500 && (f.moves || f.blinks)), ...marquees.map((el) => ({ el }))];
    if (nonstop.length && !canStop) { if (page.finished === false) out.unsure = true; else once(nonstop).forEach((f) => out.hits.push(['endlessMotion', f.el, f.blinks && !f.moves ? 'Fades in and out without stopping, and no pause button was found' : 'Moves without stopping, and no pause button was found', { n: f.n }])); }
    out.nonstop = nonstop.length;
    const big = found.filter((f) => f.big); out.big = big.length + marquees.length;
    out.offered = offers(doc, page, t, found);
    // The same page, on a device that asks for less motion.
    device(media, true);
    const stays = big.filter((f) => { const c = css(f.el, f.part); if (!t.shown(f.el) || c.animationName === 'none' || nth(c.animationPlayState, f.i) === 'paused') return false; const rule = keyframes.get(nth(c.animationName, f.i)); if (!rule) return false; const time = seconds(nth(c.animationDuration, f.i)), scrolls = !!c.animationTimeline && nth(c.animationTimeline, f.i) !== 'auto'; if (time < 0.05 && !scrolls) return false; const r = size(f.el), fx = effect(rule, r, win, tone); return fx.distance >= 10 || fx.turn >= 10 || fx.grow >= 0.1; });
    once([...stays, ...marquees.map((el) => ({ el, endless: true }))]).forEach((f) => out.hits.push(['motionForced', f.el, 'Still moves on a device set to reduce motion', { n: f.n, sev: f.endless ? 1 : 0.5 }]));
  } finally { restore(media); still.disabled = false; }
  return out;
}

/** The size of the largest words in a heading. The words are often in spans that set their own size, so the heading's own size can be one nobody sees. */
function headlineSize(h1, css) {
  const parts = new Map(), walker = h1.ownerDocument.createTreeWalker(h1, 4); let node, all = 0;
  while ((node = walker.nextNode())) { const n = node.data.trim().length, r = node.parentElement.getBoundingClientRect(); if (!n || r.width < 2 || r.height < 2) continue; const px = parseFloat(css(node.parentElement).fontSize); parts.set(px, (parts.get(px) || 0) + n); all += n; }
  return Math.max(0, ...[...parts].filter(([, n]) => n >= Math.min(4, all)).map(([px]) => px)); // a single oversized letter isn't a headline
}

/** What the page already does to feel lively, for the ideas section. */
function offers(doc, page, t, animated) {
  const win = doc.defaultView, css = (el, p) => win.getComputedStyle(el, p), all = [...doc.body.querySelectorAll('*')].slice(0, 5000).filter(t.shown), W = win.innerWidth;
  const area = (el) => { const r = el.getBoundingClientRect(); return r.width * r.height; };
  const vivid = (c) => { const v = t.rgba(c); return v[3] > 0.5 && Math.max(v[0], v[1], v[2]) - Math.min(v[0], v[1], v[2]) >= 60; };
  let shadows = 0, colors = false, pictures = 0; const bands = new Set();
  for (const el of all) {
    const c = css(el), r = el.getBoundingClientRect(), a = r.width * r.height, soft = c.boxShadow.replace(/rgba?\([^)]*, 0\)[^,]*/g, '');
    if (a >= 1500 && ((/\d/.test(soft) && c.boxShadow !== 'none' && !/inset/.test(soft)) || /drop-shadow/.test(c.filter))) shadows++;
    if ((a >= 1500 && vivid(c.backgroundColor)) || c.backgroundImage.includes('gradient') || (/^h[1-3]$/.test(el.localName) && vivid(c.color))) colors = true;
    if (a >= 10000 && (el.matches('img,svg,video,canvas,picture,[data-sl-embed]') || /url\(/.test(c.backgroundImage))) pictures++;
    if (r.width >= W * 0.9 && r.height >= 200) { if (c.backgroundImage !== 'none') bands.add(c.backgroundImage); else if (t.rgba(c.backgroundColor)[3] > 0.1) bands.add(c.backgroundColor); }
  }
  // Point at each kind of button and card, and see if anything changes.
  const targets = [...doc.querySelectorAll('a[href],button,[role=button],input[type=submit]')].filter((el) => { if (!t.shown(el) || el.disabled || el.closest('nav')) return false; const c = css(el), r = el.getBoundingClientRect(); return (r.height >= 28 && (t.rgba(c.backgroundColor)[3] > 0.1 || parseFloat(c.borderTopWidth) > 0 || c.backgroundImage !== 'none')) || (r.width * r.height >= 10000 && el.querySelector('img,h2,h3,h4,p')); });
  const kinds = new Map(); targets.forEach((el) => { const k = el.localName + el.className + '|' + (el.parentElement?.className || ''); if (!kinds.has(k)) kinds.set(k, []); kinds.get(k).push(el); });
  const look = (el) => PARTS.map((p) => { const c = css(el, p); return [c.boxShadow, c.backgroundColor, c.backgroundImage, c.backgroundPosition, c.color, c.borderTopColor, c.borderBottomColor, c.textDecorationLine, c.opacity, c.transform, c.translate, c.scale, c.filter, c.outlineStyle, c.width].join(); }).join();
  let react = 0, smooth = 0; still(doc, true);
  for (const els of [...kinds.values()].slice(0, 60)) {
    const el = els[0], line = []; for (let p = el; p && p !== doc.documentElement; p = p.parentElement) line.push(p);
    const near = [el, ...[...el.querySelectorAll('*')].slice(0, 12), el.parentElement, el.parentElement?.parentElement].filter(Boolean), before = near.map(look);
    line.forEach((p) => p.classList.add('sl-hover')); const changed = near.filter((n, k) => look(n) !== before[k]); line.forEach((p) => { p.classList.remove('sl-hover'); if (!p.getAttribute('class')) p.removeAttribute('class'); });
    if (changed.length) { react += els.length; still(doc, false); if (changed.some((n) => PARTS.some((q) => css(n, q).transitionDuration.split(',').some((d) => seconds(d.trim()) > 0.05)))) smooth += els.length; still(doc, true); }
  }
  still(doc, false);
  const h1 = [...doc.querySelectorAll('h1')].find(t.shown), body = [...doc.querySelectorAll('p,li')].filter((p) => t.shown(p) && p.textContent.trim().length > 40).map((p) => parseFloat(css(p).fontSize)).sort((a, b) => a - b);
  return { shadows, targets: targets.length, react, smooth, colors, pictures, bands: bands.size, tall: doc.body.scrollHeight > 1600, moves: animated.length > 0 || page.effects, ratio: h1 && body.length ? headlineSize(h1, css) / body[body.length >> 1] : 0 };
}
const still = (doc, on) => { doc.querySelector('style[data-sl-still]').disabled = !on; };
