# Stage 1 ("มนุสฺโสสิ") Implementation Plan & Architectural Spec

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Deliver the hostable, zero-build **"Is this cap?"** (*"No Bot. No Cap."*) Stage 1 (**"มนุสฺโสสิ"**) web application with dual-signal wai + chant anti-cheat verification, solemn Thai monk/bell audio + Web Speech fallback, presenter Demo Controls, and a modular stage registry ready for Stages 2–5.

**Architecture:** Vanilla ES Modules (`index.html`, `styles/main.css`, `src/...`) served directly by any static HTTP server, with `@mediapipe/hands` runtime assets vendored under `vendor/mediapipe/hands/` and 5 pre-synthesized `.mp3` files under `assets/audio/`. Core platform (`stage-registry.js`, `audio-manager.js`) decouples stage lifecycle and presenter controls from Stage 1's pure anti-cheat state machine (`anti-cheat.js`), MediaPipe wai detector (`wai-detector.js`), and Web Audio VAD (`voice-detector.js`).

**Tech Stack:** Vanilla HTML/CSS/ES Modules, `@mediapipe/hands` (vendored), Web Audio API + Web Speech API fallback, Python 3.14 + `edge-tts` (`th-TH-NiwatNeural`) + `ffmpeg` (asset generation), Node `v26.12.1` (`node --test`), `@playwright/test`.

**Spec:** `C:\Users\ccsci\.gemini\antigravity\scratch\teamwork\f71f58d4-d64d-46d7-b33b-2bd437702804\.agents\teamwork\teamwork_orchestrator_main\SPEC.md`

## Global Constraints
- Zero build step required to run or host (`index.html` + static assets only; never fetch `node_modules/` or external CDNs at runtime; always use relative paths like `./assets/audio/...` and `./vendor/mediapipe/hands/...`, never leading `/`, for GitHub Pages subpath compatibility).
- Never copy core logic from existing open-source projects.
- Expose only Stage 1 UI in navigation; keep `StageDefinition` / `StageManager` modular for Stages 2–5.
- Exact copy: `[ ] ฉันเป็นคนจริงๆ (No Cap 🧢)`, `Cap-tcha • Privacy • Terms • Trust issues`, `มนุสฺโสสิ ?`, `พนมมืออยู่` / `ยังไม่พนมมือ`, 3 Pali chant parts (`1/3`–`3/3` on Na-mo), `CAP! 🧢` alerts, `CERTIFIED: มนุสฺโส (NO CAP) ✅` + `สาธุ! ยืนยันแล้วว่าคุณเป็นมนุษย์ตัวจริง ไม่ใช่พญานาคหรือบอท`.
- Windows PowerShell uses `npm.cmd` / `npx.cmd` (`npm.ps1` is blocked by ExecutionPolicy).

## Review Focus
1. **Spacebar accidentally re-clicking focused buttons / repeat-scroll:** If a presenter clicks `Replay Audio` or `Demo (H)` then holds `Spacebar`, the browser triggers the focused button unless `Space` `keydown` calls `e.preventDefault()` on ALL `e.code === 'Space'` `keydown` events (including `e.repeat === true`) when focus is outside `INPUT`/`TEXTAREA`/`SELECT` and demo buttons are blurred after click; also reset `simulatedHold = false` on `STAGE_COMPLETED` and `reset()`. Pin with an E2E test clicking Replay then holding Spacebar.
2. **Stale 500ms `monk_ask` timer firing after Reset/Destroy:** Clicking Reset within 500ms of stage start must `clearTimeout` pending `monk_ask` playback so audio never overlaps or plays on the wrong screen. Pin with unit/E2E reset-timer test.
3. **Rapid hands-drop jitter vs. cooldown enforcement:** Repeatedly dropping hands within `< 3000ms` must halt progress immediately every time while emitting `monk_hands_down` audio at most once per `3000ms` (and `monk_too_quiet` at most once per `5000ms`). Pin with unit tests.
4. **Missing or blocked `.mp3` files in production/test:** When `assets/audio/*.mp3` returns 404 or `Audio.play()` rejects, `AudioManager` must fall back to `window.speechSynthesis` (`lang: 'th-TH'`, `pitch: 0.7`, `rate: 0.85`) with zero uncaught promise rejections or console errors. Pin with unit test + E2E route-abort test.
5. **Camera/Mic permission denial or missing hardware:** Denying `getUserMedia` must show a visible Thai error state + working Retry button without leaving a stuck entry checkbox or throwing unhandled errors. Pin with E2E denied-permission test.

