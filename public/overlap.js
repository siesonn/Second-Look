// Finds words that something else sits on top of: two pieces of text that run into each other,
// or a button, box or photo covering part of a line. Works on the script-free copy of a page.
//
// Plenty of overlap is on purpose, so these are left alone: text on pictures and drawings, slides and pop-ups,
// layers that take turns in the same spot, faint background words, and bars that only cover text while you scroll.
const APART = '.swiper,.carousel,.slick-slider,.splide,.glide,.owl-carousel,.flickity-enabled,[aria-roledescription=carousel],[aria-roledescription=slider],dialog,[role=dialog],[role=alertdialog],[role=tooltip],[role=menu],[aria-modal=true],figure svg,select,input,textarea';
const NAMED_APART = /(^|[\s_-])(carousel|slider|slideshow|marquee|ticker|modal|popup|pop-up|lightbox|overlay|tooltip|dropdown|submenu|sub-menu|cookies?|consent|gdpr|sr-only|visually-hidden|screen-reader-text)/i;
const className = (el) => String(el.className?.baseVal ?? el.className ?? '');

/** Tells how an element sits on the page, or null if it is something to leave alone. */
function placer(win, scripted) {
  const memo = new Map();
  function place(el) {
    if (!el || el === el.ownerDocument.documentElement) return { fixed: false, see: 1, turn: 0 };
    if (memo.has(el)) return memo.get(el);
    const up = place(el.parentElement), c = win.getComputedStyle(el); let out = null;
    if (up && !el.matches(APART) && !NAMED_APART.test(className(el) + ' ' + el.id) && c.animationName === 'none' && c.visibility === 'visible' && !el.hasAttribute('hidden')) {
      const m = /^matrix\(([^)]+)\)/.exec(c.transform), [a, b] = m ? m[1].split(',').map(Number) : [1, 0];
      out = { fixed: up.fixed || c.position === 'fixed', see: up.see * +c.opacity, turn: up.turn + Math.abs(Math.atan2(b, a) * 180 / Math.PI) };
      // A script that placed this for a laptop leaves its numbers behind, and they mean nothing on a phone.
      if (/^matrix3d/.test(c.transform) || out.turn > 8 || out.see < 0.4 || (scripted && c.position !== 'static' && /(^|;)\s*(left|top|right|bottom|transform)\s*:[^;]*[1-9][\d.]*px/i.test(el.getAttribute('style') || ''))) out = null;
    }
    memo.set(el, out); return out;
  }
  return place;
}

/**
 * Runs `work` with everything that sticks while you scroll put back in its own place on the page. A bar that sticks to an
 * edge of the screen slides over whatever is passing, so what it covers depends on where we happened to scroll to.
 */
function unstuck(doc, win, work) {
  const bars = [...doc.querySelectorAll('body *')].filter((el) => win.getComputedStyle(el).position === 'sticky').map((el) => [el, el.getAttribute('style')]);
  bars.forEach(([el]) => { el.style.setProperty('position', 'relative', 'important'); el.style.setProperty('inset', 'auto', 'important'); });
  try { return work(); } finally { bars.forEach(([el, was]) => (was === null ? el.removeAttribute('style') : el.setAttribute('style', was))); }
}

