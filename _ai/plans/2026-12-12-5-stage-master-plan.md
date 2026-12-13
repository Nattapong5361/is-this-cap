# 5-Stage Master Build & Minimal UI Overhaul Plan

> **For agentic workers:** Implement milestone-by-milestone in disjoint file batches (`M1` -> `M2` -> `M3` -> `M4`), dispatching WAF-safe plain-prose batches through `D:\projects\aipass-bridge` on high-tier models before falling back locally (never retry on Cloudflare WAF `403`).

**Goal:** Expand **"Is this cap?"** (*"No Bot. No Cap."*) from the single-stage Stage 1 prototype into the complete 5-stage live-stage CAPTCHA-parody SPA (`Entry -> Stage 1 Thai Homophone Grid ("รด") -> Stage 2 Reverse IQ Test -> Stage 3 The Human Alarm -> Stage 4 The Fake X Boss Fight -> Stage 5 "มนุสฺโสสิ" -> Final Victory Screen`), with Pay-to-Skip Roblox Trap modal across Stages 1–5, `CERTIFIED: NO CAP ✅` transitions, `totalCaps` / `totalTime` tracking, lazy Stage 5 camera/mic permissions, ultra-clean minimal player UI, and a `Ctrl+Shift+D` Presenter/Debug Overlay.

**Architecture:** Zero-build Vanilla HTML5, CSS3, and ES Modules (`index.html`, `styles/main.css`, `src/**`) served statically with `./` relative paths only. Pure stage logic modules (`src/core/game-state.js`, `src/stages/*/logic.js`, `src/stages/stage5-manussosi/{chant-data,anti-cheat}.js`) stay DOM-free for headless Node unit tests (`node --test`), while UI modules mount cleanly via `createStageManager`.

**Tech Stack:** Vanilla ES Modules, native HTML5 MathML (`<math>`) + academic CSS typography, `@mediapipe/hands` (vendored in `./vendor/mediapipe/hands/`), Web Audio API + Web Speech API fallback (`./assets/audio/*.mp3`), Node `node --test`, `@playwright/test`.

## Brainstorming & Design Decisions

1. **Stage 2 Math Rendering (Native MathML vs KaTeX/MathJax):**
   - *Decision:* Use native HTML5 `<math display="block">` / `<math display="inline">` with academic serif/math CSS (`Cambria Math`, `Latin Modern Math`, `Times New Roman`, `.math-problem-box { overflow-x: auto; max-width: 100%; }`).
   - *Rationale:* Satisfies zero-build, zero-CDN, and no-unapproved-package-install constraints while rendering all 4 Einstein/Navier-Stokes/Feynman-Riemann/Fractional-PDE/Continued-Fraction equations crisply in Chromium.
2. **Stage 1 & Stage 3 Design (Detail Specs Absent):**
   - Verified `is_this_cap_stage_homophone_grid.md` and `is_this_cap_stage_human_alarm.md` do not exist in `c:\Users\ccsci\Downloads\`.
   - *Stage 1 ("รด") Decision:* Classic reCAPTCHA `#1a73e8` 3×3 grid with 3 `"รด"` targets (`รดน้ำต้นไม้`, `รดน้ำสังข์`, `ฝนรดหลังคา`) and 6 homophone/trap decoys (`รถ` x3, `รส` x2, `ร.ด. รักษาดินแดน` x1). `Refresh` shuffles and clears selections without CAP penalty.
   - *Stage 3 (Human Alarm) Decision:* Smartphone 08:00 AM class alarm list with 8 toggle switches (`06:55`–`07:30`), requiring `>= 6` ON before clicking `VERIFY`, plus one tempting decoy button (`ตื่นตั้งแต่ปลุกแรกเลย (Pro Mode)`) that triggers `CAP! 🧢`.
3. **Skill Alignment (`d:\projects\Skill Archive\INDEX.md` vs `_ai/SKILLS.md`):**
   - Required skills (`brainstorming`, `writing-plans`, `test-driven-development`, `systematic-debugging`, `verification-before-completion`, `ui-ux-pro-max`, `impeccable`, `ponytail`, `project-handoff`) are already synced in `_ai/SKILLS.md` / `.agents/skills/`. Zero external skill or package downloads performed.

