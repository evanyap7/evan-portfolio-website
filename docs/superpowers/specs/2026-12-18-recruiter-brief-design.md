# The 60-second summary page: design

Date: 2026-12-18. Status: approved by Evan on 2026-12-18.

## Why

A recruiter often gives a portfolio about a minute. On evanyap.com today, a laptop visitor has to scroll about 12
screens to reach Experience, and the first screen says nothing about Evan's role at Univers, the degree, the
graduation date or the scholarship.

Evan wants a recruiter to finish that minute knowing two things, in Evan's words: "that I'm well qualified and that
I know what I'm doing".

## What it is

One page at `evanyap.com/brief` that shows Evan's experience, education and awards on a single laptop screen, with
the resume and email one press away. Evan can paste the link into an application, an email or a LinkedIn message.
The home page also gets a button to it.

## Goals

- A recruiter who opens `/brief` on a laptop sees everything without scrolling, at 1440 by 800 and at 1280 by 720.
- It opens fast: no 3D, no snow, no animation that has to finish before the page can be read.
- It makes sense to someone who has never seen the home page.
- Every fact on it is already on the home page, word for word where it can be.
- The home page offers it without crowding the hero.

## Not doing

- No projects and no big headline numbers on this page. Evan asked for both to go: "remove my projects also i think
  the numbers are abit scuffed". The projects stay one press away, through "See the full site".
- No new facts, claims or figures.
- No tailored versions (`/quant`, `/ai`) and no visitor tracking. Both were separate ideas and are not part of this.
- No change to the resume PDF.

## Would make it a failure

- A fact on the page that disagrees with the home page or the resume. Recruiters cross-check.
- The phone number anywhere on it.
- The page being slow or blank for a moment on a phone on mobile data.
- The home page hero getting more crowded, or its pitch being pushed about, on short laptop screens.

## What is on the page

Evan approved this layout from a mockup ("yes this looks good"): the dark boxes of mockup B, with the full awards
list of mockup A.

```
 (portrait)  EVAN YAP                                [ Email me ] [ Download resume ]
             Engineering student, SUTD · AI consultant intern, Univers

 +--------------------------+ +-------------------+ +----------------------------+
 | Experience               | | Education         | | Awards                     |
 | AI Business Consultant   | | SUTD, B.Eng. and  | | All in 2026                |
 | Intern, Univers          | | M.Sc.             | |                            |
 | Aug 2026 to now          | | Graduating May    | | People's Choice            |
 |                          | | 2030              | | Indigitous #HACK SG        |
 | - Built a research agent | |                   | | Top 9 of 250+              |
 |   that my supervisor and | | B.Eng. Engineering| | QwenWork x Hashmeta AI     |
 |   three teammates use.   | | Systems and       | | Hackathon                  |
 |   The Senior Director    | | Design.           | | Top 5 of 100               |
 |   approved it for        | | M.Sc. Technology  | | Corporate Website Revamp   |
 |   further work.          | | Entrepreneurship. | | Challenge                  |
 | - Built a deck builder   | | ----------------- | | 2nd place                  |
 |   for the company.       | | STEP Scholarship. | | Vietnam's Grand Challenge  |
 | - Coaching a C-level     | | 1 of 6.           | | Hackathon                  |
 |   executive on using AI  | |                   | |                            |
 |   in their daily work.   | |                   | |                            |
 | ------------------------ | |                   | |                            |
 | Founder, EvanYapFitness. | |                   | |                            |
 | Coached 30 paying        | |                   | |                            |
 | clients online, Sept     | |                   | |                            |
 | 2024 to Jan 2026.        | |                   | |                            |
 +--------------------------+ +-------------------+ +----------------------------+

 Looking for AI, software and quant internships.                 See the full site ->
 Part-time or remote from Feb 2027, full-time from Aug 2027.
```

Decided by Evan:

- Three boxes: Experience, Education, Awards. No projects, no big numbers.
- All four awards, each with its event.
- The page has its own link, and the home page has a button to it.
- On the home page the button reads "60-second summary" and sits beside "Play the game" at the bottom left of the
  hero (option B of the placement mockup).

