# Evan Yap: Portfolio

[![CI](https://github.com/evanyap7/evan-portfolio-website/actions/workflows/ci.yml/badge.svg?branch=main)](https://github.com/evanyap7/evan-portfolio-website/actions/workflows/ci.yml)

**Live:** <https://www.evanyap.com>

An Iron Man themed portfolio, built as **Editions**: the home page is a deck of paper sheets that slide up over a dark hero. Projects are Marks, numbered in order of importance. Three of them (the Trading System, Chaperone and E.G.O) have a stage and a suit, a 3D model you drag to turn; the other seven are an index below, a row each that opens in place (the last, "Other builds", gathers the smaller ones). Every project has its own page, and six of them (E.G.O, the research agent, the deck builder, Parallel Match, the Univers revamp and Chaperone) carry a full write-up: overview, how it works, trade-offs, evidence with its limits, my part, stack and links. Plain HTML, CSS and JavaScript as ES modules: no framework and no build step. The only npm packages are dev tools for the checks. three.js and the fonts load from CDNs. The site animates whatever the device's Reduce Motion setting says, and a Pause motion button stops everything that moves by itself.

![The hero: Evan's name set across the screen with his portrait standing in front of it, the pitch at the bottom left and the resume button at the top right](docs/hero.png)

![The Projects chapter: a picker of the three staged projects and a link to the rest, E.G.O's name set huge beside its suit, and the assistant answering a message in front](docs/projects.png)

## Highlights

- **A deck of sheets.** The hero stays put while the next sheet covers it and darkens it a little. The suit and its figures drift at their own rates. On a phone nothing floats: the opener keeps only the picker, the name and the suit, because the sheet right below repeats the figures.
- **Three stages, then an index.** Pick a staged project and its suit assembles from the code that draws it, then stands there to drag or turn with the arrow keys. Each one plays its project at work: beside its name on a wide screen, beside the suit on a tablet, between the name and the suit on a phone. Reading the index, the rail lights its "+7". The other projects are rows in "More projects": a row opens to that project's words, figures, stack and links, and the picker's "+7" goes straight there. On a phone or tablet, where one stage shows at a time, the other two staged projects are rows there too. A plain list of every project sits below the picker for browsers without it, and for crawlers.
- **A case study per project.** Claims are limited to what the repos show, and each page says what its numbers do not prove (a self-written eval set, synthetic data, no accuracy claim).
- **A suit under the pointer.** On load the name rises a word at a time and the portrait settles in front of it; the links above are there from the first frame. Move the pointer over the hero and it drags liquid ink across the portrait: a red and gold suit, its mask closed over the face, shows wherever the ink is, and the ink drains when the pointer rests. A tap on the portrait lays one blot. The ink is a small fluid simulation in WebGL2, fetched after the page has loaded; where the browser cannot run it, the suit shows through a circle that follows the pointer. Contact ends the page on the same portrait, and there the suit is seen whole, with the helmet open on the face: it spreads out from the arc reactor as you arrive.
- **Into a project's page.** In browsers with cross-document view transitions, the project's name on screen (an open row in the index, or the stage's name) becomes the title of its page as the page changes.
- **About, as a person.** No resume numbers: a statement that inks in a word at a time as you scroll to it, a 3D arc reactor that powers on when first seen (hold it to charge, let go to fire a pulse, drag it to spin), guitar strings you can run a pointer or a finger across and hear (a G chord, worked out in the browser as plucked strings, with no recording behind it; a button under them turns the sound off and on, and the choice is remembered), and one photograph, of the floorball team he captains. The looping drawings run only while on screen.
- **Three looks: Dark, Light and Christmas.** A switch in the hero, the rail, the menu and each project page changes the whole site, opening the new look in a circle from the button, and the choice is remembered on the device. Light turns the ground to a studio grey and the reading sheets to white, and keeps the Projects chapter and the reactor's plate dark, as stages. Christmas is the default for a first visit in December, and it reaches every section and page: the dark grounds turn a pine green (the hero, the Projects stage, the Toolkit and each project page, whose own colour stays in the lamp behind its suit), the paper warms and its accents go holly red, and whatever is chosen is red. A string of lights hangs along the top of the screen, pines stand at the foot of the hero, snow lies along the top of each sheet and falls across every page, and a drift lies at the foot of the screen. Sweep a mouse along the drift (or tap it) to roll a snowball, throw it, and stack three to build a snowman.
- **Made for a phone.** The 3D suit sets up a step at a time, each waiting for a pause between swipes, instead of holding the page for seconds at once. The progress line and the Experience timeline run on the scroll itself where the browser can. On a phone the top bar steps out of the way while you read down and comes back as you scroll up, and buttons give under a finger and spring back. The hero is one screen on every phone down to 320 wide: the pitch, the resume button and the email link are there without a scroll, and in Christmas the buttons stand above the snow at the foot of the screen.
- **A game about luck, for whoever wants it.** "Play the game", under the bar chart on the Trading System's sheet (and in the hero, on a wide screen with room for it), opens "Can you beat this market?" in a window over the page. Two sliders tune a trend-following rule (how far back to look, how long to hold) on three years of simulated prices, 54 settings in all. As they move, the chart and three figures follow: the best Sharpe ratio found so far, a beats-luck score (the deflated Sharpe ratio, ported from the Trading System's `quant/stats.py`, with neighbouring settings counted as fewer separate tries because they are nearly the same bet) and the attempts. "Lock in my best" runs the best setting on 100 possible next years of the same market and says what the prices were: random, each day's move drawn on its own, with no link to the days before and no drift, so there was nothing to find. Then it links the case study. Each market has a number, and an address with one (`/?seed=8231`) opens that market and its futures; the game shows no link to it. The game itself (its maths and interface) is fetched only when a button is pressed or a replay link is opened; if it cannot load, the button goes to the case study. What it does not show: it is one simulated market, with no trading costs and no crashes, and it shows how searching finds luck, not whether trend following works on real prices.
- **A Pause motion button.** In the hero, the rail, the menu and each project page: it stops the snow, the idle suit and reactor, the demos, the diagrams and every looping drawing, and the choice is remembered on the device. What a visitor moves themselves still moves.
- **Looping project diagrams** drawn as inline SVG, played only while on screen, each with a pause button.
- **A 60-second summary.** [`/brief`](brief.html) is a page to paste into an application or a message: my experience, education and awards in three boxes on one laptop screen, with the resume and email one press away (on a phone the boxes stack). Its names, dates and figures are copies of the home page's, and a browser check (`brief` in `tests/checks.js`) fails if a fact on it is not on the home page too. It follows the look the visitor chose in colours only, with no lights, snow or 3D, and search engines are told not to list it (`noindex`, and it is not in the sitemap), so search results keep pointing at the home page. The home page has two ways to it, and shows one at a time: on a wide laptop screen, a "60-second summary" button beside "Play the game" at the foot of the hero; everywhere else (phones, tablets, and laptop screens too narrow for that button to clear the portrait), "Summary" as the last of the links at the top of the hero. "Summary" is also the last link of the slide-out menu on every page that has one. Checks `briefWay` and `briefLink` hold this.
- **Tested in the browser.** [`/tests/`](tests/) loads the site at 13 sizes (320px to 1920px) and runs about 13,000 checks: section order, heading levels, no sideways scroll, 44px tap targets, WCAG contrast, focus rings, keyboard paths, that the page opens with nothing to press first, the hero and its suit, the picker, the market game and the project pages. It also runs with the device asking for Reduce Motion (ignored), with three.js blocked, with the hero's ink blocked, and with the market game blocked.

## How it was built

I designed and directed this site and built it with AI coding assistants, mainly Claude Code. The browser checks in [`/tests/`](tests/) are how I check what they write. The working notes, plans and specs from that process are kept in [`docs/superpowers/`](docs/superpowers/).

## Run it

Scripts are ES modules, so serve over HTTP:

```sh
python3 tests/serve.py 4173      # then open http://localhost:4173 (and /tests/ for the checks)
npm install                      # once: installs the git hooks and the browser-check runner
npm run check                    # JavaScript syntax, fast
npm run test:market              # the market game's maths, under node
npm run check:browser            # the full headless-Chrome suite, about 16 minutes
```

## Where things are

| Path | Holds |
| --- | --- |
| `index.html` | Main page: hero, About, Projects, Experience, Toolkit, Contact |
| `work/`, `case-studies/` | One page per project, and the trading agent case study |
| `css/` | `base.css` (tokens), `layout.css`, `home.css`, `editions.css` (the sheets and the Projects opener), `rail.css` (the one navigation, on every page: a rail down the left of a wide screen, a bar along the top of a narrow one), `project.css` (project pages and the write-up styles), `figures.css`, `lab.css` |
| `js/` | `main.js` starts everything; `motion.js`, `reel.js` + `scenes.js` (diagram player); `says.js` (a face that speaks when pressed: E.G.O's avatar, `img/ego-avatar.webp`, on its page); `pagemark.js` (on a project page, the line beside the way back, "Mark VIII of X" and its paint, and the rail's list of Marks with that page's lit, all read from `js/marks.js`) |
| `js/lab.js`, `js/helmet.js`, `js/ink.js`, `img/evan-holo.webp`, `img/evan-suit-mk7-mask.webp`, `img/evan-suit-mk7-mask-2x.webp` | The hero: the live page's state, the portrait cutout, the suit the pointer uncovers over it (a render of `models/hall/mark-7.glb` with its mask closed, at two sizes; Contact's `img/evan-suit-mk7.webp` is the same render with the helmet open), and the liquid ink it shows through (`js/ink.js`; `js/helmet.js` lays the ink, or moves the circle where the ink cannot run) |
| `js/marks.js`, `js/projects.js`, `js/deck.js` | The ten projects' data (a Mark with `stage` has a stage of its own, in that order; one without is a row in the index; one with a `shot` shows that picture of the project, a file in `img/previews`, under its links; give its `size` unless it is 1440 by 900; one with a `play` line has a "Play the game" button beside that line, under the picture, which opens the market game; a `role` that opens with a result, such as "2nd place · Strategy · 2026", has the result set apart on its index row), the picker, the index, and the sheets covering the hero |
| `js/kit.js`, `js/kitpick.js` | The Toolkit: its fold on a phone, and the project filter (a chip per project in `js/marks.js`, from each Mark's `stack`; GSAP, from the import map in `index.html`, adds the glide) |
| `js/finale.js` | Contact's entrance: the rows arrive in turn and the address decodes into place (GSAP's ScrambleText), and the portrait below suits up |
| `js/demo.js` | The Projects stage's demo: at every size, a Mark can play its project at work in front of the stage (the Trading System's curves and checks, E.G.O's exchange, Chaperone's gate deciding on an agent's action). The words are the ones on its plate in `img/art` |
| `js/about.js`, `js/strum.js`, `js/reactor.js`, `js/reactor-scene.js` | About's moving parts: the statement's words, the guitar strings and their sound (Web Audio; silent until the page has been clicked, as browsers require), and the arc reactor (page side and its three.js model) |
| `js/market-math.js`, `js/market-game.js`, `js/market-open.js`, `css/market.css`, `tests/market-math.test.js` | The market game: the maths (the simulated market, the rule, the Sharpe ratio and its deflated form, the 100 futures; plain numbers, so node tests them), the game itself, the window it opens in and its two buttons (the hero's and the sheet's, with the replay link), its styles (with the row at the foot of the hero that holds the game's button and the 60-second summary's), and the maths' unit tests |
| `css/themes.css`, `js/theme.js`, `js/snow.js` | The three looks: Light's and Christmas's colours (Dark is the page as the other stylesheets write it), the switches and the remembered choice, and Christmas's snow, drift and snowballs (fetched only in Christmas). A one-line script in each page's `<head>` names the look before the first paint |
| `js/suit.js`, `js/hall-*.js`, `js/quiet.js`, `models/hall/` | The live suit (code that forms into a 3D model, set up a step at a time in quiet moments) and the suit models |
| `brief.html`, `css/brief.css`, `js/brief.js` | The 60-second summary page (`/brief`): the page, which holds its facts (copies of the home page's), its layout (one screen on a laptop, stacked on a phone, and Christmas without the lights), and the one script, which fills in "Email me" from `js/config.js` |
| `img/`, `resume/` | Icons, logos, share image, resume PDF |

## Maintaining it

- **Email:** change `CONTACT_EMAIL` in `js/config.js`; every link and the copy button read from it.
- **Add a project:** the project updater (below) drafts this for a new GitHub repo. By hand: copy a page in `work/`, add a Mark to `js/marks.js` (without `stage` it is a row in the index; its `stack` is what the Toolkit's filter lights up; word a tool as the Toolkit does, or add the wording to `SAME_AS` in `js/kitpick.js`) and a card to `ul.work__grid` in `index.html` (both before "Other builds", which stays last), renumber what follows, fix the "Next project" loop, list it in `sitemap.xml`, and add it to `PAGES` in `tests/run.js` and `CARDS` in `tests/checks.js`.
- **Resume:** replace `resume/Evan-Yap-Resume.pdf`, with the phone number removed from the file itself (covering it with a box is not enough).
- **Share image:** recapture `img/og-v2.jpg` (1200 x 630) if the hero changes, under a new name each time, since `/img` is cached for a week.
- **Pictures:** browsers keep everything in `img/`, `models/` and `fonts/` for a week (`vercel.json`), so a picture that changes needs a new filename; saved over the old one, returning visitors keep seeing the old picture.
- **Design:** one hue (`--h`, arc blue) tints the whole palette; tokens live at the top of `css/base.css`. Type is Instrument Sans, Instrument Serif (italic accents) and Satoshi (the wordmark); code and HUD labels use the system monospace.

## Project updater

[`tools/updater/`](tools/updater/) keeps the site current from GitHub. A scheduled GitHub Action ([`project-updater.yml`](.github/workflows/project-updater.yml)) looks at my public repos. For a new repo, Claude drafts a Mark and a case-study page from the README: the card text, an overview, how it works, trade-offs, evidence and limits, how it was built, and a new suit and art plate. The page's figure is a looping step-by-step diagram that the writer builds from the "how it works" steps, in the same player as the hand-made pages. The writer inserts it before "Other builds" and renumbers the rest. Every figure in a draft has to appear in the README, and the draft has to pass the checks before it becomes a draft pull request. The pull request is sent to EGO (my Telegram assistant) for approval, and nothing goes live until I merge it.

The daily run does nothing until the repository variable `UPDATER_ENABLED` is `true`. A manual run (Actions, "Project updater") takes a repo name and a dry-run switch, which opens the pull request without asking EGO.

```sh
npm run test:updater             # the updater's unit tests
```

## Deploy

Static, served by Vercel from the repo root with `cleanUrls` on. The default branch on GitHub is `main`, and Vercel deploys it to production; other branches get previews.

## License

The code is [MIT](LICENSE). The writing, photos and resume are mine and are not covered by it.
