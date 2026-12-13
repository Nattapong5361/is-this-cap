import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { dirname, join, relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

import { STAGE_ORDER } from '../../src/core/game-state.js';
import { createAudioManager } from '../../src/core/audio-manager.js';
import {
  HANDS_DOWN_COOLDOWN_MS,
  NO_WAI_TIMEOUT_MS,
  SILENT_WAI_THRESHOLD_MS,
  TOO_QUIET_COOLDOWN_MS,
  VOICE_WITHOUT_WAI_COOLDOWN_MS,
  createInitialState,
  stepAntiCheat
} from '../../src/stages/stage4-manussosi/anti-cheat.js';
import { CHANT_PARTS } from '../../src/stages/stage4-manussosi/chant-data.js';
import { createVoiceDetector } from '../../src/stages/stage4-manussosi/voice-detector.js';
import {
  STAGE1_DURATION_MS,
  createStage1State,
  stepStage1Timer
} from '../../src/stages/stage1-reverse-iq/logic.js';
import {
  INITIAL_SPAWN_COUNT,
  INITIAL_SPAWN_DELAY_MS,
  createStage3State,
  stepStage3Timer
} from '../../src/stages/stage3-fake-x-boss/logic.js';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '../..');

function walkFiles(dir, exts) {
  const out = [];
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const full = join(dir, entry.name);
    if (entry.isDirectory()) {
      out.push(...walkFiles(full, exts));
    } else if (!exts || exts.some((ext) => entry.name.endsWith(ext))) {
      out.push(full);
    }
  }
  return out;
}

