# News navigation, theme intro and fine-line hero

Local continuation on `design/zagvar-3`, 2026-11-30 (Asia/Ulaanbaatar).

## Implemented

- Navbar previously gated the news menu on `posts.length > 0`. The permanent
  “Мэдээ / Медиа” menu and dock item now open `/news`, whose existing loading,
  empty, error/retry and published-item states remain intact. Homepage news
  cards still appear only when published content is available.
- Intro dust uses the active theme's pigment with pearl highlights. The dark
  curtain, bloom and tagline use the same theme tokens. Official logo geometry
  and white lockup, timing, once-per-session behavior and skip remain intact.
  A cached 700-style table is rebuilt only at mount/theme changes. Mutation,
  visibility and RAF cleanup are retained.
- Home slide's empty desktop right column now holds a rising fine-wire sheet:
  38 contours, 12 subtle ribs, three traveling highlights. Sixteen-second
  breathing and thirteen-second light motion use CSS; no frame React updates.
  It pauses during intro, slider pause, hidden tab and offscreen; reduced motion
  is static. It is hidden below 1024px so it cannot crowd the copy. Other slides
  and the optional calculator-panel layout are preserved.

## Review and verification

Independent designer reviewed the lead's navigation/intro source and actual
Ember hero/intro screenshots. The lead reviewed the designer's SVG/lifecycle
and inspected the screenshots. No unresolved Critical/High findings.

- Targeted ESLint: Navbar, SectionDock, IntroParticles, IntroJourney,
  PromotionSlider and HeroLineArt — passed.
- `npm run build` in `frontend/` — passed (2393 modules). Existing Browserslist
  age/chunk-size warnings remain.
- Focused Playwright suite `../test-plans/news-intro-hero-qa.cjs` — passed.
  Five fresh-session themed intros produced five distinct sampled particle RGB
  means. All five hero screenshots keep copy/art in separate columns.
- News menu visible and navigable with empty, failed and published-news data;
  mobile menu route verified. Widths 390, 1024, 1280 and 1440: no horizontal
  overflow. Zero JS errors and zero mutating requests.
- Additional interaction run — passed: glints move, user pause stops them,
  scrolling offscreen pauses/resumes them, next slide removes art and previous
  slide restores it. Reduced motion skips intro and freezes SVG animation.
- `git diff --check` and QA script syntax — passed.

Screenshots and machine-readable reports:
`../design/zagvar-3/shots/news-intro-hero/` (`qa-results.json`,
`interaction-results.json`). The harness uses existing cached Playwright and
browser binaries (override `PLAYWRIGHT_MODULE` / `QA_BROWSER_PATH` elsewhere).
It defaults to QA port 5191; `QA_HERO_INTERACTIONS_ONLY=1` runs only interactions.
Public API GETs are allowlisted; news states are deterministic local fixtures.

No backend, production data, authentication, Facebook posting, commit, push or
deployment changes. User preview server 5186 remains running.
