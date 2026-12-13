import test from 'node:test';
import assert from 'node:assert/strict';
import { createStageManager } from '../../src/core/stage-registry.js';
import { createAudioManager } from '../../src/core/audio-manager.js';
import { ANTI_CHEAT_MESSAGES } from '../../src/stages/stage4-manussosi/anti-cheat.js';

const ROAST_TEXT = ANTI_CHEAT_MESSAGES.SILENT_WAI;
const MONK_CUES = ['monk_ask', 'monk_hands_down', 'monk_too_quiet', 'monk_pass'];

const flush = async (n = 6) => {
  for (let i = 0; i < n; i += 1) await new Promise((r) => setImmediate(r));
};
const fire = (p) => {
  if (p && typeof p.then === 'function') p.then(() => {}, () => {});
  return p;
};

function createMockMountEl() {
  return {
    childrenCleared: 0,
    innerHTML: 'initial',
    replaceChildren() {
      this.childrenCleared += 1;
      this.innerHTML = '';
    }
  };
}

function createAudioParam(value = 0) {
  return {
    value,
    setValueAtTime(v) { this.value = v; return this; },
    linearRampToValueAtTime(v) { this.value = v; return this; },
    exponentialRampToValueAtTime(v) { this.value = v; return this; },
    setTargetAtTime(v) { this.value = v; return this; },
    cancelScheduledValues() { return this; }
  };
}

function createAudioHarness({ playMode = 'resolve', roastCuePaths } = {}) {
  const order = [];
  const instances = [];
  const spoken = [];
  const oscillators = [];
  const contextInstances = [];
  let cancelCount = 0;

  class FakeAudio {
    constructor(src = '') {
      this.src = src;
      this.paused = true;
      this.volume = 1;
      this.readyState = 2;
      this.currentTime = 0;
      this.preload = 'auto';
      this.loop = false;
      this.muted = false;
      this.playCalls = 0;
      this.pauseCalls = 0;
      this._listeners = new Map();
      instances.push(this);
    }
    play() {
      this.playCalls += 1;
      order.push(`play:${this.src}`);
      if (playMode === 'reject') {
        const err = new Error('NotSupportedError');
        err.name = 'NotSupportedError';
        return Promise.reject(err);
      }
      this.paused = false;
      return Promise.resolve();
    }
    pause() { this.pauseCalls += 1; this.paused = true; }
    load() {}
    addEventListener(type, fn) {
      if (!this._listeners.has(type)) this._listeners.set(type, new Set());
      this._listeners.get(type).add(fn);
    }
    removeEventListener(type, fn) { this._listeners.get(type)?.delete(fn); }
  }

  const speechSynthesis = {
    speaking: false,
    pending: false,
    paused: false,
    speak(u) { spoken.push(u); order.push('speak'); },
    cancel() { cancelCount += 1; order.push('cancel'); },
    getVoices() { return []; }
  };

  class FakeUtterance {
    constructor(text = '') {
      this.text = text;
      this.lang = '';
      this.rate = 1;
      this.pitch = 1;
      this.volume = 1;
    }
  }

  class FakeAudioContext {
    constructor() {
      this.state = 'suspended';
      this.currentTime = 0;
      this.sampleRate = 44_100;
      this.destination = { kind: 'destination' };
      this.resumedCount = 0;
      contextInstances.push(this);
    }
    resume() {
      this.resumedCount += 1;
      order.push('resume');
      this.state = 'running';
      return Promise.resolve();
    }
    suspend() { this.state = 'suspended'; return Promise.resolve(); }
    close() { this.state = 'closed'; return Promise.resolve(); }
    createOscillator() {
      const osc = {
        type: 'sine',
        frequency: createAudioParam(440),
        connect(n) { return n; },
        disconnect() {},
        start() { this.started = true; },
        stop() { this.stopped = true; }
      };
      oscillators.push(osc);
      return osc;
    }
    createGain() { return { gain: createAudioParam(1), connect(n) { return n; }, disconnect() {} }; }
  }

  const audio = createAudioManager({
    AudioCtor: FakeAudio,
    speechSynthesis,
    UtteranceCtor: FakeUtterance,
    AudioContextCtor: FakeAudioContext,
    ...(roastCuePaths ? { roastCuePaths } : {})
  });

  return {
    audio,
    order,
    instances,
    spoken,
    oscillators,
    contextInstances,
    get cancelCount() { return cancelCount; },
    played: () => instances.filter((i) => i.playCalls > 0)
  };
}

