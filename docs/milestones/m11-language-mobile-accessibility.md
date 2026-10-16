# Milestone 11: Language, mobile, accessibility

[All milestones](../04-milestones.md) · previous: [M10](m10-public-api.md) · next: [M12](m12-operability-security.md)

| | |
|---|---|
| Size | L |
| Depends on | M1 to M10: Every screen and every email template exists |
| Status | Not started on any stack |

## Goal

The cross-cutting UI requirements, done once the screens exist, with the tooling each stack has for them.

## In scope
- Section 7.6 / FR-NTF-02: English and Dutch UI from the profile locale with browser fallback; dates in the user's timezone, expense dates as calendar dates; currency formatting per locale; ICU plurals, no string concatenation; Dutch email templates.
- Section 7.7 / FR-EXP-05: phone breakpoint (bottom navigation, card lists, full-screen forms), camera capture in the receipt field, no horizontal scroll at 320 px; desktop with sidebar and a dense table (column visibility, sticky header). Dark mode is optional.
- Section 7.5: WCAG 2.2 AA with keyboard operation of forms, tables, dialogs and charts; axe on every page in e2e; a manual screen-reader pass of three core flows.
- All S1 to S15 have the empty, loading, error and "no results for these filters" states.

## Out of scope

Native apps, PWA and offline (deferred).

## New shared assets

Shared spec for golden path 3 (mobile viewport with a fake camera); axe runner and a keyboard-only runner for golden paths 2 and 4; a string-extraction check that fails on hard-coded UI text.

## Contracts to pin before starting

These are decided before any stack begins, and then live in `benchmark/e2e-shared` and the shared mocks (as M1's contracts do). Proposals, to be confirmed at the start of the milestone.

- **Locale resolution order:** profile, then browser, then English.
- **Message keys:** one naming convention, and the check that no visible string bypasses it.
- **Mobile viewport:** 390 by 844, and how the fake camera is provided to Playwright.
- **Axe settings:** the rule set, and the threshold (no serious or critical violation).
- **Keyboard-only runner:** which key sequences count for golden paths 2 and 4.

## Done means

Golden path 3 passes. Switching to Dutch changes every visible string, date and amount; a grep finds no untranslated string. Axe reports no serious or critical violation on any visited page. All states exist on every list screen.

## Numbers to record

Axe violation counts; effort to add a third language (files touched); hard-coded strings found by grep; mobile LCP.

## Where the stacks will differ

SSR-aware i18n (stacks 1, 4) versus client-only (2, 3, 5); email rendering of two languages on the edge.