---

### Task 1 (Milestone 1): Project Scaffold, Vendored MediaPipe & Synthesized Audio Assets

**Files:**
- Create: `package.json`
- Modify: `.gitignore`
- Create: `scripts/setup_mediapipe.mjs`
- Create: `vendor/mediapipe/hands/*` (runtime `.js`, `.wasm`, `.data`, `.tflite`, `.binarypb` from `@mediapipe/hands`)
- Create: `scripts/generate_audio.py`
- Create: `assets/audio/temple_bell.mp3`, `assets/audio/monk_ask.mp3`, `assets/audio/monk_hands_down.mp3`, `assets/audio/monk_too_quiet.mp3`, `assets/audio/monk_pass.mp3`

**Interfaces:**
- Produces:
  - `package.json` (`"type": "module"`, scripts: `setup:mediapipe`, `test:unit`, `test:e2e`, `test`)
  - `./vendor/mediapipe/hands/hands.js` + WASM/model files
  - `./assets/audio/{temple_bell,monk_ask,monk_hands_down,monk_too_quiet,monk_pass}.mp3`

- [ ] **Step 1: Initialize `package.json` and update `.gitignore`**
  - Include `"type": "module"`, `"dependencies": { "@mediapipe/hands": "^0.4.1675469240" }`, `"devDependencies": { "@playwright/test": "^1.52.0" }`, and scripts `setup:mediapipe`, `test:unit: "node --test tests/unit/*.test.mjs"`, `test:e2e: "playwright test"`, `test: "npm run test:unit && npm run test:e2e"`.
  - Ensure `.gitignore` ignores `node_modules/`, `.venv/`, `test-results/`, `playwright-report/`, while tracking `vendor/` and `assets/audio/`.
- [ ] **Step 2: Install npm packages & Playwright Chromium**
  - Run: `npm.cmd install` and `npx.cmd playwright install chromium`
  - Expected: `node_modules/@mediapipe/hands` and Playwright Chromium present, exit 0.
- [ ] **Step 3: Implement & run `scripts/setup_mediapipe.mjs`**
  - Copy runtime files (`.js`, `.wasm`, `.data`, `.tflite`, `.binarypb`) from `node_modules/@mediapipe/hands` into `vendor/mediapipe/hands/`.
  - Run: `node scripts/setup_mediapipe.mjs`
  - Expected: `vendor/mediapipe/hands/hands.js` and WASM/tflite assets exist.
- [ ] **Step 4: Implement & run `scripts/generate_audio.py`**
  - Generate `temple_bell.mp3` via Python additive bell harmonics + exponential decay + `ffmpeg` warm low-pass & echo/reverb (`2.5s–3.5s`).
  - Generate the 4 Thai monk cues (`monk_ask`, `monk_hands_down`, `monk_too_quiet`, `monk_pass`) via `edge-tts` (`voice='th-TH-NiwatNeural'`, `rate='-15%'`, `pitch='-12Hz'`) followed by `ffmpeg` subtle pitch lowering (`asetrate` + `aresample`) and cathedral/hall reverb (`aecho`) + loudness normalization (`loudnorm`), outputting 44.1kHz mono/stereo `.mp3`.
  - Run: `D:\Tools\bin\uv.cmd run --with edge-tts python scripts/generate_audio.py`
  - Verify all 5 files with `ffprobe` (duration > 1.0s, valid `mp3` audio stream).
- [ ] **Step 5: Commit**
  - Commit `package.json`, `.gitignore`, `scripts/`, `vendor/mediapipe/hands/`, `assets/audio/`.

---

