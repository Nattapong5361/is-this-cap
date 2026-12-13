export function createVoiceDetector({ rmsThreshold = 0.035, holdMs = 220 } = {}) {
  let analyser = null;
  let sourceNode = null;
  let timeDomainData = null;
  let lastActiveAtMs = -Infinity;

  return {
    async start(stream, audioCtx) {
      this.stop();

      if (!stream || (typeof stream.getAudioTracks === 'function' && stream.getAudioTracks().length === 0)) {
        return;
      }

      let ctx = audioCtx;
      if (!ctx || ctx.state === 'closed') {
        const Ctor = globalThis.AudioContext || globalThis.webkitAudioContext;
        if (!Ctor) return;
        try {
          ctx = new Ctor();
        } catch {
          return;
        }
      }

      if (ctx.state === 'suspended') {
        try {
          await ctx.resume();
        } catch {
          // Proceed cleanly if resume is blocked.
        }
      }

      try {
        sourceNode = ctx.createMediaStreamSource(stream);
        analyser = ctx.createAnalyser();
        analyser.fftSize = 1024;
        analyser.smoothingTimeConstant = 0.25;
        sourceNode.connect(analyser);
        timeDomainData = new Uint8Array(analyser.fftSize);
      } catch {
        this.stop();
      }
    },

    getSample(nowMs = performance.now()) {
      if (!analyser || !timeDomainData) {
        return { rms: 0, level: 0, isChanting: false };
      }

      analyser.getByteTimeDomainData(timeDomainData);
      let sumSquares = 0;
      for (let i = 0; i < timeDomainData.length; i += 1) {
        const normalized = (timeDomainData[i] - 128) / 128;
        sumSquares += normalized * normalized;
      }

      const rms = Math.sqrt(sumSquares / timeDomainData.length);
      const level = Math.min(100, Math.round(rms * 350));

      if (rms >= rmsThreshold) {
        lastActiveAtMs = nowMs;
      }

      const isChanting =
        rms >= rmsThreshold ||
        (lastActiveAtMs > -Infinity && nowMs >= lastActiveAtMs && nowMs - lastActiveAtMs <= holdMs);

      return { rms, level, isChanting };
    },

    reset() {
      lastActiveAtMs = -Infinity;
    },

    stop() {
      if (sourceNode) {
        try {
          sourceNode.disconnect();
        } catch {
          // Ignore disconnect errors.
        }
        sourceNode = null;
      }
      if (analyser) {
        try {
          analyser.disconnect();
        } catch {
          // Ignore disconnect errors.
        }
        analyser = null;
      }
      timeDomainData = null;
      lastActiveAtMs = -Infinity;
    }
  };
}
