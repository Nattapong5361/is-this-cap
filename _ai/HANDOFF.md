# Handoff — Is this cap

## Current state

_Updated: 2026-12-13 09:28 · Windows · agy_

- **Status:** Deployed & verified live on GitHub Pages (`https://nattapong5361.github.io/is-this-cap/`), with `br`/`gzip`/`ETag` caching, lazy stage loading, `cloudflared` (`2026.12.0`), and fast Stage 4 remote/mobile hand detection (mobile `Lite` model `2.0 MB`, Stage 2–3 prewarm, 15s init timeout, loading-state anti-cheat pause; **106/106** unit tests, **11/11** Playwright E2E tests).
- **Done:**
  - Committed v1 5-stage baseline (`96a9074`) and v2.1 4-stage + optimization/Pages release (`b993725`, `b1ef9ca`) on `main`, pushed to `https://github.com/Nattapong5361/is-this-cap`, and enabled GitHub Pages (`https://nattapong5361.github.io/is-this-cap/`).
  - Vendored `katex`, `qrcode`, and `@mediapipe/hands` via `scripts/setup_vendor.mjs`, and added `.woff2`/`.woff`/`.ttf` MIME types to `tests/e2e/test-server.mjs`.
  - Added mobile LAN + cross-network access (`tests/e2e/test-server.mjs`, `package.json`, `.gitignore`, `playwright.config.mjs`, `src/core/audience-qr-modal.js`, `styles/main.css`, `src/main.js`, `.nojekyll`):
    - Bound `HOST = 0.0.0.0`, auto-generated gitignored `.cert/` SAN cert via Git OpenSSL for local HTTPS (`:4443`), added `/__lan-info` JSON discovery, and added `--tunnel` (`npm.cmd run start:public`) preferring `cloudflared` (`D:\Tools\windows\cloudflared\cloudflared.exe`) with `ssh.exe` -> `localhost.run` fallback.
    - Added Brotli (`br`) / Gzip (`gzip`) in-memory compression cache (`~72%` reduction on `katex.min.js`), `ETag` `304 Not Modified`, and `Cache-Control` (`max-age=86400` for `vendor/` & `assets/`).
    - Converted Stages 1–4 in `src/main.js` to lazy dynamic `import()` + idle background `prefetchNextStage()`, added `<link rel="modulepreload">` in `index.html`, and preserved subpath URLs in `resolveDefaultShareUrl()` for GitHub Pages (`/is-this-cap`).
    - Updated `audience-qr-modal.js` with loopback warning and 1-tap `🌐 ใช้ลิงก์ออนไลน์` / `📱 ใช้ Wi-Fi เดียวกัน HTTPS` / `HTTP` QR switcher buttons.
    - Fixed `enterStage4()` `stageStatus = 'requesting-media'` before `getUserMedia` and added actionable `SecurityError` mobile HTTPS detail.
  - Installed `cloudflared 2026.12.0` under `D:\Tools\windows\cloudflared\cloudflared.exe` + `D:\Tools\bin\cloudflared.cmd` (recorded in `D:\Tools\README.md`).
  - Verified (`node --check` pass; `node --test tests/unit/*.test.mjs` **105/105** pass; `npx.cmd playwright test` on clean port `4179` **11/11** pass; `br`/`gzip`/`304` verified; `cloudflared` tunnel `https://*.trycloudflare.com` verified).
- **In progress:** —
- **Next:** 1. User stops old `4173` terminal (`Ctrl+C`) if still open. 2. Share `https://nattapong5361.github.io/is-this-cap/` directly or open its Audience QR (`Ctrl+Shift+D` / 5 bottom-right taps -> `Show Audience QR`) for instant mobile play across any network.
- **Waiting on user:** —
- **Gotchas:**
  - Windows PowerShell blocks `npm.ps1`/`npx.ps1`; use `npm.cmd`/`npx.cmd`.
  - On Windows sandboxed runs, pre-start `node tests/e2e/test-server.mjs` to avoid `pw:webserver` `taskkill` teardown hangs; keep `playwright.config.mjs` at `workers: 1`.
  - `qrcode` mutates options in-place (`options.color = ...`); always pass `{ ...QR_OPTIONS }` (never frozen objects) to `QRCode.toCanvas`.

## Session log
- 2026-12-13 · Windows · agy · Optimized Stage 4 remote/mobile MediaPipe (`Lite` on mobile, Stage 2–3 prewarm, 15s init timeout, pause anti-cheat while loading; `106/106` unit, `11/11` E2E) · chat f8ff3b66
- 2026-12-13 · Windows · agy · Added mobile LAN/HTTPS, `cloudflared` tunnel, `br`/`gzip`/`ETag` caching, lazy stage loading, and GitHub Pages deploy (`105/105` unit, `11/11` E2E) · chat f8ff3b66
- 2026-12-13 · Windows · agy · Upgraded to v2.1 4-stage architecture, KaTeX + QRCode vendoring, Voice Roast + `#mute-toggle-btn`, 5-tap/Ctrl+Shift+D Admin + Audience QR, mobile `375×812` UX, and full unit/E2E suite (104/104 unit, 11/11 E2E) · chat 17240795
- 2026-12-13 · Windows · agy · Completed 5-stage app, minimal UI + `Ctrl+Shift+D` overlay, Roblox Skip modal, full unit/E2E suite, and Gate 1 verification (37/37 unit, 7/7 E2E) · chat e4ce476c
- 2026-12-12 · Windows · agy · Overhauled Stage 1 wai detection, occlusion tracking, canvas frame feed, and live skeleton overlay (16/16 unit, 5/5 E2E) · chat f8ff3b66
- 2026-12-12 · Windows · agy · Built and verified Stage 1 ("มนุสฺโสสิ") web app, audio assets, and unit/E2E suite · chat 7e48a6c2