### Task 2 (Milestone 2): Core Platform (`stage-registry.js`, `audio-manager.js`) & Anti-Cheat State Machine (`chant-data.js`, `anti-cheat.js`)

**Files:**
- Create: `src/core/stage-registry.js`
- Create: `src/core/audio-manager.js`
- Create: `src/stages/stage1-manussosi/chant-data.js`
- Create: `src/stages/stage1-manussosi/anti-cheat.js`

**Interfaces:**
- Consumes: `./assets/audio/*.mp3`
- Produces:
  - `createStageManager({ mountEl, audio, onComplete })` -> `{ register, getStages, getActiveStageId, start, resetCurrent, destroyCurrent, getDemoActions }`
  - `createAudioManager(deps?)` -> `{ unlock, getAudioContext, preload, play, stopAll, getLog, clearLog }`
  - `CHANT_PARTS` (3 parts: `ama-bhante` x1 `2200ms`, `namo` x3 `2400ms`, `araham` x1 `2500ms`)
  - `HANDS_DOWN_COOLDOWN_MS = 3000`, `SILENT_WAI_THRESHOLD_MS = 3500`, `TOO_QUIET_COOLDOWN_MS = 5000`, `ANTI_CHEAT_MESSAGES`, `createInitialState()`, `stepAntiCheat(state, { dtMs, isWai, isChanting, nowMs }, chantParts)`, `skipCurrentPart(state, chantParts)`

- [ ] **Step 1: Implement `src/core/stage-registry.js`**
  - Validate `StageDefinition` (`id`, `title`, `mount`), enforce unique IDs, destroy previous `StageHandle` on `start()` / `destroyCurrent()`, expose `getDemoActions()`.
- [ ] **Step 2: Implement `src/core/audio-manager.js`**
  - Preload the 5 relative `./assets/audio/*.mp3` cues; `unlock()` creates/resumes `AudioContext` and `getAudioContext()` exposes it (recreating safely if closed) so `voice-detector.js` never gets stuck on a `suspended` `AudioContext`; `play(cueId, { volume })` prevents overlapping monk voice cues while letting `temple_bell` layer, falls back immediately on the *first* call if `.mp3` 404s or `audioEl.play()` rejects before `preload()` finishes (to `window.speechSynthesis` `lang: 'th-TH'`, `pitch: 0.7`, `rate: 0.85` or soft Web Audio chime for `temple_bell`), and resolves only after initiating playback/fallback so `getLog()` is accurate when awaited; `stopAll()` guards `audioEl.currentTime = 0` for unready elements.
- [ ] **Step 3: Implement `src/stages/stage1-manussosi/chant-data.js` & `anti-cheat.js`**
  - Pure JS, zero DOM imports.
  - Enforce dual-signal progress (`isWai && isChanting` only), reset `partProgress = 0` on `REP_COMPLETED` (when `repIndex < requiredReps`) and `PART_COMPLETED` (UI Na-mo counter displays `${Math.min(repIndex + 1, requiredReps)}/${requiredReps}`), voice-without-wai stall + `CAP!`, mid-chant hands-drop predicate `!isWai && !state.handsDroppedTriggered && state.wasDualActive` (so silent wai -> hands down does not falsely fire `HANDS_DROPPED`, while post-rep drop while `wasDualActive` is caught) + `PLAY_HANDS_DOWN` (`>= 3000ms` cooldown), retain `HANDS_DROPPED` on `!isWai && !isChanting && state.handsDroppedTriggered === true` until `isWai === true` or reset, silent wai `> 3500ms` nudge + `PLAY_TOO_QUIET` (`>= 5000ms` cooldown), and `skipCurrentPart`.
- [ ] **Step 4: Quick Node syntax/smoke check**
  - Run: `node -e "import('./src/stages/stage1-manussosi/anti-cheat.js').then(m => console.log(Object.keys(m)))"`
  - Expected: exports listed, exit 0.
- [ ] **Step 5: Commit**
  - Commit `src/core/` and `src/stages/stage1-manussosi/{chant-data,anti-cheat}.js`.

---

### Task 3 (Milestone 3): Wai Detector, Voice VAD, Stage 1 UI, Demo Controls & Styling

