# Live preview

A clickable preview of the member app with a simulated back end and a simulated match ("Daniel").
`index.html` loads `preview.js` (which replaces `fetch` for `/v1/*` calls) before the real `app.js`.
To run it, copy `../public/styles.css`, `../public/app.js` and `../public/icon.svg` next to these files
and append the "Live preview controls" CSS from preview.js's companion block. Demo data only; nothing is saved.