## Global Constraints
- Zero build step; zero CDN fetches; `./` relative paths only.
- Request `navigator.mediaDevices.getUserMedia` **ONLY** when entering Stage 5 ("มนุสฺโสสิ").
- Audio plays **ONLY** in Stage 5 (unlocked at Entry click).
- Default player UI has **zero** visible top bars (`.app-topbar` removed), debug panels, stage switchers, or corner admin buttons (`Demo (H)` removed). Everything admin/presenter/debug is behind `Ctrl+Shift+D`.

## Review Focus (Audit Fixes Baked In)
1. **Stage 5 Completion Audio Preservation:** `stage5.js` `destroy()` skips `audio.stopAll()` when `antiCheatState.completed === true` so `temple_bell` + `monk_pass` finish playing on `#transition-view`; `main.js` calls `audio.stopAll()` explicitly on `jumpTo`, `reset`, `Play Again`, or advancing out of Stage 5 `#transition-view`.
2. **Dedicated `#roblox-roast-banner`:** Pay-to-Skip `CAP! 🧢` roasts render in a stage-independent banner outside Stage 5's 60fps `rAF` `warningBannerEl` loop, cleared on stage change, reset, `Play Again`, or next valid stage action.
3. **Virtual-Clock Latch in Stages 2 & 4:** Calling `advanceTimeMs(ms)` latches `virtualClockActive = true` (reset on `reset()`/`destroy()`) so live `rAF`/`setTimeout` cannot double-fire Stage 2 countdowns or Stage 4's `500ms` initial ad spawn.
4. **Stage 4 Drag Math, Mobile Travel & Deterministic Fake `X`:** Dragging scales pointer deltas by `--demo-scale`, sets `touch-action: none` + `pointercancel` cleanup, and clamps popups allowing partial off-edge travel keeping `>= 56px` inside `.boss-arena` (`overflow: hidden`) so centered `VERIFY` can be uncovered on `375x812`; hover-dodging on Fake `X` is omitted so clicks remain 100% deterministic.
5. **Stage 5 `Spacebar` Guard:** Suppress `Spacebar` Wai+Chant simulation when Roblox Skip Modal is open or focus/target is an input (`INPUT`/`TEXTAREA`/`SELECT`) or interactive control (`BUTTON`/`A`/`[role="button"]`/`[role="switch"]`).
6. **Lifecycle Guards:** `navGeneration` token cancels stale `getUserMedia` on fast navigation; Stage 2 separates `manualPaused` (`P` outside modifiers/inputs/modals) from `modalPaused`; `[hidden] { display: none !important; }` in CSS; `jumpTo('victory')` calls `finishRun()`.
7. **Safe Stage 5 Relocation:** Copy `stage1-manussosi` pure/detector modules to `stage5-manussosi` in M1 while keeping `stage1-manussosi/` intact until M4 updates unit test imports, then remove `stage1-manussosi/`.

## Milestones & `aipass-bridge` Batch Execution Plan
- **M1 (Core State & Pure Stage Logic):** `_ai/plans/2026-12-12-5-stage-master-plan.md`, `src/core/{game-state,stage-registry}.js`, `src/stages/stage{1..4}-*/logic.js`, copy pure/detector files to `src/stages/stage5-manussosi/`.
- **M2 (Stage UIs, Roblox Modal & Presenter Overlay):** `src/core/{roblox-skip-modal,presenter-overlay}.js`, `src/stages/stage{1..5}-*/stage*.js`.
- **M3 (Minimal Shell, Orchestrator & CSS):** `index.html`, `src/main.js`, `styles/main.css`.
- **M4 (Unit + E2E Verification & Cleanup):** `tests/unit/*.test.mjs`, `tests/e2e/{stage5-manussosi,full-flow}.spec.mjs`, delete `src/stages/stage1-manussosi/` and `tests/e2e/stage1.spec.mjs`, update `_ai/HANDOFF.md`.
- **Batch Dispatch Note:** Dispatch large WAF-safe plain-prose batches (no raw angle-bracket HTML snippets, no loopback URLs, no `process.env`) via `aipass-bridge` on high-tier models (`gpt-6.1-sol`, `Kimi-K2.7-Code`, `grok-4.7`, `glm-5.3`), falling back locally without retrying on Cloudflare WAF `403`.
