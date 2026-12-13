import test from 'node:test';
import assert from 'node:assert/strict';
import { createStageManager } from '../../src/core/stage-registry.js';
import { createAudioManager } from '../../src/core/audio-manager.js';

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

function createFakeAudioContextClass() {
  const instances = [];
  class FakeAudioContext {
    constructor() {
      this.state = 'suspended';
      this.currentTime = 0;
      this.destination = {};
      this.resumedCount = 0;
      this.oscillatorsStarted = 0;
      instances.push(this);
    }
    async resume() {
      this.resumedCount += 1;
      this.state = 'running';
    }
    createGain() {
      return {
        gain: {
          setValueAtTime() {},
          exponentialRampToValueAtTime() {}
        },
        connect() {}
      };
    }
    createOscillator() {
      return {
        type: 'sine',
        frequency: { value: 0 },
        connect() {},
        start: () => {
          this.oscillatorsStarted += 1;
        },
        stop() {}
      };
    }
  }
  return { FakeAudioContext, instances };
}

function createFakeSpeechDeps() {
  const spoken = [];
  let cancelCount = 0;
  class FakeUtterance {
    constructor(text) {
      this.text = text;
      this.lang = '';
      this.pitch = 1;
      this.rate = 1;
    }
  }
  const speechSynthesis = {
    cancel() {
      cancelCount += 1;
    },
    speak(utterance) {
      spoken.push(utterance);
    }
  };
  return {
    UtteranceCtor: FakeUtterance,
    speechSynthesis,
    spoken,
    getCancelCount: () => cancelCount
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

  // Invalid stage definitions throw
  assert.throws(() => manager.register(null));
  assert.throws(() => manager.register({ id: '', mount() {} }));
  assert.throws(() => manager.register({ id: 'bad-stage' }));

  const lifecycle = [];
  const stage1 = {
    id: 'stage1-manussosi',
    title: 'Stage 1',
    async mount(container, ctx) {
      assert.equal(container, mountEl);
      assert.equal(ctx.audio, audio);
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
    id: 'stage2-future',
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

  await manager.start('stage1-manussosi');
  assert.equal(manager.getActiveStageId(), 'stage1-manussosi');
  assert.ok(manager.getDemoActions()?.skipPart);

  await manager.resetCurrent();
  manager.getDemoActions().skipPart();
  assert.deepEqual(completedResults, [{ certifiedLabel: 'NO CAP', stageId: 'stage1-manussosi' }]);

  // Starting Stage 2 destroys Stage 1 cleanly before mounting Stage 2
  await manager.start('stage2-future');
  assert.equal(manager.getActiveStageId(), 'stage2-future');
  assert.equal(manager.getDemoActions(), null);

  await manager.destroyCurrent();
  assert.equal(manager.getActiveStageId(), null);

  assert.deepEqual(lifecycle, [
    'mount:stage1',
    'reset:stage1',
    'destroy:stage1',
    'mount:stage2',
    'destroy:stage2'
  ]);
  assert.ok(mountEl.childrenCleared >= 3);
});

test('audio-manager unlocks/recreates AudioContext, logs all 5 cues, layers temple_bell, and stops overlapping monk voices', async () => {
  const { FakeAudioContext, instances } = createFakeAudioContextClass();
  const speechDeps = createFakeSpeechDeps();
  const createdAudios = [];

  class FakeAudio {
    constructor(src) {
      this.src = src;
      this.preload = '';
      this.volume = 1;
      this.readyState = 2;
      this.currentTime = 0;
      this.playCalls = 0;
      this.pauseCalls = 0;
      this.listeners = {};
      createdAudios.push(this);
    }
    addEventListener(evt, fn) {
      this.listeners[evt] = fn;
    }
    load() {}
    async play() {
      this.playCalls += 1;
    }
    pause() {
      this.pauseCalls += 1;
    }
  }

  const audio = createAudioManager({
    AudioCtor: FakeAudio,
    audioContext: FakeAudioContext,
    speechSynthesis: speechDeps.speechSynthesis,
    UtteranceCtor: speechDeps.UtteranceCtor
  });

  await audio.unlock();
  const ctx1 = audio.getAudioContext();
  assert.equal(ctx1.state, 'running');
  assert.equal(createdAudios.length, 5);

  // If context closes later, getAudioContext recreates it safely
  ctx1.state = 'closed';
  const ctx2 = audio.getAudioContext();
  assert.notEqual(ctx2, ctx1);
  assert.equal(instances.length, 2);

  // Play all 5 cues and verify monk-voice overlap vs temple_bell layering
  const cues = ['monk_ask', 'temple_bell', 'monk_hands_down', 'monk_too_quiet', 'monk_pass'];
  for (const cueId of cues) {
    const res = await audio.play(cueId);
    assert.deepEqual(res, { mode: 'audio', cueId });
  }

  const byCue = new Map(createdAudios.map((el) => [el.src, el]));
  const askEl = byCue.get('./assets/audio/monk_ask.mp3');
  const bellEl = byCue.get('./assets/audio/temple_bell.mp3');

  // Playing temple_bell after monk_ask must NOT pause monk_ask; playing monk_hands_down MUST pause monk_ask
  assert.equal(bellEl.pauseCalls, 0);
  assert.equal(askEl.pauseCalls, 1);

  const log = audio.getLog();
  assert.deepEqual(log.map((entry) => entry.cueId), cues);
  assert.equal(log.every((entry) => entry.mode === 'audio' && typeof entry.timestamp === 'number'), true);

  audio.clearLog();
  assert.deepEqual(audio.getLog(), []);

  const noopRes = await audio.play('unknown_cue');
  assert.deepEqual(noopRes, { mode: 'noop', cueId: 'unknown_cue' });
});

test('audio-manager falls back immediately on first call when mp3 rejects/404s and stopAll handles unready audio safely', async () => {
  const { FakeAudioContext, instances } = createFakeAudioContextClass();
  const speechDeps = createFakeSpeechDeps();

  class FailingAudio {
    constructor(src) {
      this.src = src;
      this.preload = '';
      this.volume = 1;
      this.readyState = 0; // Unready audio element
      this.listeners = {};
    }
    get currentTime() {
      return 0;
    }
    set currentTime(_val) {
      throw new Error('InvalidStateError: readyState === 0');
    }
    addEventListener(evt, fn) {
      this.listeners[evt] = fn;
    }
    load() {}
    async play() {
      throw new Error('404 Not Found');
    }
    pause() {}
  }

  const audio = createAudioManager({
    AudioCtor: FailingAudio,
    audioContext: FakeAudioContext,
    speechSynthesis: speechDeps.speechSynthesis,
    UtteranceCtor: speechDeps.UtteranceCtor
  });

  // Call play BEFORE preload() to verify first-call immediate fallback
  const askRes = await audio.play('monk_ask');
  assert.deepEqual(askRes, { mode: 'speech', cueId: 'monk_ask' });
  assert.equal(speechDeps.spoken.length, 1);
  assert.equal(speechDeps.spoken[0].lang, 'th-TH');
  assert.equal(speechDeps.spoken[0].pitch, 0.7);
  assert.equal(speechDeps.spoken[0].rate, 0.85);
  assert.match(speechDeps.spoken[0].text, /มนุสฺโสสิ/);

  // temple_bell falls back to oscillator chime
  const bellRes = await audio.play('temple_bell');
  assert.deepEqual(bellRes, { mode: 'chime', cueId: 'temple_bell' });
  assert.ok(instances[0].oscillatorsStarted >= 4);

  // stopAll() must not throw on readyState === 0 elements
  assert.doesNotThrow(() => audio.stopAll());
  assert.ok(speechDeps.getCancelCount() >= 2);
});
