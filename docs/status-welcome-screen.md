# Welcome screen (approved design)

Reference: `docs/design/welcome-reference.webp` (approved, 941 × 1672). Branch: `feature/welcome-screen`.

## What was built

- **Where it appears.** The approved welcome screen is the signed-out root of the member app (`/app/`). The
  app bar and tabs are hidden on it, and it has no animation.
- **Live, accessible text.** The text is real text and the buttons are real links, with exactly the approved
  copy. "Connect. Intentionally." is the page's `h1`. The arrow is hidden from screen readers. Both buttons
  have a visible keyboard focus ring and are at least 44 px tall.
- **Where the buttons go.**
  - **Start connecting** opens `#/join`, the existing create-account form. A new member then continues
    into the existing profile onboarding.
  - **I already have an account** opens `#/signin`. After signing in, a member resumes their own account
    state (home, their match, onboarding where it was left).
- **Signed-in and deep links.** Signed-in members never see the welcome screen. A signed-out deep link
  (e.g. `#/rooms`) still asks to sign in and returns there afterwards.

## Layout

All sizes are measured in units of one reference pixel at the current screen height. The photograph fills
the height and keeps its proportions. Text and buttons sit over the same parts of the photo as in the
reference.

- **Phones.** On phones taller than the reference, type scales with the visible width (at most 8% larger,
  relative to that width, than in the reference). The text block is anchored to the bottom, as in the
  reference.
- **Desktop.** The design sits in a centred column the shape of the photograph, on the same deep plum.
- **Phones held sideways.** The full design scrolls rather than shrinking.
- **Safe areas.** iPhone safe areas are respected at the top and bottom.

## Assets (all stored locally, no external requests)

- **Background photograph:** `apps/web/public/assets/welcome-couple.webp`, 70 KB.
  - It was derived from the approved image itself. The baked-in wordmark, headline, subtitle, buttons and
    footer were removed by masked inpainting.
  - The plain plum gradient under the buttons was rebuilt from the image's own edge colours.
  - The couple, their expressions, complexion, clothing and blindfolds are the approved pixels.
- **Fonts:** `apps/web/public/assets/fonts/`, under the SIL Open Font License (licence files included).
  - **Crimson Text** SemiBold and SemiBold Italic: wordmark and headline.
  - **DM Sans**: supporting text and buttons.
  - Both are subset to Latin.

## Known differences from the reference

- **Typeface.** The reference's serif typeface is unidentified, so Crimson Text is the closest open-licensed
  match available. Sizes were calibrated to the reference's measured ink widths, within a few pixels at
  941 × 1672. The letterforms differ slightly; the italic is a little taller.
- **Area behind the lettering.** It is reconstructed, not original photography, because the reference has
  text baked into it. On the reference's proportions the text covers it. On taller phones the headline sits
  slightly lower, so a soft, smoothed patch of the sweater sleeve shows just above "Connect.". A clean
  original of the photograph, without text, would remove this.
- **Source resolution.** The photograph is only 941 × 1672 pixels, the reference's own resolution. On
  3× phone screens it is shown about 1.5–1.7× enlarged, so it is slightly soft compared with the crisp live
  text. A higher-resolution original would fix this too.

## Tests

Browser test `welcome: …` in `tests/ui/journey.test.ts` covers:

- the 360 × 780, 390 × 844 and 430 × 932 viewports at 3× density;
- exact copy;
- no external requests, with the photograph and fonts loaded from this server;
- no horizontal overflow, and buttons within the screen and at least 44 px tall;
- keyboard order, a visible focus ring, and Enter opening sign-up;
- the secondary button opening sign-in;
- a returning member resuming their account;
- a signed-in member never seeing the welcome screen.

The existing sign-up → onboarding test now starts from the welcome screen.

Screenshots: `tests/ui/screenshots/00-welcome-*.png`.
