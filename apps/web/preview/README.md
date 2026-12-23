# Live preview

A clickable preview of the member app with a simulated back end and a simulated match ("Daniel").
`index.html` shows the app inside a phone frame (iPhone 15, iPhone Pro Max or Android size; `device.css`,
`device.js`), running `app.html` in an iframe sized exactly like the phone's screen, with the phone's safe areas.
On an actual phone it opens `app.html` full screen instead. `app.html` loads `preview.js` (which answers
`/v1/*` calls in the browser) before the real `app.js`. The welcome screen also needs `assets/` copied from `../public/assets/`.

To build it: copy `../public/styles.css`, `../public/app.js` and `../public/icon.svg` next to these files,
append `preview.css` to `styles.css`, regenerate `discovery-data.js` from `packages/domain/src/discovery.ts`,
regenerate `identity.js` from `packages/validation/src/identity.ts` (Node's `module.stripTypeScriptTypes`),
and regenerate the Discovery engine with `node scripts/build-preview-engine.ts apps/web/preview/engine`.
`preview-discovery.js` simulates Discovery sessions and My Portrait with that engine (the same code as the
server). Adaptive AI questions are not simulated; the preview says so when they would be needed.
The preview replaces `EventSource` with a stand-in so live updates behave as they do against the real server.
Pulse members in the preview (Tari, Jay, Noni, Tino, Sam, Kae) are fictional samples.
Demo data only; nothing is saved or sent.

`yes-moment.js`, `icons.js` and `legal-text.js` (imported by `app.js`) are also copied from `../public/`.
