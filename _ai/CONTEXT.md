# Context — Is this cap

Long-lived facts. Update when the goal, stack or a key decision changes.

## Goal
Build and host **"Is this cap?"** (*"No Bot. No Cap."*) for live stage demos: a bold, projector-readable CAPTCHA-parody web app starting with Stage 1 (**"มนุสฺโสสิ"**) and a modular `StageManager` architecture ready for Stages 2–5.

## Stack
- **Frontend:** Zero-build Vanilla HTML5, CSS3, ES Modules (`index.html`, `styles/main.css`, `src/**`)
- **Vision / Audio:** `@mediapipe/hands` (vendored locally in `vendor/mediapipe/hands/`), Web Audio API VAD, Web Speech API (`th-TH`, `pitch: 0.7`, `rate: 0.85`) fallback
- **Asset generation:** Python 3.14 + `uv` + `edge-tts` (`th-TH-NiwatNeural`) + `ffmpeg` (`scripts/generate_audio.py`)
- **Tests:** Node `v26` (`node --test`), Playwright (`@playwright/test` + Chromium)

## Run and test
| | Windows | Linux |
|---|---|---|
| Environment | `npm.cmd install` + `node scripts/setup_mediapipe.mjs` | `npm install` + `node scripts/setup_mediapipe.mjs` |
| Run | `node tests/e2e/test-server.mjs` (or `python -m http.server 4173`) | `node tests/e2e/test-server.mjs` (or `python3 -m http.server 4173`) |
| Unit tests | `node --test tests/unit/*.test.mjs` | `node --test tests/unit/*.test.mjs` |
| E2E tests | Start `tests/e2e/test-server.mjs` then `npx.cmd playwright test` | `npx playwright test` |
| Regenerate audio | `D:\Tools\bin\uv.cmd run --with edge-tts python scripts/generate_audio.py` | `uv run --with edge-tts python3 scripts/generate_audio.py` |

## Layout
- `index.html`, `styles/main.css`, `src/main.js` — Entry reCAPTCHA widget, permission error UI, Demo Controls (`H`, scale `75%`–`150%`, Skip, Reset, Spacebar sim), `window.__IS_THIS_CAP_TEST__`
- `src/core/stage-registry.js` — Modular `createStageManager` for Stage 1 and future Stages 2–5
- `src/core/audio-manager.js` — Audio preload, `AudioContext` unlock/get, overlap control, Web Speech & chime fallbacks
- `src/stages/stage1-manussosi/` — `chant-data.js`, `anti-cheat.js`, `wai-detector.js`, `voice-detector.js`, `stage1.js`
- `assets/audio/*.mp3` & `vendor/mediapipe/hands/*` — Self-contained runtime assets

## Decisions (do not change silently)
- **Zero build step:** Serve static files directly; never fetch `node_modules/` or external CDNs at runtime.
- **Relative URLs only:** Use `./` relative paths everywhere for GitHub Pages subpath hosting.
- **Pure anti-cheat & geometry modules:** Keep DOM out of `anti-cheat.js`, `chant-data.js`, and `evaluateWaiLandmarks` so Node unit tests run without a browser.
- **Windows PowerShell note:** ExecutionPolicy blocks `npm.ps1` / `npx.ps1`; use `npm.cmd` / `npx.cmd`. On Windows sandboxed runs, Playwright `webServer` teardown can hang on `taskkill`; pre-starting `node tests/e2e/test-server.mjs` with `reuseExistingServer` exits cleanly.

## Data and secrets
No secrets or backend credentials. Camera and microphone streams stay strictly in-browser.
