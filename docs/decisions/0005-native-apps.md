# 0005 — Native iOS and Android apps

Status: changed on 23 December 2026 for Android. Store submission still needs owner approval.

**What changed:** the Android app is a small native shell (`apps/android`, no third-party code) that shows the approved
member app. This keeps one approved design instead of rebuilding every screen in React Native. It adds back-button and
system-bar behaviour, blocked screenshots, private saving of the member's data, and an offline screen. Its cost: screens are
web-drawn, and Apple is stricter about such apps, so the iPhone app (`apps/ios`, built the same way at the owner's request) carries more review risk. The original proposal follows.

## Decision
Build the native apps with **React Native (Expo)** on top of the existing API, sharing
`packages/domain`, `packages/validation` and the new typed client in `packages/api-client`.

## Why
- The member app is already a mobile-first PWA; React Native lets the same team ship iOS and Android from one codebase.
- All rules (sealed decisions, identity protection, Pulse limits, the romantic lifecycle) live in the database and API,
  so the native apps carry no business logic that could drift.
- Expo gives push notifications (APNs/FCM), secure token storage (Keychain/Keystore) and over-the-air updates.

## Foundations already in place
- `packages/api-client`: typed, dependency-free client with bearer auth, the stale-request header and typed errors
  (`isIdentityProtected`, `isStale`). Unit-tested.
- `POST /v1/me/devices` / `DELETE /v1/me/devices`: push-token registration (`device_tokens` table). Push *sending* is not wired
  until APNs/FCM credentials exist.
- `GET /v1/me/events`: live updates. Native apps should consume it with a reconnecting streaming fetch while foregrounded and
  rely on push when backgrounded.
- Content-free notifications, so nothing private ever appears on a lock screen.

## Not started (blocked)
- Creating the Expo project needs npm access (blocked in this build environment).
- Apple Developer and Google Play accounts, bundle identifiers, signing keys, App Store privacy labels and age rating (17+ / Mature).
- Identity-verification SDK choice for in-app capture.
- Store submission — requires owner approval.
