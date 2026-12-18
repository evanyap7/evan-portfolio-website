# The 60-second summary page: implementation plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** A one-screen summary of Evan's experience, education and awards at `/brief`, and a way to it from the home page.

**Architecture:** `brief.html` is a hand-written page at the site's root with a stylesheet and a small script of its own; it does not load `js/main.js`, so it has no 3D, snow or menu. The home page's hero gets a "60-second summary" pill beside "Play the game" where that shows, and a "Summary" link in its top menu everywhere else. Browser checks compare the page's facts with the home page's.

**Tech stack:** Plain HTML, CSS and ES modules, no build step. Checks run in `tests/` through `npm run check:browser` (headless Chrome).

**Spec:** `docs/superpowers/specs/2026-12-18-recruiter-brief-design.md`. Read it first; this plan argues from it.

## Global Constraints

- No em dashes anywhere: code, comments, copy, commit messages.
- Evan is the sole author of every commit. No co-author trailer, no "Generated with" footer, no AI credit.
- Never the phone number, on any page.
- No new facts, claims or figures. Names, dates and figures on `/brief` match the home page; sentences may be shorter.
- No new dependencies and nothing added to `package.json`.
- Links between pages are written with `.html` (`brief.html` from the home page, `/brief.html` from other pages), as the project pages are: the local test server has no clean addresses. Vercel serves the page at `/brief`. The canonical and share addresses are `https://www.evanyap.com/brief`.
- Run `npm run check` before every commit and read its output. Never `--no-verify`.
- A check that reads something the page does on a frame waits with `drawn(win)`, never for a length of time.
- The main-page checks in `tests/run.js` `ALL` rely on their order. Judge a failure only from a run in `ALL`'s order.
- The existing `marketGame` checks pass unchanged.

## Review Focus

Each has its test in the task that owns the code.

1. **JavaScript off, or the page's script fails to load.** The summary is still whole, and "Email me" goes to the home page's Contact section. (Task 1, check 8.)
2. **A 320px-wide phone.** The hero's four top links are about 356px at today's padding. They stay on one line inside the screen, each still 44px tall. (Task 2, check 3.)
3. **A tablet or a landscape phone (768 by 1024, 852 by 393, 640 by 400).** The hero's top row already holds the role, the links and the look and pause buttons. The fourth link overlaps none of them. (Task 2, check 3.)
4. **A first visit in December.** `/brief` opens in Christmas colours, with no string of lights, no snow and no drift. (Task 1, check 10.)
5. **A link on `/brief` that leads nowhere** on the local server or on Vercel. Every same-site link answers. (Task 1, check 12.)

---

## Files

- Create `brief.html`: the page.
- Create `css/brief.css`: its layout. It also loads `css/base.css`, `css/layout.css` and `css/themes.css`.
- Create `js/brief.js`: sets "Email me" from `CONTACT_EMAIL` in `js/config.js`. Nothing else.
- Modify `index.html`: the hero's pill and link, and "Summary" in the slide-out menu.
- Modify `css/market.css`: the hero's foot row now holds two buttons.
- Modify `css/editions.css` if the four top links need less padding on a narrow phone.
- Modify `work/*.html` (10 files), `case-studies/trading-agent.html` and `tools/updater/templates/work-page.html`: "Summary" in the slide-out menu.
- Modify `tests/checks.js`, `tests/run.js`, `README.md`.

---

### Task 1: The summary page

**Files:**
- Create: `brief.html`, `css/brief.css`, `js/brief.js`
- Modify: `tests/checks.js` (new export `brief`), `tests/run.js`, `README.md`

**Interfaces:**
- Produces: the page at `/brief.html`. `<body class="brief">`, one `<h1>` reading `Evan Yap` that links to `/`, three `<section>` boxes each headed by an `<h2>`: `Experience`, `Education`, `Awards`. `a[data-contact-link]` for "Email me". Task 2 links to `brief.html`.

- [ ] **Step 1: Write the failing checks.** In `tests/checks.js` add `export async function brief(win)`, returning these results. `BRIEF_FACTS` is a constant beside it. Text is compared with every run of white space, including `&nbsp;`, as one space.

