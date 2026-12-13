import { CHANT_PARTS } from './chant-data.js';

export const HANDS_DOWN_COOLDOWN_MS = 3000;
export const SILENT_WAI_THRESHOLD_MS = 3500;
export const TOO_QUIET_COOLDOWN_MS = 5000;

export const ANTI_CHEAT_MESSAGES = Object.freeze({
  VOICE_WITHOUT_WAI: 'CAP! 🧢 มืออยู่ไหน? กรุณาพนมมือให้เรียบร้อยก่อนสวด!',
  HANDS_DROPPED: 'CAP! 🧢 มือตก! ตั้งใจสวดหน่อย หรือคุณคือพญานาคปลอมตัวมา?',
  SILENT_WAI: 'พนมมือสวยแล้ว... แต่สวดในใจระบบไม่ได้ยินครับ กรุณาออกเสียง!'
});

export function createInitialState() {
  return {
    partIndex: 0,
    repIndex: 0,
    partProgress: 0,
    completed: false,
    warningCode: 'NONE',
    warningMessage: '',
    bannerVariant: 'none',
    wasDualActive: false,
    handsDroppedTriggered: false,
    silentWaiMs: 0,
    lastHandsDownAudioAtMs: -Infinity,
    lastTooQuietAudioAtMs: -Infinity
  };
}

export function stepAntiCheat(state, { dtMs, isWai, isChanting, nowMs = 0 }, chantParts = CHANT_PARTS) {
  const dt = Number.isFinite(dtMs) ? Math.max(0, dtMs) : 0;
  const next = { ...state };
  const events = [];

  if (state.completed) {
    return { state: next, events };
  }

  const currentPart = chantParts[next.partIndex];

  if (isWai && isChanting) {
    next.silentWaiMs = 0;
    next.handsDroppedTriggered = false;
    next.warningCode = 'NONE';
    next.warningMessage = '';
    next.bannerVariant = 'none';
    next.wasDualActive = true;

    next.partProgress = state.partProgress + dt / currentPart.durationMs;

    if (next.partProgress >= 1) {
      next.repIndex += 1;
      events.push('REP_COMPLETED');

      if (next.repIndex < currentPart.requiredReps) {
        next.partProgress = 0;
      } else {
        next.partIndex += 1;
        next.repIndex = 0;
        next.partProgress = 0;
        events.push('PART_COMPLETED');

        if (next.partIndex >= chantParts.length) {
          next.completed = true;
          next.partProgress = 1;
          events.push('STAGE_COMPLETED');
        }
      }
    }

    return { state: next, events };
  }

  if (!isWai && !state.handsDroppedTriggered && state.wasDualActive) {
    next.wasDualActive = false;
    next.handsDroppedTriggered = true;
    next.silentWaiMs = 0;
    next.warningCode = 'HANDS_DROPPED';
    next.warningMessage = ANTI_CHEAT_MESSAGES.HANDS_DROPPED;
    next.bannerVariant = 'cap';

    if (nowMs - state.lastHandsDownAudioAtMs >= HANDS_DOWN_COOLDOWN_MS) {
      events.push('PLAY_HANDS_DOWN');
      next.lastHandsDownAudioAtMs = nowMs;
    }

    return { state: next, events };
  }

  if (!isWai && isChanting) {
    next.silentWaiMs = 0;
    next.wasDualActive = false;

    if (!state.handsDroppedTriggered) {
      next.warningCode = 'VOICE_WITHOUT_WAI';
      next.warningMessage = ANTI_CHEAT_MESSAGES.VOICE_WITHOUT_WAI;
      next.bannerVariant = 'cap';
    }

    return { state: next, events };
  }

  if (isWai && !isChanting) {
    next.wasDualActive = false;
    next.handsDroppedTriggered = false;
    next.silentWaiMs = state.silentWaiMs + dt;

    if (next.silentWaiMs > SILENT_WAI_THRESHOLD_MS) {
      next.warningCode = 'SILENT_WAI';
      next.warningMessage = ANTI_CHEAT_MESSAGES.SILENT_WAI;
      next.bannerVariant = 'nudge';

      if (nowMs - state.lastTooQuietAudioAtMs >= TOO_QUIET_COOLDOWN_MS) {
        events.push('PLAY_TOO_QUIET');
        next.lastTooQuietAudioAtMs = nowMs;
      }
    } else {
      next.warningCode = 'NONE';
      next.warningMessage = '';
      next.bannerVariant = 'none';
    }

    return { state: next, events };
  }

  next.silentWaiMs = 0;
  next.wasDualActive = false;

  if (!state.handsDroppedTriggered && state.warningCode === 'VOICE_WITHOUT_WAI') {
    next.warningCode = 'NONE';
    next.warningMessage = '';
    next.bannerVariant = 'none';
  }

  return { state: next, events };
}

export function skipCurrentPart(state, chantParts = CHANT_PARTS) {
  if (state.completed) {
    return { state: { ...state }, events: [] };
  }

  const next = {
    ...state,
    partIndex: state.partIndex + 1,
    repIndex: 0,
    partProgress: 0,
    warningCode: 'NONE',
    warningMessage: '',
    bannerVariant: 'none',
    silentWaiMs: 0,
    handsDroppedTriggered: false,
    wasDualActive: false
  };

  if (next.partIndex >= chantParts.length) {
    next.completed = true;
    next.partProgress = 1;
    return { state: next, events: ['STAGE_COMPLETED'] };
  }

  return { state: next, events: [] };
}