**Files:**
- Create: `src/stages/stage1-manussosi/wai-detector.js`
- Create: `src/stages/stage1-manussosi/voice-detector.js`
- Create: `src/stages/stage1-manussosi/stage1.js`
- Create: `src/main.js`
- Create: `styles/main.css`
- Create: `index.html`

**Interfaces:**
- Consumes: `createStageManager`, `createAudioManager`, `CHANT_PARTS`, `createInitialState`, `stepAntiCheat`, `skipCurrentPart`
- Produces:
  - `evaluateWaiLandmarks(multiHandLandmarks, thresholds?)` (pure geometry export)
  - `createWaiDetector({ videoEl, vendorBase? })` -> `{ start, getStatus, stop }`
  - `createVoiceDetector({ rmsThreshold?, holdMs? })` -> `{ start, getSample, stop }`
  - `createStage1Manussosi({ getStream })` -> `StageDefinition` (`id: 'stage1-manussosi'`)
  - `window.__IS_THIS_CAP_TEST__` (`setSignals`, `advanceTimeMs`, `getState`, `reset`; `getState().stageStatus` is `'entry' | 'permission-error' | 'active' | 'completed'`)

- [ ] **Step 1: Implement `wai-detector.js` & `voice-detector.js`**
  - `evaluateWaiLandmarks`: requires 2 hands, `palmDist <= 0.18`, `tipDist <= 0.18`, upright check (`tip.y <= wrist.y + 0.06`).
  - `createWaiDetector`: lazy-loads `./vendor/mediapipe/hands/hands.js`, initializes `new window.Hands({ locateFile: (file) => `${vendorBase}${file}` })`, guards `hands.send({ image: videoEl })` with `videoEl.readyState >= 2 && videoEl.videoWidth > 0`, catches init/runtime errors cleanly (`isWai: false`), uses deterministic `missFrames >= 2` hysteresis (resetting to `0` on `true`), and stops cleanly on `destroy`.
  - `createVoiceDetector`: consumes `audio.getAudioContext()`, `AnalyserNode` RMS (`rmsThreshold = 0.035`, `holdMs = 220`), outputs `{ rms, level: 0..100, isChanting }`.
- [ ] **Step 2: Implement `stage1.js`, `main.js`, `index.html`, `styles/main.css`**
  - Entry card (`[ ] ฉันเป็นคนจริงๆ (No Cap 🧢)` + `Cap-tcha • Privacy • Terms • Trust issues`), unlocks audio & requests webcam+mic on click, displays Thai permission error + Retry on denial.
  - Stage 1 view (`createStage1Manussosi({ getStream })`): mirrored webcam (`scaleX(-1)`) with `videoEl.play().catch(() => {})`, reuses live stream tracks on `reset()`, stops detectors on `destroy()`, cancels 500ms `monk_ask` timer on both `reset()` and `destroy()`, wai badge (`พนมมืออยู่` / `ยังไม่พนมมือ`), `มนุสฺโสสิ ?` header + pronunciation + meaning + Replay button, 3-part teleprompter with `${Math.min(repIndex + 1, requiredReps)}/${requiredReps}` (`1/3`–`3/3`) Na-mo counter & progress bar, live mic meter, `CAP! 🧢` feedback banner, `CERTIFIED: มนุสฺโส (NO CAP) ✅` stamp + Reset button.
  - Hideable Demo Controls (`H` key / `Demo (H)` button): scale `75%`/`100%`/`125%`/`150%` (`--demo-scale` via responsive max-width container + `zoom` or scaled CSS tokens so `1280x720` never overflows horizontally), `Reset`, `Skip Part` (blurring demo buttons after click), `Space` hold simulation (`e.preventDefault()` on all `Space` `keydown` including `e.repeat` outside `INPUT`/`TEXTAREA`/`SELECT`; reset `simulatedHold = false` on `STAGE_COMPLETED` and `reset()`).
  - Deterministic test clock: when `setSignals(nonNull)` is active, pause real `rAF` time-advancement so `advanceTimeMs(ms)` drives anti-cheat exclusively in `<= 50ms` substeps; `setSignals(null)` restores `rAF`.
  - Craft-floor styling: high-contrast `#ffffff` card on `#f4f5f7` background, projector-readable `clamp()` Thai/Pali typography, `tabular-nums`, single elevation rule, zero fake Stages 2–5 nav.
