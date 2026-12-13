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

  const log = [];
  const brokenCues = new Set();
  const cueAudios = new Map();
  let ctx = injectedCtx;
  let activeMonkAudio = null;
  let monkPlaySeq = 0;

  function logCue(cueId, mode) {
    log.push({ cueId, mode, timestamp: Date.now() });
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

  function createCueElement(cueId) {
    if (!AudioCtor || brokenCues.has(cueId)) return null;
    let audioEl = cueAudios.get(cueId);
    if (audioEl) return audioEl;

    try {
      audioEl = new AudioCtor(CUE_PATHS[cueId]);
      audioEl.preload = 'auto';
      audioEl.addEventListener?.('error', () => markCueBroken(cueId));
      cueAudios.set(cueId, audioEl);
      if (audioEl.error) {
        markCueBroken(cueId);
        return null;
      }
      return audioEl;
    } catch {
      markCueBroken(cueId);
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

  async function playAudioCue(cueId, volume, expectedMonkSeq = null) {
    const isMonkCue = cueId !== 'temple_bell';
    const audioEl = createCueElement(cueId);
    if (!audioEl) return 'failed';

    try {
      audioEl.volume = volume ?? DEFAULT_VOLUMES[cueId] ?? 1;
      if (audioEl.readyState > 0) {
        try {
          audioEl.currentTime = 0;
        } catch {
          // Ignore unseekable element errors.
        }
      }

      if (isMonkCue) {
        activeMonkAudio = audioEl;
      }

      await audioEl.play();

      if (isMonkCue && expectedMonkSeq !== monkPlaySeq) {
        if (activeMonkAudio !== audioEl) {
          stopAudioElement(audioEl);
        }
        return 'superseded';
      }

      if (audioEl.error || brokenCues.has(cueId)) {
        if (isMonkCue && activeMonkAudio === audioEl) {
          activeMonkAudio = null;
        }
        markCueBroken(cueId);
        return 'failed';
      }

      return 'played';
    } catch (err) {
      if (isMonkCue && expectedMonkSeq !== monkPlaySeq) {
        if (activeMonkAudio !== audioEl) {
          stopAudioElement(audioEl);
        }
        return 'superseded';
      }
      if (isMonkCue && activeMonkAudio === audioEl) {
        activeMonkAudio = null;
      }
      if (err?.name !== 'AbortError') {
        markCueBroken(cueId);
      }
      return 'failed';
    }
  }

  function speak(text) {
    if (!speechSynth || !UtteranceCtor) return false;
    try {
      const utterance = new UtteranceCtor(text);
      utterance.lang = 'th-TH';
      utterance.pitch = 0.7;
      utterance.rate = 0.85;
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

  return {
    async unlock() {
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
        const audioEl = createCueElement(cueId);
        try {
          audioEl?.load?.();
        } catch {
          markCueBroken(cueId);
        }
      }
    },

    async play(cueId, options = {}) {
      if (!CUE_PATHS[cueId]) {
        logCue(cueId, 'noop');
        return { mode: 'noop', cueId };
      }

      let expectedMonkSeq = null;
      if (cueId !== 'temple_bell') {
        stopMonkAudio();
        expectedMonkSeq = monkPlaySeq;
      }

      if (!brokenCues.has(cueId) && AudioCtor) {
        const status = await playAudioCue(cueId, options.volume, expectedMonkSeq);
        if (status === 'played') {
          logCue(cueId, 'audio');
          return { mode: 'audio', cueId };
        }
        if (status === 'superseded') {
          logCue(cueId, 'noop');
          return { mode: 'noop', cueId };
        }
      }

      if (cueId === 'temple_bell') {
        const mode = playOscillatorChime() ? 'chime' : 'noop';
        logCue(cueId, mode);
        return { mode, cueId };
      }

      const text = SPEECH_TEXT[cueId];
      const mode = text && speak(text) ? 'speech' : 'noop';
      logCue(cueId, mode);
      return { mode, cueId };
    },

    stopAll() {
      monkPlaySeq += 1;
      for (const audioEl of cueAudios.values()) {
        stopAudioElement(audioEl);
      }
      activeMonkAudio = null;
      try {
        speechSynth?.cancel?.();
      } catch {
        // Ignore.
      }
    },

    getLog() {
      return log.slice();
    },

    clearLog() {
      log.length = 0;
    }
  };
}