test('stage-registry validates definitions, enforces uniqueness, and supports modular multi-stage lifecycle', async () => {
  const mountEl = createMockMountEl();
  const completedResults = [];
  const audio = { dummy: true };
  const manager = createStageManager({
    mountEl,
    audio,
    onComplete: (res) => completedResults.push(res)
  });

  assert.throws(() => manager.register(null));
  assert.throws(() => manager.register({ id: '', mount() {} }));
  assert.throws(() => manager.register({ id: 'bad-stage' }));

  const lifecycle = [];
  const stage1 = {
    id: 'stage1-reverse-iq',
    title: 'Stage 1',
    async mount(container, ctx) {
      assert.equal(container, mountEl);
      assert.equal(ctx.audio, audio);
      assert.equal(ctx.flavor, 'extra');
      lifecycle.push('mount:stage1');
      return {
        reset() {
          lifecycle.push('reset:stage1');
        },
        destroy() {
          lifecycle.push('destroy:stage1');
        },
        demoActions: {
          skipPart() {
            ctx.onStageComplete({ certifiedLabel: 'NO CAP' });
          }
        }
      };
    }
  };

  const stage2 = {
    id: 'stage2-human-alarm',
    title: 'Stage 2',
    mount() {
      lifecycle.push('mount:stage2');
      return {
        reset() {
          lifecycle.push('reset:stage2');
        },
        destroy() {
          lifecycle.push('destroy:stage2');
        }
      };
    }
  };

  manager.register(stage1);
  assert.throws(() => manager.register(stage1));
  manager.register(stage2);

  assert.equal(manager.getStages().length, 2);
  assert.equal(Object.isFrozen(manager.getStages()), true);
  assert.equal(manager.getActiveStageId(), null);

  await assert.rejects(() => manager.start('non-existent'));

  await manager.start('stage1-reverse-iq', { flavor: 'extra' });
  assert.equal(manager.getActiveStageId(), 'stage1-reverse-iq');
  assert.ok(manager.getDemoActions()?.skipPart);

  await manager.resetCurrent();
  manager.getDemoActions().skipPart();
  assert.deepEqual(completedResults, [{ certifiedLabel: 'NO CAP', stageId: 'stage1-reverse-iq' }]);

  await manager.start('stage2-human-alarm');
  assert.equal(manager.getActiveStageId(), 'stage2-human-alarm');
  assert.equal(manager.getDemoActions(), null);

  await manager.destroyCurrent();
  assert.equal(manager.getActiveStageId(), null);
  await assert.doesNotReject(() => manager.resetCurrent());
  await assert.doesNotReject(() => manager.destroyCurrent());

  assert.deepEqual(lifecycle, [
    'mount:stage1',
    'reset:stage1',
    'destroy:stage1',
    'mount:stage2',
    'destroy:stage2'
  ]);
  assert.ok(mountEl.childrenCleared >= 3);
});

test('audio-manager: mute state stops active audio/speech and logs muted entries without playback', async () => {
  const h = createAudioHarness();
  assert.equal(h.audio.isMuted(), false);
  assert.equal(h.audio.setMuted(true), true);
  assert.equal(h.audio.isMuted(), true);
  assert.equal(h.audio.toggleMuted(), false);
  assert.equal(h.audio.isMuted(), false);

  await h.audio.play('monk_ask');
  const active = h.played().find((i) => i.src.includes('monk_ask'));
  assert.ok(active);
  const cancelsBefore = h.cancelCount;
  assert.equal(h.audio.toggleMuted(), true);
  assert.equal(active.paused, true);
  assert.ok(h.cancelCount > cancelsBefore);

  h.audio.clearLog();
  const resAsk = await h.audio.play('monk_ask');
  const resBell = await h.audio.play('temple_bell');
  const resRoast = await h.audio.speakRoast(ROAST_TEXT);

  assert.deepEqual(resAsk, { mode: 'muted', cueId: 'monk_ask' });
  assert.deepEqual(resBell, { mode: 'muted', cueId: 'temple_bell' });
  assert.deepEqual(resRoast, { mode: 'muted', cueId: 'roast', roastMode: 'normal' });
  assert.equal(h.played().length, 1); // only pre-mute monk_ask
  assert.equal(h.spoken.length, 0);
  assert.equal(h.oscillators.length, 0);

  const log = h.audio.getLog();
  for (const cueId of ['monk_ask', 'temple_bell', 'roast']) {
    const entry = log.find((e) => e.cueId === cueId);
    assert.ok(entry);
    assert.equal(entry.mode, 'muted');
    assert.equal(typeof entry.timestamp, 'number');
  }
});

