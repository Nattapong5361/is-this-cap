import test from 'node:test';
import assert from 'node:assert/strict';
import {
  HANDS_DOWN_COOLDOWN_MS,
  SILENT_WAI_THRESHOLD_MS,
  TOO_QUIET_COOLDOWN_MS,
  createInitialState,
  stepAntiCheat
} from '../../src/stages/stage5-manussosi/anti-cheat.js';
import { createVoiceDetector } from '../../src/stages/stage5-manussosi/voice-detector.js';
import { createAudioManager } from '../../src/core/audio-manager.js';

test('anti-cheat handles dtMs=0, NaN, negative, Infinity without NaN state and respects exact millisecond boundaries', () => {
  let state = createInitialState();

  for (const dtMs of [0, Number.NaN, -100, Number.POSITIVE_INFINITY, undefined]) {
    const res = stepAntiCheat(state, { dtMs, isWai: true, isChanting: true, nowMs: 100 });
    assert.equal(Number.isFinite(res.state.partProgress), true);
    assert.equal(res.state.partProgress, 0);
  }

  // Exact HANDS_DOWN_COOLDOWN_MS boundary: 2999ms (suppressed) vs 3000ms (emitted)
  state = stepAntiCheat(state, { dtMs: 500, isWai: true, isChanting: true, nowMs: 1000 }).state;
  const drop1 = stepAntiCheat(state, { dtMs: 50, isWai: false, isChanting: true, nowMs: 1000 });
  assert.deepEqual(drop1.events, ['PLAY_HANDS_DOWN']);
  state = drop1.state;

  state = stepAntiCheat(state, { dtMs: 50, isWai: true, isChanting: true, nowMs: 2000 }).state;
  const drop2999 = stepAntiCheat(state, {
    dtMs: 50,
    isWai: false,
    isChanting: true,
    nowMs: 1000 + HANDS_DOWN_COOLDOWN_MS - 1
  });
  assert.deepEqual(drop2999.events, []);
  state = drop2999.state;

  state = stepAntiCheat(state, {
    dtMs: 10,
    isWai: true,
    isChanting: true,
    nowMs: 1000 + HANDS_DOWN_COOLDOWN_MS - 1
  }).state;
  const drop3000 = stepAntiCheat(state, {
    dtMs: 1,
    isWai: false,
    isChanting: true,
    nowMs: 1000 + HANDS_DOWN_COOLDOWN_MS
  });
  assert.deepEqual(drop3000.events, ['PLAY_HANDS_DOWN']);

  // Exact SILENT_WAI_THRESHOLD_MS (3500 vs 3501) and TOO_QUIET_COOLDOWN_MS (4999 vs 5000)
  let silentState = createInitialState();
  const at3500 = stepAntiCheat(silentState, {
    dtMs: SILENT_WAI_THRESHOLD_MS,
    isWai: true,
    isChanting: false,
    nowMs: 3500
  });
  assert.equal(at3500.state.warningCode, 'NONE');
  assert.deepEqual(at3500.events, []);

  const at3501 = stepAntiCheat(at3500.state, {
    dtMs: 1,
    isWai: true,
    isChanting: false,
    nowMs: 3501
  });
  assert.equal(at3501.state.warningCode, 'SILENT_WAI');
  assert.deepEqual(at3501.events, ['PLAY_TOO_QUIET']);

  const at4999 = stepAntiCheat(at3501.state, {
    dtMs: TOO_QUIET_COOLDOWN_MS - 1,
    isWai: true,
    isChanting: false,
    nowMs: 3501 + TOO_QUIET_COOLDOWN_MS - 1
  });
  assert.deepEqual(at4999.events, []);

  const at5000 = stepAntiCheat(at4999.state, {
    dtMs: 1,
    isWai: true,
    isChanting: false,
    nowMs: 3501 + TOO_QUIET_COOLDOWN_MS
  });
  assert.deepEqual(at5000.events, ['PLAY_TOO_QUIET']);
});

test('REGRESSION: voice-detector must not remain stuck isChanting=true during silence when virtual clock resets to 0', async () => {
  const vd = createVoiceDetector({ rmsThreshold: 0.035, holdMs: 220 });
  let fakeByte = 220; // loud voice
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

  // Voice active at t = 10000ms
  const activeSample = vd.getSample(10000);
  assert.equal(activeSample.isChanting, true);

  // Stage 1 Reset resets virtualNowMs back to 0 while mic is completely silent (byte = 128 -> rms = 0)
  fakeByte = 128;
  const postResetSample = vd.getSample(0);
  assert.equal(postResetSample.rms, 0);
  assert.equal(
    postResetSample.isChanting,
    false,
    'Silent mic after clock reset to nowMs=0 must report isChanting=false (not hold from pre-reset t=10000ms)'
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
