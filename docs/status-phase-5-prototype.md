# Status report — Phase 5 prototype (web app and staff portal)

Date: 2026-12-09

## What this is
A working, dependency-free prototype of the member web app and the EverVow staff portal, served by the existing API. It exists so the whole journey can be clicked through and reviewed now. The production apps planned in the blueprint (Next.js web and admin, Expo mobile) still need an environment with package installs; they should reuse the same API, and this prototype doubles as a reference for their screens and copy.

## Run it
```bash
npm run demo
```
- Member app: http://localhost:8080/app/
- Staff portal: http://localhost:8080/staff/
- Every demo account's password: `demo password 2026` (synthetic, local only)
- Members: `amara@demo.test`, `daniel@demo.test` (verified, ready to match). Open one in a private window to play both sides.
- Staff: `lead@demo.evervow.test` (all roles) or one account per role: admin, verifier, scheduler, safety, moderator, weddings.

## Member app (`apps/web/public`)
Sign up (18+, consent) · onboarding (profile, 8-question questionnaire with importance, must-haves) · identity-check waiting screen · paused screen with resume · introduction behind "the veil" · love letters as correspondence · sealed decisions · availability · confirming the date · meeting code, check-ins and the help button · post-date decision · unveiling (the veil lifts) · relationship mode with prompts, milestones, EverVow Weddings and story consent · leave, block and report at every stage · past connections with Second Chance and feedback · safety page with trusted contact · content-free updates.

## Staff portal (`apps/admin/public`)
Areas appear only for roles that may use them: verification queue, date scheduling, safety alerts, feedback review, EverVow Weddings referrals, matching and background jobs, shared stories. A reason is required before anything loads; the API logs every view and action with it.

## Security notes
- Pages are served with a strict Content Security Policy (scripts and styles from the same origin only), `X-Frame-Options: DENY` and no-referrer; path traversal is refused.
- Member text is inserted with `textContent`, never as HTML.
- Sessions use an HttpOnly cookie on the web.

## Tests actually run
- `npm run test:all`: 113 tests passing (unit, database, API end-to-end).
- `npm run test:ui` (needs Playwright with Chromium; set `PLAYWRIGHT_MODULE` if it is not in `node_modules`): 2 browser tests passing — a new member signs up and onboards; two members and a staff lead go from introduction to unveiling entirely through the screens, with no browser script errors. Screenshots go to `tests/ui/screenshots/` (not committed). The browser tests are not yet part of GitHub's automatic checks.
- Screens were reviewed at phone width (430px) and desktop width (1280px).

## Known gaps
- No photo upload, push notifications, or real SMS/email for safety escalation.
- Time windows are entered in the browser's local time zone; venues and members are assumed to share it.
- Not yet tested with a screen reader; the structure uses labelled controls, landmarks, live regions and visible focus.
- Gender options are woman/man only in this prototype; confirm the options and wording with the launch community.
