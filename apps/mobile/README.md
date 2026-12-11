# Unveiled native apps (foundation)

The native iOS and Android apps are planned as React Native (Expo). See `docs/decisions/0005-native-apps.md`.

What exists today:
- `packages/api-client` — the typed client the apps will use.
- Device registration for push (`POST /v1/me/devices`).
- Live updates (`GET /v1/me/events`) and content-free notifications.

What is needed before this folder holds an app: npm access to scaffold Expo, Apple/Google developer accounts,
push credentials, and owner approval. Nothing here is submitted to any store.

Shared contracts also live in `packages/api-contracts`. Store session tokens in the platform's secure storage
(Keychain / Keystore), and keep notifications free of sensitive content on lock screens.