/** Returns [{ el, by, sev, part }]: `el` is the text that can't be read properly, `by` is what is in the way. */
export const overlaps = (doc, win, screen, tools) => unstuck(doc, win, () => findOverlaps(doc, win, screen, tools));
function findOverlaps(doc, win, screen, { texts, shown, rgba, clean, scripted }) {
  const found = [], place = placer(win, scripted); let at = -1; // `at`: how far down we've scrolled
  const css = (el) => win.getComputedStyle(el);

  const block = (el) => { while (el.parentElement && el !== doc.body && css(el).display.startsWith('inline') && css(el).position === 'static' && !el.matches('button,[role=button]')) el = el.parentElement; return el; };
  const range = doc.createRange(), y0 = win.scrollY;
  /** The part of a line the letters really fill, without the empty space above and below them. */
  const ink = (r) => ({ left: r.left, right: r.right, top: r.top + r.height * 0.22 + y0, bottom: r.bottom - r.height * 0.22 + y0 });
  /** The same line with its tall and hanging letters (as in b and g). Two lines are compared with this one, so half-covered words count. */
  const full = (q) => { const more = (q.bottom - q.top) * 0.18; return { ...q, top: q.top - more, bottom: q.bottom + more }; };
  /** Where the tops and bottoms of a word's own letters are. "menu" is far shorter than "Bagel", though both take the same line. Null if the browser can't say. */
  const pen = doc.createElement('canvas').getContext('2d'), fonts = new Map();
  const letters = (el, word, r) => {
    if (!pen) return null;
    if (!fonts.has(el)) { const c = css(el); fonts.set(el, { font: `${c.fontStyle} ${c.fontVariantCaps === 'small-caps' ? 'small-caps ' : ''}${c.fontWeight} ${c.fontSize} ${c.fontFamily}`, change: c.textTransform }); }
    const { font, change } = fonts.get(el); pen.font = '1px serif'; pen.font = font; if (pen.font === '1px serif') return null;
    const m = pen.measureText(change === 'uppercase' ? word.toUpperCase() : change === 'lowercase' ? word.toLowerCase() : change === 'capitalize' ? word[0].toUpperCase() + word.slice(1) : word), tall = m.fontBoundingBoxAscent + m.fontBoundingBoxDescent, grow = r.height / tall;
    if (!(tall > 0) || !(m.actualBoundingBoxAscent + m.actualBoundingBoxDescent > 0) || grow < 0.5 || grow > 2) return null;
    const line = r.top + m.fontBoundingBoxAscent * grow + y0; return { top: line - m.actualBoundingBoxAscent * grow, bottom: line + m.actualBoundingBoxDescent * grow };
  };
  const lines = [], marks = [];
  for (const el of texts) {
    const at = place(el); if (!at || !shown(el)) continue;
    const c = css(el); if (rgba(c.webkitTextFillColor || c.color)[3] < 0.4 && c.backgroundClip !== 'text') continue;
    const words = clean(el.textContent).toLowerCase(), home = block(el);
    for (const n of el.childNodes) {
      if (n.nodeType !== 3 || !/[\p{L}\p{N}]/u.test(n.data)) continue;
      range.selectNodeContents(n);
      for (const r of range.getClientRects()) if (r.width > 6 && r.height > 6 && r.right > 0 && r.left < screen.w && (!at.fixed || r.top < screen.h * 0.3)) lines.push({ el, n, home, words, at, ...ink(r) });
    }
  }
  // Small buttons with a picture and no words, such as a menu icon.
  for (const el of doc.querySelectorAll('a[href],button,[role=button]')) {
    const at = place(el); if (!at || !shown(el) || clean(el.innerText)) continue;
    const r = el.getBoundingClientRect(); if (r.width > 72 || r.height > 72 || r.width < 12 || r.height < 12 || r.right <= 0 || r.left >= screen.w || (at.fixed && r.top > screen.h * 0.3)) continue;
    if (el.querySelector('svg,img,i,span,div')) marks.push({ el, home: el, words: null, at, left: r.left + r.width * 0.25, right: r.right - r.width * 0.25, top: r.top + r.height * 0.3 + y0, bottom: r.bottom - r.height * 0.3 + y0 });
  }
  /** Where each word is. A word set into a gap left for it, as in fancy headings, doesn't cover anything. */
  const each = new Map(), wordsOf = (l) => {
    if (!l.n) return [l]; if (each.has(l.n)) return each.get(l.n);
    win.scrollTo(0, 0); at = 0;
    const out = [...l.n.data.matchAll(/[^\s\u00a0]+/g)].slice(0, 400).flatMap((m) => { range.setStart(l.n, m.index); range.setEnd(l.n, m.index + m[0].length); return [...range.getClientRects()].map((r) => ({ ...ink(r), real: letters(l.el, m[0], r) })); });
    each.set(l.n, out); return out;
  };
  const touch = (a, b, text) => { const [m, n] = [a, b].map((l) => (text ? wordsOf(l).map((q) => ({ ...q, ...(q.real || full(q)) })) : wordsOf(l))); return m.some((p) => n.some((q) => Math.min(p.right, q.right) - Math.max(p.left, q.left) > 4 && Math.min(p.bottom, q.bottom) - Math.max(p.top, q.top) > 2)); };
  const solid = (el) => { const c = css(el); return el.matches('video,iframe,img[src*=".jpg" i],img[src*=".jpeg" i],[data-sl-embed]') || rgba(c.backgroundColor)[3] > 0.9; };
  const related = (a, b) => a === b || a.contains(b) || b.contains(a);
  /** Some builders color part of a paragraph by laying the same words over it again. */
  const repeats = (a, b) => !!a.words && !!b.words && a.words.includes(' ') && b.words.includes(a.words);
  const spot = (stack, el) => stack.findIndex((s) => s === el || el.contains(s));
  /** What is at a point on the page, front to back. Bars that stay put only count where they sit before any scrolling. */
  const stackAt = (x, y, still) => { const want = still || y < screen.h ? 0 : Math.round(y - screen.h / 2); if (at < 0 || (still && at) || y - at < 60 || y - at > screen.h - 20) { win.scrollTo(0, want); at = win.scrollY; } return doc.elementsFromPoint(x, y - at); };
  const add = (el, by, sev, part) => { const was = found.find((f) => f.el === el && f.by === by); if (!was) found.push({ el, by, sev, part }); else if (sev > was.sev) Object.assign(was, { sev, part }); };

  // 1. Two pieces of text, or text and an icon, in the same place.
  const all = [...lines, ...marks].sort((a, b) => a.top - b.top), reach = (q) => (q.bottom - q.top) * 0.18, tallest = Math.max(0, ...all.map(reach));
  for (let i = 0; i < all.length; i++) for (let j = i + 1; j < all.length; j++) {
    let a = all[i], b = all[j]; if (b.top - tallest > a.bottom + reach(a)) break;
    if ((!a.words && !b.words) || a.home === b.home || related(a.el, b.el) || a.words === b.words || repeats(a, b) || repeats(b, a)) continue;
    const text = a.words && b.words; if (text) [a, b] = [full(a), full(b)];
    const x1 = Math.max(a.left, b.left), x2 = Math.min(a.right, b.right), y1 = Math.max(a.top, b.top), y2 = Math.min(a.bottom, b.bottom), w = x2 - x1, h = y2 - y1;
    const low = Math.min(a.bottom - a.top, b.bottom - b.top); if (w < 5 || h < Math.max(2.5, low * 0.2)) continue;
    const size = (q) => (q.right - q.left) * (q.bottom - q.top); if (a.words && b.words && w * h > 0.8 * Math.max(size(a), size(b))) continue; // take turns in one spot
    if (!touch(a, b, text)) continue;
    // Look at a few points to be sure that both can really be seen there.
    let both = 0, n = 0;
    for (const fx of [0.2, 0.5, 0.8]) for (const fy of [0.3, 0.7]) {
      const x = x1 + w * fx, y = y1 + h * fy; if (x < 1 || x > screen.w - 1) continue; n++;
      const s = stackAt(x, y, a.at.fixed || b.at.fixed), ia = spot(s, a.el), ib = spot(s, b.el); if (ia < 0 || ib < 0) continue;
      const [lo, hi, top] = ia < ib ? [ia, ib, a] : [ib, ia, b];
      if (!s.slice(lo, hi).some((q) => solid(q) && !q.contains((top === a ? b : a).el))) both++;
    }
    if (!n || both / n < 0.5) continue;
    // Report the wider reading line as the one that suffers, and a heading before anything else.
    const weight = (q) => (!q.words ? -1 : q.at.fixed || q.el.closest('header,nav') ? 0 : q.el.closest('h1,h2,h3') ? 3 : q.el.closest('p,li') ? 2 : 1), [hurt, by] = weight(b) > weight(a) ? [b, a] : [a, b];
    const part = w / (hurt.right - hurt.left);
    add(hurt.el, by.el, h / low < 0.4 && part < 0.3 ? 0.5 : hurt.el.closest('h1,h2') || part > 0.4 ? 1 : 0.7, part);
  }
  // 2. A solid button, box or photo over part of a line.
  /** Something that stays put lower on the screen, such as a floating menu, only covers a line until the page is scrolled a little. */
  const furthest = doc.documentElement.scrollHeight - win.innerHeight;
  const passing = (el, l) => { while (el && css(el).position !== 'fixed') el = el.parentElement; const t = el ? el.getBoundingClientRect().top : 0; return t > screen.h * 0.3 && l.bottom - t < furthest; };
  for (const l of lines) {
    if (l.at.fixed || l.right - l.left < 14) continue;
    const from = Math.max(l.left, 1), to = Math.min(l.right, screen.w - 1), n = Math.min(24, Math.max(6, Math.round((to - from) / 8))), over = new Map(); let seen = 0, covered = 0, bar = false;
    for (let k = 0; k < 2 * n; k++) {
      const s = stackAt(from + ((k % n + 0.5) * (to - from)) / n, l.top + (l.bottom - l.top) * (k < n ? 0.2 : 0.8)), i = spot(s, l.el); if (i < 0) continue;
      const top = s.slice(0, i).find((q) => !related(q, l.el) && solid(q)); if (!top) { seen++; continue; }
      if (!place(top) || (place(top).fixed && (at > 0 || passing(top, l)))) { seen++; continue; }
      covered++; bar ||= place(top).fixed; const by = top.closest('a[href],button,[role=button]') || top; over.set(by, (over.get(by) || 0) + 1);
    }
    const part = covered / (2 * n); if (!covered || part < 0.08 || covered * (to - from) / n / 2 < 6) continue;
    if (seen / n / 2 < 0.1 && !(bar && l.el.closest('h1,h2,h3,p') && css(block(l.el)).position === 'static')) continue; // fully hidden usually means hidden on purpose, except under a bar at the top
    const by = [...over].sort((p, q) => q[1] - p[1])[0][0]; add(l.el, by, part > 0.25 || l.el.closest('h1,h2') ? 1 : 0.7, part);
  }
  win.scrollTo(0, 0);
  // One entry for each thing in the way and the block it covers.
  const out = []; found.sort((a, b) => b.sev - a.sev).forEach((f) => { const box = block(f.el); if (!out.some((o) => related(o.by, f.by) && block(o.el) === box)) out.push(f); });
  return out;
}

