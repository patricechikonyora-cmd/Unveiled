# Store launch checklist: Google Play and Apple App Store

Saved 21 December 2026. **Nothing has been submitted.** Store rules change, so check each linked page again before
submitting. Submission always needs the owner's approval, and store approval is never guaranteed.

## Decide first: could Pulse be treated as random or anonymous chat?

This is the biggest open risk for both stores.

- Apple: apps used primarily for random or anonymous chat are not allowed (guideline 1.2).
- Google Play: random and anonymous chat apps must block minors and meet the Child Safety Standards. Dating apps must
  do both anyway.
- In our favour: members choose who to invite, only verified members take part, first names are shown, messages are
  limited, and Pulse sits beside matchmaking.
- Against us: Home currently opens on Pulse by default, so a reviewer may meet it first.
- Options: open Home on My connection in the store version; describe Pulse clearly in the review notes; or leave
  Pulse out of the first Apple release. **Owner decision needed.**

## Costs

| Item | Cost |
|---|---|
| Google Play developer account | US$25, once |
| Apple Developer Program | US$99 a year (varies by region) |
| D-U-N-S number, for a business account | Free, according to Google |
| Hosting | Needed before launch; parked for now |

Choose the account type before paying. A new **personal** Google Play account must run a closed test with at least
12 testers for 14 days in a row before release. They can be volunteers. Business accounts need a D-U-N-S number.

## Requirements

| Requirement | Store | Where we are |
|---|---|---|
| Delete my account inside the app | Both | Done (You > Your data) |
| Report and block | Both | Done for matches and Pulse |
| Adults only | Both | Sign-up checks date of birth. Turn on Play Console's minor blocking; set Apple's age rating |
| Privacy policy, on a public page and in the app | Both | **Missing** |
| Terms that define and ban harmful content | Both | **Missing**, though the sign-up box already mentions terms |
| Published standards against child sexual abuse and exploitation | Google | **Missing** |
| Named child safety contact, and a process for reporting to authorities | Google | **Missing**: needs a real person |
| Web page for requesting account deletion | Google | **Missing** |
| Published contact details | Apple | **Missing** |
| Filter for objectionable text before it is posted | Apple | **Missing**: today's filter only protects identity and contact details |
| Reports answered promptly by real people | Both | **Missing**: tools exist, staff do not |
| Demo account and running server for the reviewer | Apple | Not set up |
| More than a repackaged website | Apple | Native app not started (`docs/decisions/0005-native-apps.md`) |
| Clearly different from other dating apps | Apple | Lead with letters first, one introduction at a time, photos last |
| Data safety form (Google), privacy labels (Apple) | Both | Not started; must match the privacy policy |
| Store name, description, screenshots | Both | Not started; retake `docs/screens`, which is out of date |

## Suggested order

1. Free now: draft the terms, privacy policy and child safety standards; build the public deletion and contact pages;
   add the objectionable-text filter; decide on Pulse.
2. Before real members: legal review, a real safety contact, identity-check provider, hosting.
3. Then: developer accounts, Android app, closed test, Google Play.
4. Last: iPhone app and Apple review.

## Official pages

- Apple review guidelines: https://developer.apple.com/app-store/review/guidelines/
- Apple fee and enrolment: https://developer.apple.com/programs/enroll/
- Google Play policy: https://support.google.com/googleplay/android-developer/answer/17190352
- Google child safety standards: https://support.google.com/googleplay/android-developer/answer/14747720
- Google account deletion: https://support.google.com/googleplay/android-developer/answer/13327111
- Google testing rule: https://support.google.com/googleplay/android-developer/answer/14151465
- Google fee: https://support.google.com/googleplay/android-developer/answer/6112435