test('audio-manager: unlock cancels speech synchronously before AudioContext.resume, recreates closed context, and preloads 5 cues', async () => {
  const h = createAudioHarness();
  const ctx1 = h.audio.getAudioContext();
  assert.equal(ctx1.state, 'suspended');

  let preloadCalls = 0;
  const origPreload = h.audio.preload;
  h.audio.preload = function patchedPreload(...args) {
    preloadCalls += 1;
    return origPreload.apply(this, args);
  };

  const pending = h.audio.unlock();
  assert.ok(h.cancelCount >= 1, 'speechSynth.cancel must run synchronously before await resume');
  await pending;

  assert.equal(preloadCalls, 1);
  assert.equal(ctx1.state, 'running');
  assert.equal(h.instances.length, 5);
  assert.ok(h.order.indexOf('cancel') < h.order.indexOf('resume'));

  ctx1.state = 'closed';
  const ctx2 = h.audio.getAudioContext();
  assert.notEqual(ctx2, ctx1);
  assert.equal(h.contextInstances.length, 2);
});

test('audio-manager: play() layers temple_bell, cancels overlapping monk cues, and handles unknown cue', async () => {
  const h = createAudioHarness();
  for (const cueId of ['monk_ask', 'temple_bell', 'monk_hands_down', 'monk_too_quiet', 'monk_pass']) {
    const res = await h.audio.play(cueId);
    assert.deepEqual(res, { mode: 'audio', cueId });
  }

  const bySrc = new Map(h.instances.map((el) => [el.src, el]));
  assert.equal(bySrc.get('./assets/audio/temple_bell.mp3').pauseCalls, 0);
  assert.equal(bySrc.get('./assets/audio/monk_ask.mp3').pauseCalls, 1);

  const noopRes = await h.audio.play('unknown_cue');
  assert.deepEqual(noopRes, { mode: 'noop', cueId: 'unknown_cue' });
});