- [ ] **Step 3: Serve locally & verify zero console errors**
  - Serve with `python -m http.server 4173` and verify `index.html` + `vendor/mediapipe/hands/hands.js` + `assets/audio/*.mp3` return HTTP 200.
- [ ] **Step 4: Commit**
  - Commit `index.html`, `styles/main.css`, `src/`.

---

### Task 4 (Milestone 4): Unit Tests (`node --test`) & Playwright E2E Acceptance Tests

**Files:**
- Create: `playwright.config.mjs`
- Create: `tests/unit/anti-cheat.test.mjs`
- Create: `tests/unit/stage-registry.test.mjs`
- Create: `tests/unit/audio-manager.test.mjs`
- Create: `tests/unit/wai-geometry.test.mjs`
- Create: `tests/e2e/stage1.spec.mjs`

**Interfaces:**
- Consumes: All modules in `src/` and `window.__IS_THIS_CAP_TEST__`

- [ ] **Step 1: Write unit tests (`tests/unit/*.test.mjs`)**
  - `anti-cheat.test.mjs`:
    - `test_progress_advances_only_when_wai_and_chanting`
    - `test_voice_without_wai_stalls_and_warns_cap`
    - `test_hands_drop_mid_chant_halts_and_respects_3000ms_cooldown`
    - `test_silent_wai_over_3500ms_warns_and_respects_5000ms_cooldown`
    - `test_completes_all_3_parts_including_3x_namo_and_skip_part`
  - `stage-registry.test.mjs`: register/duplicate error/mount/destroy-before-switch/demoActions.
  - `audio-manager.test.mjs`: preload, monk-voice overlap prevention, bell layering, Web Speech `th-TH` (`pitch: 0.7`, `rate: 0.85`) fallback when audio fails with zero throws.
  - `wai-geometry.test.mjs`: 0/1 hand false, 2 far hands false, 2 close upright hands true, upside-down hands false.
- [ ] **Step 2: Run unit tests**
  - Run: `node --test tests/unit/*.test.mjs`
  - Expected: 100% pass, 0 failures.
- [ ] **Step 3: Write `playwright.config.mjs` & `tests/e2e/stage1.spec.mjs`**
  - Configure static `webServer` (`python -m http.server 4173`) and Chromium launch args (`--use-fake-ui-for-media-stream`, `--use-fake-device-for-media-stream`).
  - E2E tests covering:
    1. Boot with zero `console.error` / `pageerror`; all 5 `.mp3` assets return HTTP 200; audio fallback works when `assets/audio/*.mp3` routes are aborted.
    2. Permission denied error UI + Retry recovery.
    3. Voice-only stall (`CAP! 🧢 มืออยู่ไหน?`) & hands-drop mid-chant (`CAP! 🧢 มือตก!` + `monk_hands_down` audio log + cooldown).
    4. Silent wai > 3.5s (`พนมมือสวยแล้ว...` + `monk_too_quiet` audio log + 5s cooldown).
    5. Full 3-part Stage 1 flow (`1/3` -> `2/3` -> `3/3` -> `CERTIFIED: มนุสฺโส (NO CAP) ✅` -> Reset + reset cancels pending `monk_ask`).
    6. Demo Controls (`H` toggle, scale `125%`, `Skip Part`, `Spacebar` hold even after clicking Replay Audio) + desktop/projector layout assertions (`video` mirrored `matrix(-1, 0, 0, 1, 0, 0)`, visible mic meter, no horizontal overflow).
- [ ] **Step 4: Run Playwright E2E suite**
  - Run: `npx.cmd playwright test`
  - Expected: All E2E specs pass with zero console errors.
- [ ] **Step 5: Commit**
  - Commit `playwright.config.mjs` and `tests/`.