describe('runtime regressions', () => {
  test('anti-cheat and timers handle dtMs=0, NaN, negative, Infinity without NaN state and respect exact boundaries', () => {
    let state = createInitialState();

    for (const dtMs of [0, Number.NaN, -100, Number.POSITIVE_INFINITY, undefined]) {
      const res = stepAntiCheat(state, { dtMs, isWai: true, isChanting: true, nowMs: 100 }, CHANT_PARTS);
      assert.equal(Number.isFinite(res.state.partProgress), true);
      assert.equal(res.state.partProgress, 0);
      assert.equal(Number.isFinite(res.state.noWaiMs) && res.state.noWaiMs >= 0, true);
    }

    for (const dt of [0, -500, Number.NaN, Number.POSITIVE_INFINITY]) {
      const s1 = stepStage1Timer(createStage1State(), dt);
      assert.equal(s1.state.remainingMs, STAGE1_DURATION_MS);
      assert.equal(s1.timedOut, false);

      const s3 = stepStage3Timer(createStage3State(), dt);
      assert.equal(s3.spawned, false);
    }
    const s3After = stepStage3Timer(createStage3State(), INITIAL_SPAWN_DELAY_MS);
    assert.equal(s3After.spawned, true);
    assert.equal(s3After.state.activeAds.length, INITIAL_SPAWN_COUNT);

    // Exact HANDS_DOWN_COOLDOWN_MS boundary: 2999ms (suppressed) vs 3000ms (emitted)
    state = stepAntiCheat(state, { dtMs: 500, isWai: true, isChanting: true, nowMs: 1000 }, CHANT_PARTS).state;
    const drop1 = stepAntiCheat(state, { dtMs: 50, isWai: false, isChanting: true, nowMs: 1000 }, CHANT_PARTS);
    assert.deepEqual(drop1.events, ['PLAY_HANDS_DOWN']);
    state = drop1.state;

    state = stepAntiCheat(state, { dtMs: 50, isWai: true, isChanting: true, nowMs: 2000 }, CHANT_PARTS).state;
    const drop2999 = stepAntiCheat(state, {
      dtMs: 50,
      isWai: false,
      isChanting: true,
      nowMs: 1000 + HANDS_DOWN_COOLDOWN_MS - 1
    }, CHANT_PARTS);
    assert.deepEqual(drop2999.events, []);
    state = drop2999.state;

    state = stepAntiCheat(state, {
      dtMs: 10,
      isWai: true,
      isChanting: true,
      nowMs: 1000 + HANDS_DOWN_COOLDOWN_MS - 1
    }, CHANT_PARTS).state;
    const drop3000 = stepAntiCheat(state, {
      dtMs: 1,
      isWai: false,
      isChanting: true,
      nowMs: 1000 + HANDS_DOWN_COOLDOWN_MS
    }, CHANT_PARTS);
    assert.deepEqual(drop3000.events, ['PLAY_HANDS_DOWN']);

    // Exact SILENT_WAI_THRESHOLD_MS (3500 vs 3501) and TOO_QUIET_COOLDOWN_MS (4999 vs 5000)
    const silentState = createInitialState();
    const at3500 = stepAntiCheat(silentState, {
      dtMs: SILENT_WAI_THRESHOLD_MS,
      isWai: true,
      isChanting: false,
      nowMs: 3500
    }, CHANT_PARTS);
    assert.equal(at3500.state.warningCode, 'NONE');
    assert.deepEqual(at3500.events, []);

    const at3501 = stepAntiCheat(at3500.state, {
      dtMs: 1,
      isWai: true,
      isChanting: false,
      nowMs: 3501
    }, CHANT_PARTS);
    assert.equal(at3501.state.warningCode, 'SILENT_WAI');
    assert.deepEqual(at3501.events, ['PLAY_TOO_QUIET']);

    const at4999 = stepAntiCheat(at3501.state, {
      dtMs: TOO_QUIET_COOLDOWN_MS - 1,
      isWai: true,
      isChanting: false,
      nowMs: 3501 + TOO_QUIET_COOLDOWN_MS - 1
    }, CHANT_PARTS);
    assert.deepEqual(at4999.events, []);

    const at5000 = stepAntiCheat(at4999.state, {
      dtMs: 1,
      isWai: true,
      isChanting: false,
      nowMs: 3501 + TOO_QUIET_COOLDOWN_MS
    }, CHANT_PARTS);
    assert.deepEqual(at5000.events, ['PLAY_TOO_QUIET']);

    // Exact NO_WAI_TIMEOUT_MS and VOICE_WITHOUT_WAI_COOLDOWN_MS boundaries
    const noWaiAt10000 = stepAntiCheat(createInitialState(), {
      dtMs: NO_WAI_TIMEOUT_MS,
      isWai: false,
      isChanting: false,
      nowMs: NO_WAI_TIMEOUT_MS
    }, CHANT_PARTS);
    assert.equal(noWaiAt10000.state.warningCode, 'NONE');
    const noWaiAt10001 = stepAntiCheat(noWaiAt10000.state, {
      dtMs: 1,
      isWai: false,
      isChanting: false,
      nowMs: NO_WAI_TIMEOUT_MS + 1
    }, CHANT_PARTS);
    assert.equal(noWaiAt10001.state.warningCode, 'NO_WAI_TIMEOUT');
    assert.deepEqual(noWaiAt10001.events, ['PLAY_NO_WAI_TIMEOUT']);

    const vw1 = stepAntiCheat(createInitialState(), { dtMs: 100, isWai: false, isChanting: true, nowMs: 100 }, CHANT_PARTS);
    assert.deepEqual(vw1.events, ['PLAY_VOICE_WITHOUT_WAI']);
    const vwWithin = stepAntiCheat(vw1.state, {
      dtMs: 100,
      isWai: false,
      isChanting: true,
      nowMs: 100 + VOICE_WITHOUT_WAI_COOLDOWN_MS - 1
    }, CHANT_PARTS);
    assert.deepEqual(vwWithin.events, []);
  });

  test('REGRESSION: voice-detector must not remain stuck isChanting=true during silence when virtual clock resets to 0', async () => {
    const vd = createVoiceDetector({ rmsThreshold: 0.035, holdMs: 220 });
    let fakeByte = 220;
    const fakeCtx = {
      state: 'running',
      createMediaStreamSource() {
        return { connect() {}, disconnect() {} };
      },
      createAnalyser() {
        return {
          fftSize: 1024,
          smoothingTimeConstant: 0.25,
          connect() {},
          disconnect() {},
          getByteTimeDomainData(arr) {
            arr.fill(fakeByte);
          }
        };
      }
    };
    await vd.start({ getAudioTracks: () => [{}] }, fakeCtx);

    const activeSample = vd.getSample(10000);
    assert.equal(activeSample.isChanting, true);

    fakeByte = 128;
    const postResetSample = vd.getSample(0);
    assert.equal(postResetSample.rms, 0);
    assert.equal(
      postResetSample.isChanting,
      false,
      'Silent mic after clock reset to nowMs=0 must report isChanting=false'
    );
  });

  test('REGRESSION: audio-manager stops an earlier monk voice cue even if a second monk cue is triggered while play() is still pending', async () => {
    let resolveFirstPlay;
    const elements = [];

    class PendingPlayAudio {
      constructor(src) {
        this.src = src;
        this.readyState = 2;
        this.paused = true;
        this.pauseCalls = 0;
        elements.push(this);
      }
      addEventListener() {}
      load() {}
      play() {
        this.paused = false;
        if (this.src.includes('monk_ask')) {
          return new Promise((resolve) => {
            resolveFirstPlay = resolve;
          });
        }
        return Promise.resolve();
      }
      pause() {
        this.pauseCalls += 1;
        this.paused = true;
      }
    }

    const audio = createAudioManager({
      AudioCtor: PendingPlayAudio,
      speechSynthesis: null,
      UtteranceCtor: null
    });

    const p1 = audio.play('monk_ask');
    const p2 = audio.play('monk_hands_down');
    await p2;
    resolveFirstPlay();
    await p1;

    const askEl = elements.find((el) => el.src.includes('monk_ask'));
    assert.equal(
      askEl.paused,
      true,
      'Earlier pending monk_ask must be paused/cancelled when monk_hands_down plays'
    );
  });

  test('REGRESSION: play(temple_bell) muted while audio.play() is pending must not trigger oscillator chime or log audio/chime', async () => {
    let rejectBellPlay;
    let oscillatorCount = 0;

    class PendingFailBellAudio {
      constructor(src) {
        this.src = src;
        this.readyState = 0;
        this.volume = 1;
      }
      addEventListener() {}
      load() {}
      pause() {}
      play() {
        return new Promise((_, reject) => {
          rejectBellPlay = reject;
        });
      }
    }

    const audio = createAudioManager({
      AudioCtor: PendingFailBellAudio,
      speechSynthesis: null,
      UtteranceCtor: null,
      audioContext: {
        state: 'running',
        currentTime: 0,
        destination: {},
        createGain() {
          return {
            connect() {},
            gain: { setValueAtTime() {}, exponentialRampToValueAtTime() {} }
          };
        },
        createOscillator() {
          oscillatorCount += 1;
          return {
            type: 'sine',
            frequency: { value: 0 },
            connect() {},
            start() {},
            stop() {}
          };
        }
      }
    });

    const bellPromise = audio.play('temple_bell');
    audio.setMuted(true);
    rejectBellPlay(new Error('NotSupportedError'));
    const res = await bellPromise;

    assert.equal(oscillatorCount, 0, 'Web Audio chime must not play after setMuted(true)');
    assert.deepEqual(res, { mode: 'muted', cueId: 'temple_bell' });
  });
});

