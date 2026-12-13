# Handoff — Is this cap

## Current state

_Updated: 2026-12-13 11:20 · Windows · agy_

- **Status:** Reordered Stage 1 & Stage 2 (`Human Alarm -> Reverse IQ Math -> Fake X Boss -> มนุสฺโสสิ`) and added universal `"ยอมแพ้ / ทำไม่ได้"` (`data-action="give-up"`) button across all 4 stages (CAP roast trap on Stages 1, 3, 4; real pass on Math Stage 2). **109/109** unit tests, **11/11** Playwright E2E tests pass.
- **Done:**
  - Reordered `STAGE_ORDER` in `src/core/game-state.js` (`stage2-human-alarm`, `stage1-reverse-iq`, `stage3-fake-x-boss`, `stage4-manussosi`), `JUMPER_ITEMS` in `src/core/presenter-overlay.js` (`1: ปลุก`, `2: แคล`), `prefetchNextStage()` in `src/main.js`, stage header pills (`ด่านที่ 1 / 4` on Human Alarm, `ด่านที่ 2 / 4` on Reverse IQ), and `#victory-view` copy in `index.html`.
  - Added `data-action="give-up"` trap to non-math stages: `evaluateStage2GiveUp()` (`src/stages/stage2-human-alarm/`), `triggerGiveUpCap()` (`src/stages/stage3-fake-x-boss/`), and `triggerManualCap(..., 'MANUAL_GIVE_UP')` (`src/stages/stage4-manussosi/anti-cheat.js` + `stage4.js`, monk voice roast), while keeping `stage1-reverse-iq` give-up as the intended pass.
  - Updated unit & E2E tests (`game-state.test.mjs`, `regression.test.mjs`, `stage2-human-alarm.test.mjs`, `stage3-fake-x-boss.test.mjs`, `anti-cheat.test.mjs`, `tests/e2e/full-flow.spec.mjs`).
  - Prior milestones: `205eb54` (Stage 4 remote/mobile Lite MediaPipe optimization & prewarm), `b1ef9ca` / `b993725` (GitHub Pages deploy, `cloudflared` tunnel, `br`/`gzip`/`ETag` cache, lazy stage loading), `96a9074` (v1 baseline).
- **In progress:** —
- **Next:** 1. User stops old `4173` terminal (`Ctrl+C`) if still open. 2. Share `https://nattapong5361.github.io/is-this-cap/` directly or open its Audience QR (`Ctrl+Shift+D` / 5 bottom-right taps -> `Show Audience QR`) for instant mobile play across any network.
- **Waiting on user:** —
- **Gotchas:**
  - Windows PowerShell blocks `npm.ps1`/`npx.ps1`; use `npm.cmd`/`npx.cmd`.
  - On Windows sandboxed runs, pre-start `node tests/e2e/test-server.mjs` to avoid `pw:webserver` `taskkill` teardown hangs; keep `playwright.config.mjs` at `workers: 1`.
  - `qrcode` mutates options in-place (`options.color = ...`); always pass `{ ...QR_OPTIONS }` (never frozen objects) to `QRCode.toCanvas`.

## Session log
- 2026-12-13 · Windows · agy · Swapped Stage 1 & 2 (Human Alarm first, Math second) & added universal "ยอมแพ้ / ทำไม่ได้" button with CAP! roast traps on non-math stages (`109/109` unit, `11/11` E2E) · chat f8ff3b66
- 2026-12-13 · Windows · agy · Optimized Stage 4 remote/mobile MediaPipe (`Lite` on mobile, Stage 2–3 prewarm, 15s init timeout, pause anti-cheat while loading; `106/106` unit, `11/11` E2E) · chat f8ff3b66
- 2026-12-13 · Windows · agy · Added mobile LAN/HTTPS, `cloudflared` tunnel, `br`/`gzip`/`ETag` caching, lazy stage loading, and GitHub Pages deploy (`105/105` unit, `11/11` E2E) · chat f8ff3b66
- 2026-12-13 · Windows · agy · Upgraded to v2.1 4-stage architecture, KaTeX + QRCode vendoring, Voice Roast + `#mute-toggle-btn`, 5-tap/Ctrl+Shift+D Admin + Audience QR, mobile `375×812` UX, and full unit/E2E suite (104/104 unit, 11/11 E2E) · chat 17240795
- 2026-12-13 · Windows · agy · Completed 5-stage app, minimal UI + `Ctrl+Shift+D` overlay, Roblox Skip modal, full unit/E2E suite, and Gate 1 verification (37/37 unit, 7/7 E2E) · chat e4ce476c
- 2026-12-12 · Windows · agy · Overhauled Stage 1 wai detection, occlusion tracking, canvas frame feed, and live skeleton overlay (16/16 unit, 5/5 E2E) · chat f8ff3b66
- 2026-12-12 · Windows · agy · Built and verified Stage 1 ("มนุสฺโสสิ") web app, audio assets, and unit/E2E suite · chat 7e48a6c2