/** Pictures that cover part of another picture. Returns [{ el, by }]. Large ones that work as a backdrop are left alone. */
export const pictures = (doc, win, screen, tools) => unstuck(doc, win, () => findPictures(doc, win, screen, tools));
function findPictures(doc, win, screen, { shown, rgba, clean }) {
  const place = placer(win, false), out = [];
  const pics = [...doc.querySelectorAll('img,div,span,a,figure')].filter((el) => (el.localName === 'img' || (!clean(el.textContent) && /url\((?!["']?data:)/.test(win.getComputedStyle(el).backgroundImage))) && shown(el) && !el.closest('[aria-hidden=true]') && place(el) && !place(el).fixed).map((el) => { const r = el.getBoundingClientRect(); return { el, left: r.left, right: r.right, top: r.top + win.scrollY, bottom: r.bottom + win.scrollY, w: r.width, h: r.height }; }).filter((p) => p.w > 40 && p.h > 30 && p.w < screen.w * 0.6 && p.right > 0 && p.left < screen.w);
  for (let i = 0; i < pics.length; i++) for (let j = i + 1; j < pics.length; j++) {
    const a = pics[i], b = pics[j], x1 = Math.max(a.left, b.left), x2 = Math.min(a.right, b.right), y1 = Math.max(a.top, b.top), y2 = Math.min(a.bottom, b.bottom); if (x2 - x1 < 8 || y2 - y1 < 8) continue;
    const part = (x2 - x1) * (y2 - y1) / Math.min(a.w * a.h, b.w * b.h); if (part < 0.05 || part > 0.92) continue; // one inside the other is a badge or a frame
    const x = (Math.max(x1, 1) + Math.min(x2, screen.w - 1)) / 2, y = (y1 + y2) / 2; win.scrollTo(0, Math.max(0, y - screen.h / 2));
    const s = doc.elementsFromPoint(x, y - win.scrollY), ia = s.indexOf(a.el), ib = s.indexOf(b.el); if (ia < 0 || ib < 0) continue;
    if (s.slice(Math.min(ia, ib) + 1, Math.max(ia, ib)).some((q) => rgba(win.getComputedStyle(q).backgroundColor)[3] > 0.9)) continue;
    out.push(ia < ib ? { el: b.el, by: a.el } : { el: a.el, by: b.el });
  }
  win.scrollTo(0, 0); return out;
}

/**
 * Paragraphs that start well to the left of the edge the rest of the page shares, usually because a wrapper is missing.
 * Returns [{ el, gap }]. Only clear cases: the text above and below keeps to the edge, and nothing else starts where this does.
 * Indents, quotes, columns, centered text and full-width sections can all be on purpose, so they're left alone.
 */
export function strays(doc, win, screen, { texts, shown, clean }) {
  const place = placer(win, false), range = doc.createRange(), seen = new Set(), blocks = [];
  if (win.getComputedStyle(doc.body).direction === 'rtl') return [];
  for (const t of texts) {
    let el = t; while (el.parentElement && el !== doc.body && win.getComputedStyle(el).display.startsWith('inline')) el = el.parentElement;
    if (seen.has(el) || el === doc.body) continue; seen.add(el);
    const at = place(el); if (!at || at.fixed || !shown(el)) continue;
    range.selectNodeContents(el); const r = [...range.getClientRects()].filter((q) => q.width > 3 && q.height > 6); if (!r.length) continue;
    const c = win.getComputedStyle(el), left = Math.min(...r.map((q) => q.left)), right = Math.max(...r.map((q) => q.right)), box = el.getBoundingClientRect(); if (right <= 0 || left >= screen.w) continue;
    blocks.push({ el, left, right, top: box.top + win.scrollY, bottom: box.bottom + win.scrollY, size: parseFloat(c.fontSize), flush: /^(start|left|justify|-webkit-auto)$/.test(c.textAlign) && !/flex|grid/.test(c.display), words: clean(el.textContent), frame: !!el.closest('header,footer,nav,aside') });
  }
  blocks.sort((a, b) => a.top - b.top);
  const main = blocks.filter((b) => !b.frame), same = (a, b) => Math.abs(a - b) <= 6;
  if (main.length < 6) return [];
  const usual = main.map((b) => b.size).sort((a, b) => a - b)[main.length >> 1];
  const painted = (el) => { for (let p = el; p && p !== doc.body && !p.matches('main'); p = p.parentElement) { const c = win.getComputedStyle(p); if (c.position === 'absolute' || c.float !== 'none' || c.backgroundImage !== 'none' || !/^(rgba\(0, 0, 0, 0\)|transparent)$/.test(c.backgroundColor) || parseFloat(c.borderLeftWidth) || parseFloat(c.borderTopWidth)) return p; } return null; };
  return main.filter((b) => {
    const rest = main.filter((o) => o !== b && !b.el.contains(o.el) && !o.el.contains(b.el)), edge = Math.min(...rest.map((o) => o.left)); b.gap = Math.round(edge - b.left);
    // It has to start left of every other block, and that next edge has to be one the page really uses.
    if (!b.flush || b.gap < 40 || rest.filter((o) => o.flush && same(o.left, edge)).length < 4 || b.left < 0 || b.words.length < 40 || b.size > usual * 1.3) return false;
    if (b.el.closest('blockquote,figure,li,table,form,dl,pre') || !b.el.matches('p,div,span')) return false;
    if (blocks.some((o) => o !== b && !b.el.contains(o.el) && !o.el.contains(b.el) && Math.abs(o.left - b.left) <= 14)) return false; // others start there too, so it's a second edge
    if (blocks.some((o) => o !== b && !b.el.contains(o.el) && !o.el.contains(b.el) && Math.min(o.bottom, b.bottom) - Math.max(o.top, b.top) > 4)) return false; // side by side
    const wide = painted(b.el); if (wide && wide.getBoundingClientRect().width < screen.w * 0.98) return false; // a box of its own
    if (wide && !main.some((o) => o !== b && wide.contains(o.el) && same(o.left, edge))) return false; // a band of its own
    const first = (o) => o && main.filter((q) => Math.min(q.bottom, o.bottom) - Math.max(q.top, o.top) > 4).reduce((m, q) => (q.left < m.left ? q : m), o); // the left end of that row
    const near = (o) => o && o.flush && o.left <= edge + 60, i = main.indexOf(b), up = first(main.slice(0, i).reverse().find((o) => o.bottom <= b.top + 4)), down = first(main.slice(i + 1).find((o) => o.top >= b.bottom - 4));
    return near(up) && near(down) && b.top - up.bottom < 400 && down.top - b.bottom < 400;
  }).map((b) => ({ el: b.el, gap: b.gap }));
}