describe('structural & v2.1 hygiene regressions', () => {
  test('4-stage architecture: STAGE_ORDER, stage directories, no obsolete stage1-homophone/stage5-manussosi, minimal index.html', () => {
    assert.equal(STAGE_ORDER.length, 4);
    assert.deepEqual(STAGE_ORDER, [
      'stage1-reverse-iq',
      'stage2-human-alarm',
      'stage3-fake-x-boss',
      'stage4-manussosi'
    ]);

    const stageDirs = readdirSync(join(ROOT, 'src', 'stages'), { withFileTypes: true })
      .filter((d) => d.isDirectory())
      .map((d) => d.name)
      .sort();
    assert.deepEqual(stageDirs, [...STAGE_ORDER].sort());
    assert.equal(existsSync(join(ROOT, 'src', 'stages', 'stage1-homophone-grid')), false);
    assert.equal(existsSync(join(ROOT, 'src', 'stages', 'stage5-manussosi')), false);

    const html = readFileSync(join(ROOT, 'index.html'), 'utf8');
    assert.equal(html.includes('app-topbar'), false);
    assert.equal(html.includes('demo-toggle-btn'), false);
    assert.equal(html.includes('id="mute-toggle-btn"'), true);
    assert.equal(html.includes('id="audience-qr-mount"'), true);
    assert.equal(html.includes('ผ่านด่านที่ 1 / 4'), true);
  });

  test('relative paths only and zero external CDN URLs across index.html, styles/, and src/', () => {
    const files = [
      join(ROOT, 'index.html'),
      ...walkFiles(join(ROOT, 'styles'), ['.css']),
      ...walkFiles(join(ROOT, 'src'), ['.js', '.mjs'])
    ];
    const cdnRe = /https?:\/\/[a-zA-Z0-9.-]+/;
    const absAssetRe = /['"`(]\/(assets|vendor|src|styles|public)\//;

    for (const file of files) {
      const content = readFileSync(file, 'utf8');
      const rel = relative(ROOT, file);
      assert.equal(cdnRe.test(content), false, `External CDN URL found in ${rel}`);
      assert.equal(absAssetRe.test(content), false, `Absolute asset path found in ${rel}`);
    }
  });

  test('KaTeX, QRCode, and MediaPipe Hands assets are vendored locally and linked in index.html', () => {
    assert.equal(existsSync(join(ROOT, 'vendor', 'katex', 'katex.min.js')), true);
    assert.equal(existsSync(join(ROOT, 'vendor', 'katex', 'katex.min.css')), true);
    const katexFonts = readdirSync(join(ROOT, 'vendor', 'katex', 'fonts'));
    assert.ok(katexFonts.some((f) => f.endsWith('.woff2')), 'KaTeX .woff2 fonts must exist');
    assert.equal(existsSync(join(ROOT, 'vendor', 'qrcode', 'qrcode.min.js')), true);
    assert.equal(existsSync(join(ROOT, 'vendor', 'mediapipe', 'hands', 'hands.js')), true);

    const html = readFileSync(join(ROOT, 'index.html'), 'utf8');
    assert.equal(html.includes('./vendor/katex/katex.min.css'), true);
    assert.equal(html.includes('./vendor/katex/katex.min.js'), true);
    assert.equal(html.includes('./vendor/qrcode/qrcode.min.js'), true);
  });

  test('Stage 4 video uses playsinline/muted and Stage 3 & mobile viewport CSS enforce touch-action and clearance', () => {
    const stage4Src = readFileSync(join(ROOT, 'src', 'stages', 'stage4-manussosi', 'stage4.js'), 'utf8');
    assert.equal(stage4Src.includes('playsinline'), true);
    assert.equal(stage4Src.includes('playsInline = true'), true);
    assert.equal(stage4Src.includes('muted = true'), true);

    const stage3Src = readFileSync(join(ROOT, 'src', 'stages', 'stage3-fake-x-boss', 'stage3.js'), 'utf8');
    assert.equal(stage3Src.includes("touchAction = 'none'"), true);

    const css = readFileSync(join(ROOT, 'styles', 'main.css'), 'utf8');
    assert.equal(css.includes('touch-action: none'), true);
    assert.equal(/\.stage-viewport\s*\{[^}]*padding:\s*64px/.test(css), true);
    assert.equal(/\.stage-grid\s*\{[^}]*grid-template-columns:\s*1fr/.test(css), true);
    assert.equal(/\.alarm-list\s*\{[^}]*overflow-y:\s*auto/.test(css), true);
    assert.equal(/\.math-problem-box\s*\{[^}]*overflow-x:\s*auto/.test(css), true);
  });
});
