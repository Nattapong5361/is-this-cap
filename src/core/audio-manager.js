const CUE_PATHS = Object.freeze({
  temple_bell: './assets/audio/temple_bell.mp3',
  monk_ask: './assets/audio/monk_ask.mp3',
  monk_hands_down: './assets/audio/monk_hands_down.mp3',
  monk_too_quiet: './assets/audio/monk_too_quiet.mp3',
  monk_pass: './assets/audio/monk_pass.mp3'
});

const DEFAULT_VOLUMES = Object.freeze({
  temple_bell: 0.4,
  monk_ask: 1,
  monk_hands_down: 1,
  monk_too_quiet: 1,
  monk_pass: 1
});

const SPEECH_TEXT = Object.freeze({
  monk_ask: 'มนุสฺโสสิ เธอเป็นมนุษย์ใช่ไหม จงพนมมือแล้วสวดมนต์เพื่อยืนยันตัวตน',
  monk_hands_down: 'อ้าว มือตกแล้วนะโยม พนมมือให้เรียบร้อยก่อน หรือว่าเจ้าคือพญานาคปลอมตัวมา',
  monk_too_quiet: 'พนมมือสวยแล้วโยม แต่สวดในใจอาตมาไม่ได้ยิน กรุณาเปล่งเสียงออกมาด้วย',
  monk_pass: 'สาธุ ยืนยันแล้วว่าเจ้าคือมนุษย์ตัวจริง ไม่ใช่พญานาคหรือบอท'
});

const MONK_SPEECH_OPTIONS = Object.freeze({ rate: 0.85, pitch: 0.75 });
const NORMAL_SPEECH_OPTIONS = Object.freeze({ rate: 1.15, pitch: 1.1 });

function getGlobalAudioContextCtor() {
  return globalThis.AudioContext || globalThis.webkitAudioContext || null;
}