The award figures "Top 9 of 250+" and "Top 5 of 100" stay, as they are the awards' own names. Evan saw them in the
approved mockup. Each event is named as the home page's Awards list names it. The one long name, "QwenWork x
Hashmeta AI One-Person Company Hackathon", may be cut to "QwenWork x Hashmeta AI Hackathon" if it does not fit, as
the mockup had it; the drift check names that one exception.

## The home page button

- Where "Play the game" shows (landscape, at least 1024 wide and 650 tall, with `:has()`), a "60-second summary"
  pill sits beside it, on the same line.
- Everywhere else (phones, upright tablets, short windows) the hero's top menu gets a fourth link, "Summary", after
  Contact. At 393 wide the four links end at 359px, so they fit.
- Only one of the two shows at a time.
- The slide-out menu gets "Summary" on every size, on the home page and on each project page. *(My call: someone
  who has already scrolled past the hero should still be able to reach it.)*
- The pitch must stay at least as clear of the name as it is today at 1280 by 650, 1440 by 800 and 1024 by 700. The
  new pill adds width on a line that already exists, not height.

## Approaches considered

1. **A plain page of its own at `/brief`, hand-written like the project pages. Chosen.** It loads only what it
   needs, works with JavaScript off, and a sent link lands straight on it. Its cost is that the facts are written
   twice, here and on the home page, so a check guards against the two drifting apart.
2. **A window over the home page, like the market game, opened by a link.** Dropped: a sent link would load the
   whole home page and its 3D first, which wastes the minute, most of all on a phone.
3. **A page that fills itself in from the home page when it loads.** Dropped: it is blank until the script runs, and
   it breaks quietly if the home page's markup changes.

Evan left the way of building it to me, so 1 is my call.

## Calls I made, for Evan to check

- **The address is `/brief`.** Short to type and to say.
- **It follows the look the visitor already chose** (Dark, Light or Christmas), and a first visit in December opens
  in Christmas, as every other page does. It has no snow, no string of lights and no drift: colours only.
- **No look switch and no Pause motion button on it.** Nothing on the page moves by itself.
- **Search engines are told not to list it** (`noindex`), and it is left out of the sitemap, so search results keep
  pointing at the home page. A sent link still works for anyone.
- **The share preview** (the card LinkedIn shows for a pasted link) reuses the site's picture and says
  "Evan Yap in 60 seconds".
- **The portrait is the plain photo** (`img/evan-600.jpg`), small and round, not the hero's cut-out.
- **On a phone the boxes stack**: Experience, then Education, then Awards, with the two buttons above them. A phone
  scrolls; only a laptop has to fit on one screen.
- **"Email me" does what it does on the home page**, through the same script, so the address is not written into
  the page for scrapers.
- **Headings are real headings**, with no small capital label above them.
- **The page has no rail and no slide-out menu.** Evan's name at the top and "See the full site" both go to the home
  page. That keeps it to one screen.

## Left to the builder

- Exact sizes and spacing, and how the page fits one screen at 1280 by 720.
- Which of the site's stylesheets the page loads, and whether it needs one of its own.
- How the drift check reads the home page's facts.
- What happens between 650 and 720 tall on a laptop: scrolling is fine there.

## Checks

- **Facts cannot drift.** A check fails if a name, date or figure on `/brief` is not also on the home page: the
  role and company, "Aug 2026", "three teammates", "30 paying clients", "Sept 2024" and "Jan 2026", both degrees,
  "May 2030", "STEP Scholarship" and "1 of 6", each award and its event, and the availability line. Sentences may be
  shorter than the home page's, as in the sketch; names, dates and figures may not differ.
- **It fits.** No scrolling at 1440 by 800 and 1280 by 720, and no sideways scroll at any of the suite's 13 sizes.
- **It is usable.** Every button and link at least 44px tall, every text at least 4.5 to 1 against its ground in
  all three looks, and no phone number.
- **The home page still holds.** Exactly one way to the summary shows in the hero at each size, the pill is clear of
  everything around it, and the pitch is no closer to the name than before.
- **The links work.** The pill, the menu links and "See the full site" go where they say, and the resume link is
  the same file as the home page's.
- The whole browser suite still passes, locally and in CI. New checks wait for a drawn frame, never for a length
  of time, when what they read happens on a frame.

## Also updated

README (the page, and where its facts come from), and each project page's slide-out menu.
