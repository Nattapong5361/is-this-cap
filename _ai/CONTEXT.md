# Context — Is this cap

Long-lived facts. Update when the goal, stack or a key decision changes.

## Goal
Build and host **"Is this cap?"** (*"No Bot. No Cap."*) for live stage demos and mobile audience play: a bold, minimal CAPTCHA-parody web app with 4 sequential stages (`stage1-reverse-iq` -> `stage2-human-alarm` -> `stage3-fake-x-boss` -> `stage4-manussosi` -> Victory), Thai voice roasts, Roblox Pay-to-Skip trap, `Ctrl+Shift+D` / 5-corner-tap Admin/Presenter panel, and full-screen Audience QR mode.

## Stack
- **Frontend:** Zero-build Vanilla HTML5, CSS3, ES Modules (`index.html`, `styles/main.css`, `src/**`)
- **Vendored Browser Libraries (`./vendor/`):**
  - `@mediapipe/hands` (`./vendor/mediapipe/hands/`) — Dual-hand wai + occlusion/edge-on detection
  - `katex` (`./vendor/katex/`) — Stage 1 LaTeX equation rendering + local fonts
  - `qrcode` (`./vendor/qrcode/qrcode.min.js`) — Audience QR canvas generation
- **Audio & Voice:** Pre-generated Thai monk/bell MP3 cues (`./assets/audio/*.mp3`), Web Audio API VAD (`voice-detector.js`), Web Speech API (`th-TH`; `normal` `rate: 1.15, pitch: 1.1`; `monk` `rate: 0.85, pitch: 0.75`), fixed top-right `#mute-toggle-btn`
- **Asset generation:** Python 3.14 + `uv` + `edge-tts` (`th-TH-NiwatNeural`) + `ffmpeg` (`scripts/generate_audio.py`)
- **Tests:** Node `v26` (`node --test`), Playwright (`@playwright/test` + Chromium, desktop `1280×720` + mobile `375×812`)

## Run and test
| | Windows | Linux |
|---|---|---|
| Environment | `npm.cmd install` + `npm.cmd run setup:vendor` | `npm install` + `npm run setup:vendor` |
| Run | `node tests/e2e/test-server.mjs` (or `python -m http.server 4173`) | `node tests/e2e/test-server.mjs` (or `python3 -m http.server 4173`) |
| Unit tests | `node --test tests/unit/*.test.mjs` | `node --test tests/unit/*.test.mjs` |
| E2E tests | Start `tests/e2e/test-server.mjs` then `npx.cmd playwright test` | `npx playwright test` |
| Regenerate audio | `D:\Tools\bin\uv.cmd run --with edge-tts python scripts/generate_audio.py` | `uv run --with edge-tts python3 scripts/generate_audio.py` |

## Layout
- `index.html`, `styles/main.css`, `src/main.js` — Minimal CAPTCHA shell (`480px` max-width card, `64px` top clearance for `#mute-toggle-btn`, `>= 44×44px` touch targets), Entry/Transition/Victory/Permission Error views, `window.__IS_THIS_CAP_TEST__`
- `src/core/game-state.js` — 4-stage `STAGE_ORDER`, CAP/skip counters, elapsed timer
- `src/core/stage-registry.js` — Modular `createStageManager`
- `src/core/audio-manager.js` — Mute toggle, synchronous `unlock()`, MP3/chime/Web Speech fallback, `speakRoast(text, { mode })`
- `src/core/roblox-skip-modal.js` — Pay-to-Skip `99,999 R$` trap with escalating voice roasts & `Escape` precedence
- `src/core/presenter-overlay.js` — Hidden admin panel (`Ctrl+Shift+D` or 5 bottom-right corner taps), 4-stage jumper, `Reset All`, scale `75%`–`150%`, stage tools, Audience QR launcher
- `src/core/audience-qr-modal.js` — Full-screen `#audience-qr-modal` (`z-index: 120`) with live editable URL + QR canvas
- `src/stages/stage1-reverse-iq/` — KaTeX calculus ("ลูกชิ้นปิ้ง"), 10s timer, `> 5` CAP hint, give-up detection
- `src/stages/stage2-human-alarm/` — 8 morning alarms (require `>= 6`), decoy trap, `> 5` CAP hint
- `src/stages/stage3-fake-x-boss/` — Hydra ads (`<= 9`), Pointer Events drag (`touch-action: none`), `> 5` CAP hint
- `src/stages/stage4-manussosi/` — Lazy `getUserMedia` (`facingMode: 'user'`), `wai-detector.js`, `voice-detector.js`, `anti-cheat.js` (`NO_WAI_TIMEOUT` > 10s, manual verify latch, monk roasts)
- `tests/unit/*.test.mjs`, `tests/e2e/{full-flow,stage4-manussosi}.spec.mjs`, `tests/e2e/test-server.mjs` (serves `.woff2`/`.woff`/`.ttf`)

## Decisions (do not change silently)
- **Zero build step & relative URLs only:** Serve static files directly (`./`); never fetch `node_modules/` or external CDNs at runtime.
- **Lazy permissions:** `getUserMedia` is invoked only when entering Stage 4 (`stage4-manussosi`), never on Entry or Stages 1–3.
- **Pure logic modules:** Keep DOM globals out of `game-state.js`, `stage{1..3}-*/logic.js`, `chant-data.js`, `anti-cheat.js`, and `evaluateWaiLandmarks`/`createWaiStateTracker` so `node --test` runs headlessly.
- **Windows PowerShell note:** ExecutionPolicy blocks `npm.ps1`/`npx.ps1`; use `npm.cmd`/`npx.cmd`. Pre-start `node tests/e2e/test-server.mjs` when running Playwright on Windows to avoid `pw:webserver` teardown hangs.

## Data and secrets
No secrets or backend credentials. Camera and microphone streams stay strictly in-browser.