```js
const BRIEF_FACTS = [
  'Engineering student, SUTD', 'AI consultant intern, Univers',
  'AI Business Consultant Intern', 'Aug 2026', 'three teammates', 'Senior Director', 'C-level executive',
  'EvanYapFitness', '30 paying clients', 'Sept 2024', 'Jan 2026',
  'B.Eng. Engineering Systems and Design', 'M.Sc. Technology Entrepreneurship', 'May 2030',
  'STEP Scholarship', '1 of 6',
  'People’s Choice', 'Indigitous #HACK SG', 'Top 9 of 250+', 'Top 5 of 100',
  'Corporate Website Revamp Challenge', '2nd place', 'Vietnam’s Grand Challenge Hackathon',
  'Looking for AI, software and quant internships.', 'Part-time or remote from Feb 2027, full-time from Aug 2027.',
];
// The one event name the page may shorten (see the spec).
const BRIEF_QWEN = ['QwenWork x Hashmeta AI One-Person Company Hackathon', 'QwenWork x Hashmeta AI Hackathon'];
```

  Before relying on this list, confirm each string is on today's home page (`index.html`), with white space folded. If one is not, the home page wins: use its wording in the list and on the page, and name the change in the report.

  1. `brief: every fact is on the page and on the home page`: each of `BRIEF_FACTS` is in the page's text and in the text of `/index.html` (fetched and parsed); the page has one of `BRIEF_QWEN`, and the home page has the first.
  2. `brief: every figure on it is on the home page too`: every `/\d[\d,.]*\+?/` match in the page's `<main>` text is in the home page's text.
  3. `brief: no phone number`: no `tel:` link, and no `/\+65|\b[689]\d{3}[ -]?\d{4}\b/` in the text.
  4. `brief: it fits one screen, in every look`: only at 1440 by 800 and 1280 by 720. With `data-theme` set to `dark`, `light` and `xmas` in turn (then back to `dark`), `documentElement.scrollHeight <= innerHeight`.
  5. `brief: every text at least 4.5:1 on its ground, in every look`: the same three looks, with the file's contrast helpers.
  6. `brief: one h1, Evan Yap, and three boxes headed Experience, Education and Awards`: the `h2` texts are exactly those, in that order, and the page has no `h3` above an `h2` (the generic `headings` check also runs).
  7. `brief: the resume, the email and the full site are one press away`: the resume link's `href` ends `resume/Evan-Yap-Resume.pdf` and opens in a new tab; after `until`, `a[data-contact-link]` starts `mailto:`; the `h1` link and "See the full site" both go to `/`.
  8. `brief: without its script, Email me goes to the home page’s Contact`: in the fetched text of `/brief.html`, parsed, `a[data-contact-link]` has `href="/#contact"`.
  9. `brief: search engines are told not to list it, and the sitemap leaves it out`: `meta[name="robots"]` includes `noindex`; `/sitemap.xml` has no `brief`.
  10. `brief: colours only, in Christmas too`: with `data-theme="xmas"`, no `canvas`, `getComputedStyle(body, '::before').content` and `'::after'` are `none`, `document.getAnimations().length === 0`, and no resource entry ends `/js/main.js` or names `three`.
  11. `brief: the share card says Evan Yap in 60 seconds`: `document.title` and `og:title` are `Evan Yap in 60 seconds`; `og:url` and the canonical are `https://www.evanyap.com/brief`; `og:image` is the same address the home page's `og:image` has.
  12. `brief: every link on it leads somewhere`: a `fetch` of every same-origin `href` answers `ok`.
  13. `brief: on a narrow screen the boxes stack in order under the buttons`: below 1024 wide, each box starts at or below the end of the one before, and both buttons end above the first box.

  In `tests/run.js` add, beside `PAGE_CHECKS`:

```js
// The summary page: the generic checks that need no rail or menu, and its own.
const BRIEF_CHECKS = ['headings', 'removed', 'overflow', 'fonts', 'targets', 'palette', 'emDash', 'brief'];
```

  and to `EXTRA`: `...SIZES.map(([width, height]) => ({ width, height, src: '/brief.html', names: BRIEF_CHECKS }))` and `{ width: 1280, height: 720, src: '/brief.html', names: ['brief'] }`. If `palette` or `removed` turns out to assume markup the page has no reason to carry, leave that one out and say so in the report.

