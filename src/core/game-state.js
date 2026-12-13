export const STAGE_ORDER = Object.freeze([
  'stage1-homophone-grid',
  'stage2-reverse-iq',
  'stage3-human-alarm',
  'stage4-fake-x-boss',
  'stage5-manussosi'
]);

export function formatDurationMmSs(ms) {
  const safeMs = Number.isFinite(ms) && ms > 0 ? ms : 0;
  const totalSeconds = Math.floor(safeMs / 1000);
  const minutes = Math.floor(totalSeconds / 60);
  const seconds = totalSeconds % 60;
  return `${String(minutes).padStart(2, '0')}:${String(seconds).padStart(2, '0')}`;
}

function resolveTimestamp(nowMs) {
  return Number.isFinite(nowMs) ? nowMs : Date.now();
}

export function createGameState() {
  let totalCaps = 0;
  let skipAttempts = 0;
  let startedAtMs = null;
  let completedAtMs = null;
  let totalTimeMs = 0;
  let lastCapReason = null;

  function getElapsedMs(nowMs) {
    if (completedAtMs !== null) {
      return totalTimeMs;
    }
    if (startedAtMs === null) {
      return 0;
    }
    const current = resolveTimestamp(nowMs);
    return Math.max(0, current - startedAtMs);
  }

  function getSnapshot(nowMs) {
    const elapsedMs = getElapsedMs(nowMs);
    const activeTotalMs = completedAtMs !== null ? totalTimeMs : elapsedMs;
    return {
      totalCaps,
      skipAttempts,
      startedAtMs,
      completedAtMs,
      totalTimeMs: activeTotalMs,
      elapsedMs,
      formattedTime: formatDurationMmSs(activeTotalMs),
      lastCapReason,
      isRunning: startedAtMs !== null && completedAtMs === null,
      isCompleted: completedAtMs !== null
    };
  }

  return {
    startRun(nowMs) {
      const start = resolveTimestamp(nowMs);
      totalCaps = 0;
      skipAttempts = 0;
      startedAtMs = start;
      completedAtMs = null;
      totalTimeMs = 0;
      lastCapReason = null;
      return getSnapshot(start);
    },

    recordCap(reason = null) {
      totalCaps += 1;
      lastCapReason = reason ?? null;
      return getSnapshot();
    },

    recordSkipAttempt(nowMs) {
      skipAttempts += 1;
      totalCaps += 1;
      lastCapReason = 'roblox-skip';
      return getSnapshot(nowMs);
    },

    finishRun(nowMs) {
      const end = resolveTimestamp(nowMs);
      if (startedAtMs === null) {
        startedAtMs = end;
      }
      completedAtMs = Math.max(startedAtMs, end);
      totalTimeMs = Math.max(0, completedAtMs - startedAtMs);
      return getSnapshot(completedAtMs);
    },

    reset() {
      totalCaps = 0;
      skipAttempts = 0;
      startedAtMs = null;
      completedAtMs = null;
      totalTimeMs = 0;
      lastCapReason = null;
      return getSnapshot();
    },

    getElapsedMs,
    getSnapshot
  };
}
