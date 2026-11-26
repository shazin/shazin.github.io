# World Population — web version

A static copy of the Electron app in `../src`, ready for any static web host.
No build step and no server-side code: just upload the files in this folder.

- `index.html` — the page
- `styles.css` — styles (plus a responsive layout for screens under 1100px)
- `renderer.js` — the simulation

## Run locally

    python3 -m http.server 8000     # then open http://localhost:8000

## Deploy

Upload the contents of this folder to the web root of any static host
(GitHub Pages, Netlify, Vercel, Cloudflare Pages, S3, or shared hosting via FTP).
