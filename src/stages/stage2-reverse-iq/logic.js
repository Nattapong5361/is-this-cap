export const STAGE2_DURATION_MS = 10000;

export const STAGE2_ESCALATION_HINT =
  'ปล. มนุษย์ปกติเขาไม่มานั่งคำนวณแรงลูกชิ้นปิ้งกันหรอกนะ...';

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
const HIGH_PRECISION_DECIMAL_RE = /\d+\.\d{4,}/;

export function normalizeAnswer(str) {
  return String(str ?? '')
    .trim()
    .toLowerCase()
    .replace(/\s+/g, ' ');
}

export function evaluateStage2Answer(input) {
  const normalized = normalizeAnswer(input);

  if (!normalized) {
    return {
      outcome: 'cap',
      capReason: 'empty',
      message: 'CAP! 🧢 จะไม่พิมพ์อะไรหน่อยเหรอ? ถ้าทำไม่ได้ก็บอกมาตรงๆ'
    };
  }

  if (GIVE_UP_SET.has(normalized)) {
    return {
      outcome: 'win',
      capReason: null,
      message: 'เออ ยอมรับว่าทำไม่ได้แบบนี้แหละ มนุษย์ของจริง! AI มันไม่ยอมแพ้แบบนี้หรอก'
    };
  }

  if (HIGH_PRECISION_DECIMAL_RE.test(normalized)) {
    return {
      outcome: 'cap',
      capReason: 'high-precision-decimal',
      message: 'CAP! 🧢 มนุษย์บ้าอะไรคิดทศนิยม 14 ตำแหน่งใน 10 วิได้วะ?! AI ชัดๆ!'
    };
  }

  return {
    outcome: 'cap',
    capReason: 'guess',
    message: 'CAP! 🧢 อย่ามั่ว! คิดว่าเดาเลขแล้วจะรอดเหรอ?'
  };
}

export function createStage2State() {
  return {
    remainingMs: STAGE2_DURATION_MS,
    failOrTimeoutCount: 0,
    manualPaused: false,
    modalPaused: false,
    completed: false,
    lastMessage: '',
    isError: false
  };
}

export function stepStage2Timer(state, dtMs) {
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
    const timeoutMessage = 'หมดเวลา! สมองอินทรีย์ประมวลผลช้าเกินไป ลองใหม่อีกรอบ';
    return {
      state: {
        ...state,
        remainingMs: STAGE2_DURATION_MS,
        failOrTimeoutCount: state.failOrTimeoutCount + 1,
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
  return Boolean(state && state.failOrTimeoutCount >= 3);
}
