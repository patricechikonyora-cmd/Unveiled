# Live preview

A clickable preview of the member app with a simulated back end and a simulated match ("Daniel").
`index.html` loads `preview.js` (which answers `/v1/*` calls in the browser) before the real `app.js`.

To build it: copy `../public/styles.css`, `../public/app.js` and `../public/icon.svg` next to these files,
append `preview.css` to `styles.css`, regenerate `discovery-data.js` from `packages/domain/src/discovery.ts`,
and regenerate `identity.js` from `packages/validation/src/identity.ts` (Node's `module.stripTypeScriptTypes`).
The preview replaces `EventSource` with a stand-in so live updates behave as they do against the real server.
Pulse members in the preview (Tari, Jay, Noni, Tino, Sam, Kae) are fictional samples.
Demo data only; nothing is saved or sent.