- [ ] **Step 2: Run them and see them fail.** Use a scratch copy (rsync the repo without `.git` and `node_modules`, symlink `node_modules`, change `PORT` in the copy's `tests/ci.mjs`, and narrow `SIZES` and `EXTRA` to the summary page). Run `node tests/ci.mjs`. Expected: `load timed out` or `FAIL` for every `brief:` line, since `/brief.html` does not exist.

- [ ] **Step 3: Write `brief.html`, `css/brief.css` and `js/brief.js`.** The content, order and wording are the sketch in the spec. Pinned:
  - `<head>` follows `work/chaperone.html`: the same icon, font preloads, `theme-color`, and the same inline script that sets `data-theme` before the first paint (a first visit in December is `xmas`). Title `Evan Yap in 60 seconds`. Description: `Evan Yap’s experience, education and awards on one screen.` `<meta name="robots" content="noindex">`. No `class="js"` script and no `js/main.js`.
  - The portrait is `img/evan-600.jpg`, round, with `alt=""` (the name is beside it), `width` and `height` set.
  - The top: the portrait, the `h1` (Satoshi 900, uppercase, as the hero's name), the line `Engineering student, SUTD · AI consultant intern, Univers`, then `Email me` (`<a class="pill" href="/#contact" data-contact-link>`) and `Download resume` (`<a class="pill pill--solid" href="resume/Evan-Yap-Resume.pdf" target="_blank" rel="noopener">` with the same hidden "(PDF, opens in a new tab)" words as the home page's).
  - Three boxes on `--card` with a `--line-2` border, in the proportions of the mockup (about 1.25 : 0.9 : 1.1). Each `h2` is clearly larger than the text under it; no small capital label above a heading.
  - The foot: the availability line and `See the full site` to `/`.
  - No rail, no slide-out menu, no look switch, no Pause motion button, no footer.
  - `css/brief.css` turns off what `css/themes.css` hangs on `body::before` and `body::after` in Christmas, for `body.brief` only.
  - At 1024 wide and up, in landscape, the page is one screen: it fits at 1280 by 720 and 1440 by 800 in all three looks. Below 1024 the boxes stack and the page scrolls.
  - `js/brief.js` imports `CONTACT_EMAIL` from `./config.js` and sets `href` on `[data-contact-link]`.

- [ ] **Step 4: Run the checks from Step 2 again.** Expected: `PASS` on every line for `/brief.html` at all 13 sizes and at 1280 by 720.

- [ ] **Step 5: README.** One bullet under the site's features (what the page is, that its facts are copies of the home page's and a check holds them together, that search engines are told not to list it) and one row in the files table for `brief.html`, `css/brief.css`, `js/brief.js`.

- [ ] **Step 6: Commit.** `npm run check`, then two commits: `test: checks for the 60-second summary page`, then `feat: a 60-second summary page at /brief`.

---

### Task 2: The ways in from the home page

**Files:**
- Modify: `index.html`, `css/market.css`, `css/editions.css` (if needed), `work/*.html`, `case-studies/trading-agent.html`, `tools/updater/templates/work-page.html`, `tests/checks.js` (new exports `briefWay`, `briefLink`), `tests/run.js`, `README.md`

