# Live preview

A clickable preview of the member app with a simulated back end and a simulated match ("Daniel").
`index.html` loads `preview.js` (which answers `/v1/*` calls in the browser) before the real `app.js`.

To build it: copy `../public/styles.css`, `../public/app.js` and `../public/icon.svg` next to these files,
append `preview.css` to `styles.css`, and regenerate `discovery-data.js` from `packages/domain/src/discovery.ts`.
Demo data only; nothing is saved or sent.
