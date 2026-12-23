# The iPhone app

Code: `apps/ios` (Swift, no third-party code). Two editions, as on Android:

- **Unveiled Preview**: the whole app with fictional people and no server. Runs on a virtual iPhone only.
- **Unveiled**: the real app. It needs a live server and refuses to build for the App Store without one.

**Apple does not allow an app to be put on a real iPhone from a file, as Android does.** Until there is a paid Apple
Developer account, try it on an iPhone through the live preview in Safari: Share, then Add to Home Screen.

## What is tested

On a virtual iPhone: the main screens, real touches, typing, swipe back, the save sheet, sign-in against the
server software, staying signed in, deleting an account, and the no-connection screen. The version for real phones is
built too, unsigned. Not tested: real iPhones, VoiceOver, and signing.
Discovery Rooms and The Haven still need a picture check on iPhone at the next run.

These tests need a Mac, which uses GitHub's free allowance quickly: a full run costs about US$1.80 of the US$12 a month.
So they never start by themselves. Add the label `test-iphone` to a pull request, or start **iPhone** from the Actions tab.
In GitHub's billing settings, keep a budget with "Stop usage when budget limit is reached" so that nothing is ever charged.

## Before the first App Store build

1. Finish the live server and legal details (`docs/store-launch-checklist.md`).
2. Join the Apple Developer Program (US$99 a year), as a business if you have one.
3. In App Store Connect, create the app with the identifier `com.evervowweddings.unveiled`. It is permanent.
4. In App Store Connect, under Users and Access, Integrations, create an API key with the Admin role. In GitHub, under
   Settings, Secrets and variables, Actions, add `APPLE_TEAM_ID`, `APPSTORE_KEY_ID`, `APPSTORE_ISSUER_ID` and
   `APPSTORE_PRIVATE_KEY`. **Never send these in a chat or put them in this repository.**
5. Run **iPhone store build** in GitHub Actions. Upload the `.ipa` yourself with Apple's Transporter app (needs a Mac).

Test with TestFlight on real phones before submitting.

## Where Apple may object

| Rule | Risk | Our answer |
|---|---|---|
| 4.3: dating apps must be clearly different | High | Letters first, one introduction at a time, photos last. Say so first in the review notes |
| 1.2: random or anonymous chat | Medium to high | Pulse is optional, members choose whom to invite, and everyone is identity-checked. The app opens on My connection. **Safest: leave Pulse out of the first Apple version. Owner decision** |
| 4.2: more than a repackaged website | Medium | The screens are drawn from the web app. Built in: swipe back, native save sheet, hidden in the app switcher, native offline screen. Phone notifications would help most and are not built |
| 1.2: act on reports in good time | High until staffed | Needs real people |
| 2.1: reviewer must be able to use it | Low | Give a verified demo account that is part-way through a connection |
