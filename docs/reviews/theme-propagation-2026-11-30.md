# Загвар 3 — site-wide theme continuation

Date: 2026-11-30 (Asia/Ulaanbaatar). Branch: `design/zagvar-3`. Local only.

## Scope and implementation

Completed the interrupted theme propagation from the Claude handoff. Ember, Sky,
Ocean, Emerald and Royal share the existing CSS tokens and theme resolver.
Light sections use stronger theme auroras and tinted glass; financials and
how-to-apply use dark theme bands; contact/footer use dark theme surfaces.
Primary actions, active navigation, figures, steps and form controls use theme
tokens. Shared `PageHero` supplies themed subpage headers.

Additional coverage found during review: news detail (including loading/missing/
error states), loan/trust document upload shells and onboarding controls.
Existing custom dark headers on product/promotion/chat/onboarding pages remain.
The entry URL's `theme` parameter now remains active through SPA navigation.
Only that parameter is retained, not the complete query or any upload token.
Without a valid entry override the live CMS theme still applies. Reloading a
destination URL that has no theme parameter selects the CMS theme again.

## Independent source review

The code-reviewer inspected the carried-over component changes and final CSS,
then reviewed the lead's additional news/upload/onboarding changes.

- No unresolved Critical, High or Medium findings.
- Loan and upload validation, tokens, expiration, submission and calculations
  remain unchanged. `TaskLoanForm` changes are presentation only; its embedded
  mode does not render the new public header.
- News detail retains body, source attribution, disclaimers and a single `h1`.
- New site-wide theme rules are scoped to the public surface; admin code was not
  modified. CTA white-text contrast is 4.78–4.83 across the five themes.
- Missing themed news/upload headers identified during review were fixed.

## Verification

The independent tester supplied the browser harness and initial build/lint and
visual checks; after that agent reached its usage limit, the lead completed the
final runs. Browser results are recorded in
`../design/zagvar-3/shots/themes-full/qa-results.json` and
`../design/zagvar-3/shots/themes-full/regression-results.json`.
The browser harness is `../test-plans/theme-browser-qa.cjs`.

Final results:

- `npm run build` in `frontend/`: passed (2391 modules). Existing Browserslist
  age and bundle-size warnings remain.
- Targeted `npx eslint` on all changed feature JS/JSX plus `PageHero.jsx`: passed.
  Unrelated `main.jsx`/concept files excluded; full legacy lint was not claimed.
- Browser matrix: 28 theme/page/viewport states plus six additional subroute
  smoke checks passed. Widths 1440 and 390; no horizontal overflow or JS errors.
  Published/missing/error news and loan/trust upload fixtures were local only.
- Form text and radio selection, calculator amount/method/schedule, FAQ mouse
  and keyboard, visible focus, login inputs, preview navigation/back: passed.
- Admin CSS scope simulation: font/background unchanged between Ember/Royal.
  This is not an authenticated admin workflow test.
- No mutating request was forwarded, no unhandled API endpoint remained.
- `node --check docs/test-plans/theme-browser-qa.cjs` and `git diff --check`: passed.

The initial harness incorrectly addressed a radio as a button (then its hidden
input rather than the visible label). Those harness errors were corrected; the
final regression run and matrix both exited 0. No application change was needed
for that selector correction. Full screenshots were captured before the final
assertion-only run and inspected by the lead (Emerald financials, Royal
calculator/news and Sky mobile calculator).

Run the harness from the repository root with Node. It uses the existing cached
Playwright/browser on this workstation; override `PLAYWRIGHT_MODULE` and
`QA_BROWSER_PATH` on another machine. `QA_BASE_URL` defaults to port 5191.
`QA_CHECKS_ONLY=1` skips screenshots, `QA_REGRESSIONS_ONLY=1` runs interactions
and the extra route checks only. Public GETs are allowlisted; mutating requests
are blocked. Fake `qa-*` fixtures never fetch a real customer token.

No production deployment, Facebook API calls, persistent-data changes, commit or
push are part of this continuation. External concept/main entrypoint changes
were preserved. The user's port 5186 server was left running; QA uses port 5191.
