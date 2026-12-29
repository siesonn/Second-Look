# How the code works

## Files

- `public/index.html`, `app.css`, `app.js`: the screens and the prompt.
- `public/checks.js`: every suggestion, with its priority, four feedback styles, reason and fix, plus the scoring. Edit wording here.
- `public/engine.js`: finds pages and measures a script-free copy of each one, at laptop, tablet and phone width, in the visitor's browser.
- `public/overlap.js`: finds text covered by other things, pictures that cover each other, and text that is out of line.
- `public/motion.js`: finds movement that works against visitors, and notes which lively touches a page already has.
- `public/ideas.js`: Ziggy's optional ideas and when each is offered. They are never scored.
- `public/self.js`: how to make each fix yourself, in plain words, for people who aren't using AI. Every check and idea needs an entry here.
- `public/crew.js`: drawings of the characters. Their names and jobs are under `AREAS` in `checks.js`.
- `public/_headers`: the security rules sent with each page.
- `worker.js`: the small server. It fetches public pages, because a browser isn't allowed to read other websites. It keeps nothing about a check and refuses private addresses. It also takes messages from the contact form, saves them in a private database, and emails the owner a copy if that's set up. It also keeps daily totals for the $15 offer.
- `wrangler.jsonc`: Cloudflare settings. The `BROWSER` binding opens sites built with JavaScript.
- `dev-server.mjs`: runs the tool on your own computer.

## Tests

They need Playwright installed globally (`npm install -g playwright`, then `npx playwright install chromium`).

- `node test/run.mjs`: the whole flow, against the made-up websites in `test/sites/`.
- `node test/offer.mjs`: the 3-page limit, and the $15 offer and its totals.
- `node test/keep.mjs`: a check that can't read any page keeps the last good report, and the score is read out with the report's heading.
- `node test/adding.mjs`: adding a page that is already listed, and links to things inside an AI tool.
- `node test/planted.mjs`: wording rules, phone settings, and small pages with one planted problem each. A careful version of the same page must not be flagged.

## Choices worth knowing

- **3 pages at a time.** `MAX_PAGES` in `app.js` sets how many pages a free check covers. Up to `CLOSELY` pages is a full check, where every page that needs it is opened in Cloudflare's browser. If `MAX_PAGES` is raised above that, bigger checks become a quick overview, where only the home page is.
- **The $15 offer is a test.** Nothing is for sale yet. The button says "Coming soon", and `offer()` in `worker.js` adds to a daily total of how often the offer is seen and clicked. Nothing about the visitor or their website is sent or kept.
- **Page finding.** Up to 200 pages are listed, from links and the site map.
- **Missing scores.** An area shows no score when under 70% of it could be measured. There's no overall score when under 80% of everything could be.
- **Tablet size.** The laptop copy is laid out again at 820px, so it opens nothing extra. When a site sends phones a different page, the report says to look on a tablet instead of guessing.
- **AI tools.** `AIS` in `public/app.js` lists the tools whose links can’t be checked, and where each one puts finished sites online. Add new tools there.
- **Phone version.** Pages are also requested the way a phone would, because some website builders send phones a different page.
- **Nearly invisible text** (under 1.2 to 1) is named but not scored, because it could be hidden on purpose.
- **Lines that touch.** Two lines count as running into each other only when their real letters do. `letters()` in `overlap.js` measures each word.
- **Links inside links.** `settle()` in `worker.js` marks them before a page is saved, because saving splits them into empty pieces that would look nameless.
- **Since your last check.** Scores are compared only when the pages, the kind of check and the rules match. Raise `RULES` in `app.js` when checks or scoring change.
- **Links that go nowhere** are skipped when nobody can see them. Links in a closed menu, or that only phones show, still count.
- **Who the site is for** is kept in the browser with that site's address, so another site starts empty.
- **The first three fixes.** `topFixes()` in `app.js` picks them: critical first, then the highest severity, never "Your call".
- **Dark versions.** `lightOnly()` in `engine.js` makes sure the light version of a site is measured, whatever the visitor's device is set to. The report says when there's a dark version it didn't check.
- **Text without its colors yet.** On a page read before its scripts ran, text still in the browser's default color isn't judged as faint, because a script may color it later. `unstyled()` in `engine.js` spots it.
- **Contrast themes.** The measured copy keeps the website's own colors, while Second Look follows the visitor's theme.
- **Logo.** It blinks twice when the page opens, and makes a sound only when tapped. It stays still for people who ask for less motion.
- **Free plan limits.** Cloudflare's free plan allows one browser page every 10 seconds and 10 minutes a day, so the tool waits between pages.

## Known limits

- A site that shows its home page for every wrong address isn't reported.
- A jump link to a missing section on another page isn't checked.
- A "not found" page with an ordinary heading and title is missed.
- Small misalignments are missed on purpose, to avoid false alarms.
