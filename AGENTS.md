# Is this cap

**"Is this cap?"** (*"No Bot. No Cap."*) is a live-stage CAPTCHA-parody web application implementing Stage 1 (**"มนุสฺโสสิ"**) with dual-signal wai (`@mediapipe/hands`) + chant (Web Audio VAD) verification, synthesized Thai monk/bell audio with Web Speech fallback, presenter Demo Controls, and a modular stage registry ready for Stages 2–5.

Shared workspace rules and Git workflow are in `../AGENTS.md`.
Start every session with `_ai/HANDOFF.md`; background in `_ai/CONTEXT.md`; skills listed in `_ai/SKILLS.md`.

## Map
- `_ai/` — CONTEXT (long-lived facts), HANDOFF (current state + session log), SKILLS, `plans/`, `tasks/`
- `index.html`, `styles/`, `src/` — Zero-build ES module web app (`src/core/` stage registry & audio manager; `src/stages/stage1-manussosi/` Stage 1 logic, detectors & UI)
- `assets/audio/` — Pre-generated MP3 cues (`temple_bell.mp3`, `monk_ask.mp3`, `monk_hands_down.mp3`, `monk_too_quiet.mp3`, `monk_pass.mp3`)
- `vendor/mediapipe/hands/` — Vendored `@mediapipe/hands` browser runtime files (no runtime CDN fetch)
- `scripts/` — `setup_mediapipe.mjs` (copies vendor files) and `generate_audio.py` (synthesizes MP3 assets)
- `tests/` — `tests/unit/*.test.mjs` (`node --test`) and `tests/e2e/stage1.spec.mjs` (`@playwright/test`)

## Project rules
- Run: `python -m http.server 4173` (or `node tests/e2e/test-server.mjs`) · Test: `node --test tests/unit/*.test.mjs` and `npx.cmd playwright test` (see `_ai/CONTEXT.md`).
- Keep all browser paths relative (`./assets/...`, `./vendor/...`, `./styles/...`, `./src/...`) so static hosting works on subpaths (GitHub Pages, Vercel, local HTTP server).
- Plans and specs (brainstorming, writing-plans): save them in `_ai/plans/`, not `docs/superpowers/`. Agent-skills config goes in this file, never in CLAUDE.md (CLAUDE.md only imports this file).
