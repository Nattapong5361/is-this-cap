import { CHANT_PARTS } from './chant-data.js';

export const HANDS_DOWN_COOLDOWN_MS = 3000;
export const VOICE_WITHOUT_WAI_COOLDOWN_MS = 3000;
export const NO_WAI_TIMEOUT_MS = 10000;
export const NO_WAI_COOLDOWN_MS = 10000;
export const SILENT_WAI_THRESHOLD_MS = 3500;
export const TOO_QUIET_COOLDOWN_MS = 5000;
export const MANUAL_VERIFY_CAP_DURATION_MS = 4000;

export const STAGE4_PASS_MESSAGE =
  'สาธุ... เออ ค่อยดูเป็นมนุษย์ขึ้นมาหน่อย อาตมาให้ผ่าน นะโยม โนแคป!';

export const ANTI_CHEAT_MESSAGES = Object.freeze({
  VOICE_WITHOUT_WAI:
    'CAP! 🧢 โยมไอ้ควายเอ๊ย! อาตมาบอกให้พนมมือ! มือไม่มีหรือไงโยม หรือว่าเป็นพญานาคปลอมตัวมา?!',
  MANUAL_VERIFY_NO_WAI:
    'CAP! 🧢 โยมไอ้ควายเอ๊ย! อาตมาบอกให้พนมมือ! มือไม่มีหรือไงโยม หรือว่าเป็นพญานาคปลอมตัวมา?!',
  HANDS_DROPPED:
    'CAP! 🧢 เจริญพรนะโยม... แต่มือโยมสั่นเป็นเจ้าเข้าเลย ตั้งสติหน่อยโยม ไอ้ควายเอ๊ย!',
  NO_WAI_TIMEOUT:
    'CAP! 🧢 โยมเอ๊ย... บุญมีแต่กรรมบัง พนมมือแค่นี้ยังทำไม่ได้ ชาติหน้าค่อยมาเกิดเป็นมนุษย์นะโยม',
  MANUAL_GIVE_UP:
    'CAP! 🧢 ยอมแพ้ไม่ได้นะโยม! พญานาคหรือเปล่าเนี่ย พนมมือแล้วสวดเดี๋ยวนี้!',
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
    noWaiMs: 0,
    lastHandsDownAudioAtMs: -Infinity,
    lastVoiceWithoutWaiAudioAtMs: -Infinity,
    lastNoWaiAudioAtMs: -Infinity,
    lastTooQuietAudioAtMs: -Infinity,
    manualVerifyCapUntilMs: -Infinity,
    manualCapCode: null
  };
}

export function triggerManualCap(state, nowMs = 0, warningCode = 'MANUAL_VERIFY_NO_WAI') {
  if (!state || state.completed) {
    return state;
  }

  const code = ANTI_CHEAT_MESSAGES[warningCode] ? warningCode : 'MANUAL_VERIFY_NO_WAI';
  const next = {
    ...state,
    manualVerifyCapUntilMs: nowMs + MANUAL_VERIFY_CAP_DURATION_MS,
    manualCapCode: code
  };

  if (state.handsDroppedTriggered || state.warningCode === 'VOICE_WITHOUT_WAI') {
    return next;
  }

  return {
    ...next,
    warningCode: code,
    warningMessage: ANTI_CHEAT_MESSAGES[code],
    bannerVariant: 'cap'
  };
}

export function triggerManualVerifyNoWai(state, nowMs = 0) {
  return triggerManualCap(state, nowMs, 'MANUAL_VERIFY_NO_WAI');
}

export function stepAntiCheat(state, { dtMs, isWai, isChanting, nowMs = 0 }, chantParts = CHANT_PARTS) {
  const dt = Number.isFinite(dtMs) ? Math.max(0, dtMs) : 0;
  const next = { ...state };
  const events = [];

  if (state.completed) {
    return { state: next, events };
  }

  const currentPart = chantParts[next.partIndex];

  if (isWai) {
    next.noWaiMs = 0;
    next.manualVerifyCapUntilMs = -Infinity;
    next.manualCapCode = null;

    if (isChanting) {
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
  next.noWaiMs = state.noWaiMs + dt;
  next.wasDualActive = false;

  if (!state.handsDroppedTriggered && state.wasDualActive) {
    next.handsDroppedTriggered = true;
    next.warningCode = 'HANDS_DROPPED';
    next.warningMessage = ANTI_CHEAT_MESSAGES.HANDS_DROPPED;
    next.bannerVariant = 'cap';

    if (nowMs - state.lastHandsDownAudioAtMs >= HANDS_DOWN_COOLDOWN_MS) {
      events.push('PLAY_HANDS_DOWN');
      next.lastHandsDownAudioAtMs = nowMs;
    }

    return { state: next, events };
  }

  if (state.handsDroppedTriggered) {
    next.warningCode = 'HANDS_DROPPED';
    next.warningMessage = ANTI_CHEAT_MESSAGES.HANDS_DROPPED;
    next.bannerVariant = 'cap';
    return { state: next, events };
  }

  if (isChanting) {
    next.warningCode = 'VOICE_WITHOUT_WAI';
    next.warningMessage = ANTI_CHEAT_MESSAGES.VOICE_WITHOUT_WAI;
    next.bannerVariant = 'cap';

    if (nowMs - state.lastVoiceWithoutWaiAudioAtMs >= VOICE_WITHOUT_WAI_COOLDOWN_MS) {
      events.push('PLAY_VOICE_WITHOUT_WAI');
      next.lastVoiceWithoutWaiAudioAtMs = nowMs;
    }

    return { state: next, events };
  }

  if (nowMs < state.manualVerifyCapUntilMs) {
    const manualCode = state.manualCapCode && ANTI_CHEAT_MESSAGES[state.manualCapCode]
      ? state.manualCapCode
      : 'MANUAL_VERIFY_NO_WAI';
    next.warningCode = manualCode;
    next.warningMessage = ANTI_CHEAT_MESSAGES[manualCode];
    next.bannerVariant = 'cap';
    return { state: next, events };
  }

  next.manualVerifyCapUntilMs = -Infinity;
  next.manualCapCode = null;

  if (next.noWaiMs > NO_WAI_TIMEOUT_MS) {
    next.warningCode = 'NO_WAI_TIMEOUT';
    next.warningMessage = ANTI_CHEAT_MESSAGES.NO_WAI_TIMEOUT;
    next.bannerVariant = 'cap';

    if (nowMs - state.lastNoWaiAudioAtMs >= NO_WAI_COOLDOWN_MS) {
      events.push('PLAY_NO_WAI_TIMEOUT');
      next.lastNoWaiAudioAtMs = nowMs;
    }

    return { state: next, events };
  }

  next.warningCode = 'NONE';
  next.warningMessage = '';
  next.bannerVariant = 'none';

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
    noWaiMs: 0,
    handsDroppedTriggered: false,
    wasDualActive: false,
    manualVerifyCapUntilMs: -Infinity,
    manualCapCode: null
  };

  if (next.partIndex >= chantParts.length) {
    next.completed = true;
    next.partProgress = 1;
    return { state: next, events: ['STAGE_COMPLETED'] };
  }

  return { state: next, events: [] };
}
