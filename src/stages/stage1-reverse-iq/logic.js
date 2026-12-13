export const STAGE1_DURATION_MS = 10000;

export const STAGE1_ESCALATION_HINT =
  'ปล. ลองกวาดสายตาดูมุมล่างกล่องดีๆ สิ...';

export const GIVE_UP_PHRASES = Object.freeze([
  'ไม่รู้',
  'ทำไม่ได้',
  'ยอมแพ้',
  'ยอม',
  'มั่ว',
  'กูทำไม่ได้',
  'ยากไป',
  'ไม่ไหว',
  'บ้าไปแล้ว',
  'อะไรวะ',
  'idk',
  "i don't know",
  'give up',
  'no idea',
  'skip',
  'pass',
  'wtf'
]);

const GIVE_UP_SET = new Set(GIVE_UP_PHRASES);
const NUMERIC_ANSWER_RE = /^[+-]?(?:\d+\.?\d*|\.\d+)(?:e[+-]?\d+)?$/i;
const HIGH_PRECISION_DECIMAL_RE = /\d+\.\d{4,}/;

export function normalizeAnswer(str) {
  return String(str ?? '')
    .trim()
    .toLowerCase()
    .replace(/\s+/g, ' ');
}

export function evaluateStage1Answer(input) {
  const normalized = normalizeAnswer(input);

  if (!normalized) {
    return {
      outcome: 'cap',
      capReason: 'empty',
      message: 'CAP! 🧢 เดาเลขมั่วซั่วขนาดนี้ สมองมีไว้คั่นหูเหรอ? ทำไม่ได้ก็ยอมรับมาตรงๆ สิ!'
    };
  }

  if (GIVE_UP_SET.has(normalized)) {
    return {
      outcome: 'win',
      capReason: null,
      message: 'เออ ยอมรับว่าทำไม่ได้แบบนี้แหละ มนุษย์ของจริง! AI มันไม่ยอมแพ้แบบนี้หรอก'
    };
  }

  if (NUMERIC_ANSWER_RE.test(normalized) || HIGH_PRECISION_DECIMAL_RE.test(normalized)) {
    return {
      outcome: 'cap',
      capReason: 'numeric-answer',
      message: 'CAP! 🧢 ตอแหล! นี่มันสมการระดับโนเบล มึงคิดในใจใน 10 วิได้ยังไงวะ?! บอทชัดๆ ไปไกลๆ เลย!'
    };
  }

  return {
    outcome: 'cap',
    capReason: 'guess',
    message: 'CAP! 🧢 เดาเลขมั่วซั่วขนาดนี้ สมองมีไว้คั่นหูเหรอ? ทำไม่ได้ก็ยอมรับมาตรงๆ สิ!'
  };
}

export function createStage1State() {
  return {
    remainingMs: STAGE1_DURATION_MS,
    consecutiveCaps: 0,
    manualPaused: false,
    modalPaused: false,
    completed: false,
    lastMessage: '',
    isError: false
  };
}

export function stepStage1Timer(state, dtMs) {
  if (
    !state ||
    state.completed ||
    state.manualPaused ||
    state.modalPaused ||
    !Number.isFinite(dtMs) ||
    dtMs <= 0
  ) {
    return {
      state,
      timedOut: false,
      timeoutMessage: null
    };
  }

  const nextRemaining = state.remainingMs - dtMs;
  if (nextRemaining <= 0) {
    const timeoutMessage = 'หมดเวลา! ช้าเป็นเต่าคลาน สมองอินทรีย์ประมวลผลไม่ทันแล้วมั้ง ลองใหม่!';
    return {
      state: {
        ...state,
        remainingMs: STAGE1_DURATION_MS,
        lastMessage: timeoutMessage,
        isError: true
      },
      timedOut: true,
      timeoutMessage
    };
  }

  return {
    state: {
      ...state,
      remainingMs: nextRemaining
    },
    timedOut: false,
    timeoutMessage: null
  };
}

export function formatRemainingSeconds(ms) {
  const safeMs = Number.isFinite(ms) && ms > 0 ? ms : 0;
  return (safeMs / 1000).toFixed(2);
}

export function shouldShowEscalationHint(state) {
  return Boolean(state && state.consecutiveCaps > 5);
}