export function createAudioManager(deps = {}) {
  const AudioCtor = deps.AudioCtor !== undefined ? deps.AudioCtor : (globalThis.Audio ?? null);
  const speechSynth = deps.speechSynthesis !== undefined ? deps.speechSynthesis : (globalThis.speechSynthesis ?? null);
  const UtteranceCtor = deps.UtteranceCtor !== undefined
    ? deps.UtteranceCtor
    : (globalThis.SpeechSynthesisUtterance ?? null);
  const injectedCtx = deps.audioContext && typeof deps.audioContext === 'object' ? deps.audioContext : null;
  const AudioContextCtor = typeof deps.audioContext === 'function'
    ? deps.audioContext
    : (deps.AudioContextCtor ?? getGlobalAudioContextCtor());
  const roastCuePaths = deps.roastCuePaths && typeof deps.roastCuePaths === 'object'
    ? { ...deps.roastCuePaths }
    : {};

  const log = [];
  const brokenCues = new Set();
  const brokenRoastSrcs = new Set();
  const cueAudios = new Map();
  const roastAudios = new Map();
  let ctx = injectedCtx;
  let activeMonkAudio = null;
  let monkPlaySeq = 0;
  let muted = false;

  function logEntry(cueId, mode, extra = null) {
    const entry = { cueId, mode, timestamp: Date.now() };
    if (extra) {
      if (extra.text !== undefined) entry.text = extra.text;
      if (extra.roastMode !== undefined) entry.roastMode = extra.roastMode;
    }
    log.push(entry);
  }

  function getOrRecreateAudioContext() {
    if (ctx && ctx.state !== 'closed') {
      return ctx;
    }
    if (!AudioContextCtor) {
      return ctx && ctx.state !== 'closed' ? ctx : null;
    }
    try {
      ctx = new AudioContextCtor();
      return ctx;
    } catch {
      return null;
    }
  }

  function markCueBroken(cueId) {
    brokenCues.add(cueId);
    cueAudios.delete(cueId);
  }

  function createAudioElement(src, cacheMap, brokenSet, brokenKey) {
    if (!AudioCtor || !src || brokenSet.has(brokenKey)) return null;
    let audioEl = cacheMap.get(brokenKey);
    if (audioEl) return audioEl;

    try {
      audioEl = new AudioCtor(src);
      audioEl.preload = 'auto';
      audioEl.addEventListener?.('error', () => {
        brokenSet.add(brokenKey);
        cacheMap.delete(brokenKey);
      });
      cacheMap.set(brokenKey, audioEl);
      if (audioEl.error) {
        brokenSet.add(brokenKey);
        cacheMap.delete(brokenKey);
        return null;
      }
      return audioEl;
    } catch {
      brokenSet.add(brokenKey);
      cacheMap.delete(brokenKey);
      return null;
    }
  }

  function stopAudioElement(audioEl) {
    if (!audioEl) return;
    try {
      audioEl.pause?.();
      if (audioEl.readyState > 0) {
        audioEl.currentTime = 0;
      }
    } catch {
      // Ignore cleanup errors.
    }
  }

  function stopMonkAudio() {
    monkPlaySeq += 1;
    if (activeMonkAudio) {
      stopAudioElement(activeMonkAudio);
      activeMonkAudio = null;
    }
    try {
      speechSynth?.cancel?.();
    } catch {
      // Ignore.
    }
  }

  async function playManagedAudioElement(audioEl, volume, isMonkChannel, expectedMonkSeq, onBroken) {
    if (!audioEl) return 'failed';
    try {
      audioEl.volume = volume;
      if (audioEl.readyState > 0) {
        try {
          audioEl.currentTime = 0;
        } catch {
          // Ignore unseekable element errors.
        }
      }

      if (isMonkChannel) {
        activeMonkAudio = audioEl;
      }

      await audioEl.play();

      if (isMonkChannel && expectedMonkSeq !== monkPlaySeq) {
        if (activeMonkAudio !== audioEl) {
          stopAudioElement(audioEl);
        }
        return 'superseded';
      }

      if (audioEl.error) {
        if (isMonkChannel && activeMonkAudio === audioEl) {
          activeMonkAudio = null;
        }
        onBroken();
        return 'failed';
      }

      return 'played';
    } catch (err) {
      if (isMonkChannel && expectedMonkSeq !== monkPlaySeq) {
        if (activeMonkAudio !== audioEl) {
          stopAudioElement(audioEl);
        }
        return 'superseded';
      }
      if (isMonkChannel && activeMonkAudio === audioEl) {
        activeMonkAudio = null;
      }
      if (err?.name !== 'AbortError') {
        onBroken();
      }
      return 'failed';
    }
  }

  function speak(text, { rate = MONK_SPEECH_OPTIONS.rate, pitch = MONK_SPEECH_OPTIONS.pitch } = {}) {
    if (!speechSynth || !UtteranceCtor || !text) return false;
    try {
      const utterance = new UtteranceCtor(text);
      utterance.lang = 'th-TH';
      utterance.pitch = pitch;
      utterance.rate = rate;
      speechSynth.cancel?.();
      speechSynth.speak(utterance);
      return true;
    } catch {
      return false;
    }
  }

  function playOscillatorChime() {
    const audioCtx = getOrRecreateAudioContext();
    if (!audioCtx || typeof audioCtx.createOscillator !== 'function' || typeof audioCtx.createGain !== 'function') {
      return false;
    }
    try {
      if (audioCtx.state === 'suspended') {
        audioCtx.resume?.().catch?.(() => {});
      }
      const now = audioCtx.currentTime ?? 0;
      const fundamental = 528;

      const masterGain = audioCtx.createGain();
      masterGain.connect?.(audioCtx.destination);
      masterGain.gain?.setValueAtTime?.(0.0001, now);
      masterGain.gain?.exponentialRampToValueAtTime?.(0.25, now + 0.01);
      masterGain.gain?.exponentialRampToValueAtTime?.(0.0001, now + 2.5);

      const partials = [
        [fundamental, 0.4, 2.5],
        [fundamental * 2, 0.15, 1.8],
        [fundamental * 3, 0.08, 1.2],
        [fundamental * 4, 0.04, 0.9]
      ];
      for (const [freq, gain, decay] of partials) {
        const osc = audioCtx.createOscillator();
        const oscGain = audioCtx.createGain();
        osc.type = 'sine';
        if (osc.frequency) osc.frequency.value = freq;
        oscGain.gain?.setValueAtTime?.(0.0001, now);
        oscGain.gain?.exponentialRampToValueAtTime?.(gain, now + 0.01);
        oscGain.gain?.exponentialRampToValueAtTime?.(0.0001, now + decay);
        osc.connect?.(oscGain);
        oscGain.connect?.(masterGain);
        osc.start?.(now);
        osc.stop?.(now + decay + 0.05);
      }

      return true;
    } catch {
      return false;
    }
  }

  function stopAll() {
    monkPlaySeq += 1;
    for (const audioEl of cueAudios.values()) {
      stopAudioElement(audioEl);
    }
    for (const audioEl of roastAudios.values()) {
      stopAudioElement(audioEl);
    }
    activeMonkAudio = null;
    try {
      speechSynth?.cancel?.();
    } catch {
      // Ignore.
    }
  }

  return {
    isMuted() {
      return muted;
    },

    setMuted(nextMuted) {
      muted = Boolean(nextMuted);
      if (muted) {
        stopAll();
      }
      return muted;
    },

    toggleMuted() {
      return this.setMuted(!muted);
    },

    async unlock() {
      try {
        speechSynth?.cancel?.();
      } catch {
        // Ignore.
      }
      const audioCtx = getOrRecreateAudioContext();
      if (audioCtx && audioCtx.state === 'suspended') {
        try {
          await audioCtx.resume();
        } catch {
          // Ignore resume errors.
        }
      }
      this.preload();
    },

    getAudioContext() {
      return getOrRecreateAudioContext();
    },

    preload() {
      for (const cueId of Object.keys(CUE_PATHS)) {
        const audioEl = createAudioElement(CUE_PATHS[cueId], cueAudios, brokenCues, cueId);
        try {
          audioEl?.load?.();
        } catch {
          markCueBroken(cueId);
        }
      }
    },

    async play(cueId, options = {}) {
      if (!CUE_PATHS[cueId]) {
        logEntry(cueId, 'noop');
        return { mode: 'noop', cueId };
      }

      if (muted) {
        logEntry(cueId, 'muted');
        return { mode: 'muted', cueId };
      }

      const isMonkCue = cueId !== 'temple_bell';
      let expectedMonkSeq = null;
      if (isMonkCue) {
        stopMonkAudio();
        expectedMonkSeq = monkPlaySeq;
      }

      if (!brokenCues.has(cueId) && AudioCtor) {
        const audioEl = createAudioElement(CUE_PATHS[cueId], cueAudios, brokenCues, cueId);
        const status = await playManagedAudioElement(
          audioEl,
          options.volume ?? DEFAULT_VOLUMES[cueId] ?? 1,
          isMonkCue,
          expectedMonkSeq,
          () => markCueBroken(cueId)
        );
        if (muted) {
          stopAudioElement(audioEl);
          if (isMonkCue && activeMonkAudio === audioEl) {
            activeMonkAudio = null;
          }
          logEntry(cueId, 'muted');
          return { mode: 'muted', cueId };
        }
        if (status === 'played' && !brokenCues.has(cueId)) {
          logEntry(cueId, 'audio');
          return { mode: 'audio', cueId };
        }
        if (status === 'superseded') {
          logEntry(cueId, 'noop');
          return { mode: 'noop', cueId };
        }
      }

      if (cueId === 'temple_bell') {
        const mode = playOscillatorChime() ? 'chime' : 'noop';
        logEntry(cueId, mode);
        return { mode, cueId };
      }

      const text = SPEECH_TEXT[cueId];
      const mode = text && speak(text, MONK_SPEECH_OPTIONS) ? 'speech' : 'noop';
      logEntry(cueId, mode);
      return { mode, cueId };
    },

    async speakRoast(text, options = {}) {
      const roastMode = options.mode === 'monk' ? 'monk' : 'normal';
      const cueId = options.cueId ?? (roastMode === 'monk' ? 'roast-monk' : 'roast');
      const resolvedSrc = options.audioSrc ?? (options.cueId && roastCuePaths[options.cueId] ? roastCuePaths[options.cueId] : null);

      if (muted) {
        logEntry(cueId, 'muted', { text, roastMode });
        return { mode: 'muted', cueId, roastMode };
      }

      if (!text && !resolvedSrc) {
        logEntry(cueId, 'noop', { text, roastMode });
        return { mode: 'noop', cueId, roastMode };
      }

      stopMonkAudio();
      const expectedMonkSeq = monkPlaySeq;

      if (resolvedSrc && !brokenRoastSrcs.has(resolvedSrc) && AudioCtor) {
        const audioEl = createAudioElement(resolvedSrc, roastAudios, brokenRoastSrcs, resolvedSrc);
        const status = await playManagedAudioElement(
          audioEl,
          options.volume ?? 1,
          true,
          expectedMonkSeq,
          () => {
            brokenRoastSrcs.add(resolvedSrc);
            roastAudios.delete(resolvedSrc);
          }
        );
        if (muted) {
          stopAudioElement(audioEl);
          if (activeMonkAudio === audioEl) {
            activeMonkAudio = null;
          }
          logEntry(cueId, 'muted', { text, roastMode });
          return { mode: 'muted', cueId, roastMode };
        }
        if (status === 'played' && !brokenRoastSrcs.has(resolvedSrc)) {
          logEntry(cueId, 'audio', { text, roastMode });
          return { mode: 'audio', cueId, roastMode };
        }
        if (status === 'superseded') {
          logEntry(cueId, 'noop', { text, roastMode });
          return { mode: 'noop', cueId, roastMode };
        }
      }

      const speechOpts = roastMode === 'monk' ? MONK_SPEECH_OPTIONS : NORMAL_SPEECH_OPTIONS;
      const mode = text && speak(text, speechOpts) ? 'speech' : 'noop';
      logEntry(cueId, mode, { text, roastMode });
      return { mode, cueId, roastMode };
    },

    stopAll,

    getLog() {
      return log.slice();
    },

    clearLog() {
      log.length = 0;
    }
  };
}