test('audio-manager: speakRoast normal vs monk params, mutual cancellation with monk cues, temple_bell layering, and roastCuePaths/audioSrc', async () => {
  const h = createAudioHarness();
  h.audio.clearLog();

  await h.audio.speakRoast(ROAST_TEXT);
  assert.equal(h.spoken.length, 1);
  assert.equal(h.spoken[0].lang, 'th-TH');
  assert.equal(h.spoken[0].rate, 1.15);
  assert.equal(h.spoken[0].pitch, 1.1);
  assert.ok(h.audio.getLog().some((e) => e.cueId === 'roast' && e.mode === 'speech' && e.roastMode === 'normal'));

  await h.audio.speakRoast(ROAST_TEXT, { mode: 'monk' });
  assert.equal(h.spoken.length, 2);
  assert.equal(h.spoken[1].lang, 'th-TH');
  assert.equal(h.spoken[1].rate, 0.85);
  assert.equal(h.spoken[1].pitch, 0.75);
  assert.ok(h.audio.getLog().some((e) => e.cueId === 'roast-monk' && e.mode === 'speech' && e.roastMode === 'monk'));

  const emptyRes = await h.audio.speakRoast('');
  assert.deepEqual(emptyRes, { mode: 'noop', cueId: 'roast', roastMode: 'normal' });

  // Zero speculative requests for unregistered roast audio
  assert.equal(h.instances.filter((i) => /roast/i.test(i.src)).length, 0);

  // Mutual cancellation: speakRoast stops monk_ask
  await h.audio.play('monk_ask');
  const monkAsk = h.played().find((i) => i.src.includes('monk_ask'));
  assert.equal(monkAsk.paused, false);
  await h.audio.speakRoast(ROAST_TEXT);
  assert.equal(monkAsk.paused, true);

  // Explicit audioSrc played first; temple_bell layers without pausing roast audio; monk cue pauses roast audio
  const explicitSrc = './assets/audio/explicit_roast.mp3';
  const resSrc = await h.audio.speakRoast(ROAST_TEXT, { audioSrc: explicitSrc, volume: 0.5 });
  assert.deepEqual(resSrc, { mode: 'audio', cueId: 'roast', roastMode: 'normal' });
  const roastEl = h.played().find((i) => i.src === explicitSrc);
  assert.ok(roastEl);
  assert.equal(roastEl.volume, 0.5);
  assert.equal(roastEl.paused, false);

  await h.audio.play('temple_bell');
  assert.equal(roastEl.paused, false, 'temple_bell must layer without pausing roast audio');

  await h.audio.play('monk_hands_down');
  assert.equal(roastEl.paused, true, 'monk cue must pause active roast audio');

  // Registered roastCuePaths entry plays audio and falls back to speech on failure
  const hCustom = createAudioHarness({ roastCuePaths: { roast_custom: './assets/audio/roast_custom.mp3' } });
  const resCustom = await hCustom.audio.speakRoast(ROAST_TEXT, { cueId: 'roast_custom' });
  assert.deepEqual(resCustom, { mode: 'audio', cueId: 'roast_custom', roastMode: 'normal' });
  assert.equal(hCustom.spoken.length, 0);

  const hFail = createAudioHarness({
    playMode: 'reject',
    roastCuePaths: { roast_custom: './assets/audio/roast_custom.mp3' }
  });
  const resFail = await hFail.audio.speakRoast(ROAST_TEXT, { cueId: 'roast_custom' });
  assert.deepEqual(resFail, { mode: 'speech', cueId: 'roast_custom', roastMode: 'normal' });
  assert.equal(hFail.spoken.length, 1);

  h.audio.clearLog();
  assert.deepEqual(h.audio.getLog(), []);
});

test('audio-manager falls back immediately on first call when mp3 rejects/404s and stopAll handles unready audio safely', async () => {
  const h = createAudioHarness({ playMode: 'reject' });
  const speechDeps = {
    spoken: [],
    cancelCount: 0
  };
  class UnreadyFailingAudio {
    constructor(src) {
      this.src = src;
      this.preload = '';
      this.volume = 1;
      this.readyState = 0;
    }
    get currentTime() { return 0; }
    set currentTime(_val) { throw new Error('InvalidStateError: readyState === 0'); }
    addEventListener() {}
    load() {}
    async play() { throw new Error('404 Not Found'); }
    pause() {}
  }
  class Utterance {
    constructor(text) { this.text = text; this.lang = ''; this.pitch = 1; this.rate = 1; }
  }
  const audio = createAudioManager({
    AudioCtor: UnreadyFailingAudio,
    AudioContextCtor: h.contextInstances[0]?.constructor ?? class {
      constructor() { this.state = 'running'; this.currentTime = 0; this.destination = {}; }
      createGain() { return { gain: createAudioParam(1), connect() {} }; }
      createOscillator() {
        const osc = { type: 'sine', frequency: createAudioParam(440), connect() {}, start() { h.oscillators.push(osc); }, stop() {} };
        return osc;
      }
    },
    speechSynthesis: {
      cancel() { speechDeps.cancelCount += 1; },
      speak(u) { speechDeps.spoken.push(u); }
    },
    UtteranceCtor: Utterance
  });

  const askRes = await audio.play('monk_ask');
  assert.deepEqual(askRes, { mode: 'speech', cueId: 'monk_ask' });
  assert.equal(speechDeps.spoken.length, 1);
  assert.equal(speechDeps.spoken[0].lang, 'th-TH');
  assert.equal(speechDeps.spoken[0].pitch, 0.75);
  assert.equal(speechDeps.spoken[0].rate, 0.85);
  assert.match(speechDeps.spoken[0].text, /มนุสฺโสสิ/);

  const bellRes = await audio.play('temple_bell');
  assert.deepEqual(bellRes, { mode: 'chime', cueId: 'temple_bell' });

  assert.doesNotThrow(() => audio.stopAll());
  assert.ok(speechDeps.cancelCount >= 2);
});