**Interfaces:**
- Consumes: the page at `brief.html` from Task 1.
- Produces: in `index.html`, `<p class="hero__more">` in `#top .box`, holding the existing `button.hero__play` and then `<a class="pill hero__brief" href="brief.html">60-second summary</a>`; `<a class="box__brief" href="brief.html">Summary</a>` as the last link of `#top .box__nav`; `<li><a href="brief.html">Summary</a></li>` as the last item of `.menu__links` (`/brief.html` on every other page and in the updater's template).

- [ ] **Step 1: Measure today's pitch.** Before changing anything, in Dark, at 1280 by 650, 1440 by 800 and 1024 by 700, read the gap in px from the bottom of `#top .hero__title` to the top of the words of `#top .hero__lede` (a `Range` over its contents, as `marketGame` measures it). Write the three numbers into the report; Step 2 uses them.

- [ ] **Step 2: Write the failing checks.** `room` is `marketGame`'s: `innerWidth >= WIDE && innerWidth > innerHeight && innerHeight >= 650 && CSS.supports('selector(:has(*))')`.

  `export async function briefWay(win)`, run from the top of the page:
  1. `summary: exactly one way to it shows in the hero`: `shown(.hero__brief) !== shown(.box__brief)`, and the pill is the one shown exactly when `room`.
  2. With `room`: `summary: the pill reads 60-second summary, on Play the game’s line, at least 44px tall and clear of everything around it`: its text is exactly that; its top and height are within 1px of `.hero__play`'s; it starts at least 8px after Play ends; it overlaps none of the portrait, the pitch's words, the two actions, the three awards and the switches.
  3. Without `room`: `summary: the hero’s links end with Summary, on one line inside the screen, clear of the role and the switches`: the last link of `.box__nav` reads `Summary`; all four links share a top within 1px; the last ends at or before `innerWidth`; each is at least 44px tall; none overlaps `.box__role` or a shown `.theme`, `.theme-cycle` or `[data-motion-toggle]`.
  4. At 1280 by 650, 1440 by 800 and 1024 by 700: `summary: the pitch keeps its room under the name`: the gap of Step 1 is at least the number measured there, less 1px.
  5. `summary: both ways lead to the summary page`: each `href` attribute is `brief.html`.

  `export function briefLink(win)`: `menu: its last link is Summary, to the summary page`: `.menu__links` has exactly one link whose `href` ends `brief.html`, it reads `Summary`, and it is the last item.

  In `tests/run.js`: `'briefWay'` goes into `ALL` straight after `'marketGame'`; `'briefLink'` goes into `ALL` and into `PAGE_CHECKS` straight after `'menu'`.

- [ ] **Step 3: Run them and see them fail.** In a scratch copy, in `ALL`'s order, at 1280 by 650, 1440 by 800, 1024 by 700, 768 by 1024, 320 by 640 and 852 by 393. Expected: `FAIL` on every `summary:` line but the fourth, and on `menu: its last link is Summary` on every page.

- [ ] **Step 4: Build it.**
  - `index.html`: the markup under Interfaces. The pill is a plain link, so it shows with JavaScript off; `.hero__play` keeps its `hidden` attribute and its script.
  - `css/market.css`: `.hero__more` takes the place `.hero__play` has now (absolute, at the left of the foot of the hero, 30px higher in Christmas), as a row with a 12px gap, under the same `@supports` and `@media` conditions. The pitch makes room whenever the row shows. `.hero__play` keeps `display: none` outside those conditions, so `marketGame`'s checks read it as before. `.box__brief` shows exactly where `.hero__more` does not.
  - The four top links fit on one line at 320 wide and beside the role and the switches from 600 to 1023 wide: tighten their padding or gap there if they do not. Each stays 44px tall.
  - "Summary" as the last item of the slide-out menu on `index.html`, the ten `work/*.html` pages, `case-studies/trading-agent.html` and `tools/updater/templates/work-page.html`.

- [ ] **Step 5: Run the checks from Step 3 again**, with `marketGame`, `hero`, `heroEntrance`, `pauseMotion`, `themes`, `menu`, `targets` and `overflow` in the same run. Expected: `PASS` on all of them.

- [ ] **Step 6: README.** Add the two ways in, and where each shows, to the bullet from Task 1.

- [ ] **Step 7: Commit.** `npm run check`, then: `test: checks for the ways to the summary from the home page`, then `feat: a 60-second summary button in the hero, and Summary in the menus`.

- [ ] **Step 8: The whole suite.** From a scratch copy of the committed tree, with the Mac kept awake: `CHECK_TIMEOUT_MS=1800000 caffeinate -i npm run check:browser`, then the same with `CI=1` (the runner's software-drawn browser). In the repo itself: `npm run test:updater` and `npm run test:market`. Expected: `PASS` on every line, 258 of 258 and 14 of 14. Put the raw last lines of each in the report, with any "failed requests" lines.
