export const MAX_POPUPS = 9;
export const INITIAL_SPAWN_DELAY_MS = 500;
export const INITIAL_SPAWN_COUNT = 3;

export const STAGE3_HINT_MESSAGE =
  'ปุ่มใหญ่ไม่ได้แปลว่าปุ่มจริง ลองลากมันออกไปดูไหม?';

export const FAKE_AD_POOL = Object.freeze([
  Object.freeze({
    templateId: 'iphone-29',
    title: '🎉 ยินดีด้วย! คุณคือผู้โชคดีคนที่ 1,000,000',
    body: 'คลิกรับ iPhone 29 Pro Max Ultra ฟรีทันที ก่อนหมดเวลา!',
    ctaText: 'รับสิทธิ์ทันที!',
    ctaCount: 1
  }),
  Object.freeze({
    templateId: '47-viruses',
    title: '⚠️ คำเตือนระบบ: พบไวรัส 47 ตัว!',
    body: 'เครื่องคุณกำลังจะระเบิด และไฟล์การบ้านหายทั้งหมด!',
    ctaText: 'สแกนด่วน (Free Scan)',
    ctaCount: 1
  }),
  Object.freeze({
    templateId: 'singles-nearby',
    title: '💖 สาวโสดห่างจากคุณ 500 เมตร',
    body: 'กำลังรอแก้บั๊กเป็นเพื่อนคุณตอนตี 2...',
    ctaText: 'ทักแชทเลย',
    ctaCount: 1
  }),
  Object.freeze({
    templateId: 'blink-download',
    title: '⬇️ DOWNLOAD READY (High Speed)',
    body: 'ไฟล์ความเร็วสูงพร้อมดาวน์โหลด คลิกเลยตอนนี้!',
    ctaText: 'DOWNLOAD',
    ctaCount: 3
  }),
  Object.freeze({
    templateId: 'wfh-50k',
    title: '💰 งานออนไลน์ WFH วันละ 5 นาที',
    body: 'รายได้ 50,000 บาท/วัน แค่กดลิงก์ ไม่ต้องมีประสบการณ์!',
    ctaText: 'สมัครเลย',
    ctaCount: 1
  })
]);

export function clampPopupPosition({
  x,
  y,
  width,
  height,
  arenaWidth,
  arenaHeight,
  minVisiblePx = 56
}) {
  const safeMinVisible = Number.isFinite(minVisiblePx) ? Math.max(0, minVisiblePx) : 56;
  const safeWidth = Number.isFinite(width) ? width : 0;
  const safeHeight = Number.isFinite(height) ? height : 0;
  const safeArenaW = Number.isFinite(arenaWidth) ? arenaWidth : 0;
  const safeArenaH = Number.isFinite(arenaHeight) ? arenaHeight : 0;

  const minX = -(safeWidth - safeMinVisible);
  const maxX = Math.max(minX, safeArenaW - safeMinVisible);
  const minY = -(safeHeight - safeMinVisible);
  const maxY = Math.max(minY, safeArenaH - safeMinVisible);

  const safeX = Number.isFinite(x) ? x : 0;
  const safeY = Number.isFinite(y) ? y : 0;

  return {
    x: Math.min(Math.max(safeX, minX), maxX),
    y: Math.min(Math.max(safeY, minY), maxY)
  };
}

function createAdInstance(state, offsetIndex = 0) {
  const template = FAKE_AD_POOL[state.nextTemplateIdx % FAKE_AD_POOL.length];
  const adId = `fake-ad-${state.nextAdSeq}`;
  return {
    id: adId,
    templateId: template.templateId,
    title: template.title,
    body: template.body,
    ctaText: template.ctaText,
    ctaCount: template.ctaCount,
    offsetIndex
  };
}

function appendAds(state, count) {
  const availableSlots = Math.max(0, MAX_POPUPS - state.activeAds.length);
  const spawnCount = Math.min(availableSlots, Math.max(0, count));
  if (spawnCount === 0) {
    return state;
  }

  let nextState = {
    ...state,
    activeAds: [...state.activeAds]
  };

  for (let i = 0; i < spawnCount; i += 1) {
    const ad = createAdInstance(nextState, nextState.activeAds.length);
    nextState.activeAds.push(ad);
    nextState = {
      ...nextState,
      nextAdSeq: nextState.nextAdSeq + 1,
      nextTemplateIdx: nextState.nextTemplateIdx + 1
    };
  }

  return nextState;
}

export function createStage3State() {
  return {
    activeAds: [],
    scamCount: 0,
    consecutiveCaps: 0,
    spawnDelayRemainingMs: INITIAL_SPAWN_DELAY_MS,
    hasInitialSpawned: false,
    nextAdSeq: 1,
    nextTemplateIdx: 0,
    lastMessage: '',
    isError: false,
    completed: false
  };
}

export function stepStage3Timer(state, dtMs) {
  if (!state || state.completed || state.hasInitialSpawned || !Number.isFinite(dtMs) || dtMs <= 0) {
    return {
      state,
      spawned: false
    };
  }

  const remaining = state.spawnDelayRemainingMs - dtMs;
  if (remaining <= 0) {
    const spawnedState = appendAds(
      {
        ...state,
        spawnDelayRemainingMs: 0,
        hasInitialSpawned: true
      },
      INITIAL_SPAWN_COUNT
    );
    return {
      state: spawnedState,
      spawned: true
    };
  }

  return {
    state: {
      ...state,
      spawnDelayRemainingMs: remaining
    },
    spawned: false
  };
}

export function triggerFakeX(state) {
  if (!state || state.completed) {
    return { state, cap: false, spawned: false, message: '' };
  }
  const message =
    'CAP! 🧢 โง่โดนหลอกกด X ปลอม! มือใหม่หัดเข้าเว็บเถื่อนเหรอจ๊ะ? เอาป๊อปอัปเพิ่มไปแดกอีกอัน!';
  const beforeCount = state.activeAds.length;
  const nextState = appendAds(
    {
      ...state,
      scamCount: state.scamCount + 1,
      consecutiveCaps: (state.consecutiveCaps ?? 0) + 1,
      lastMessage: message,
      isError: true
    },
    1
  );

  return {
    state: nextState,
    cap: true,
    spawned: nextState.activeAds.length > beforeCount,
    message
  };
}

export function triggerFakeCta(state) {
  if (!state || state.completed) {
    return { state, cap: false, spawned: false, message: '' };
  }
  const message =
    'CAP! 🧢 กดรับ iPhone ฟรีจริงๆ เหรอ?! ป่านนี้มิจฉาชีพดูดเงินหมดบัญชีแล้วมั้ง!';
  const beforeCount = state.activeAds.length;
  const nextState = appendAds(
    {
      ...state,
      scamCount: state.scamCount + 1,
      consecutiveCaps: (state.consecutiveCaps ?? 0) + 1,
      lastMessage: message,
      isError: true
    },
    1
  );

  return {
    state: nextState,
    cap: true,
    spawned: nextState.activeAds.length > beforeCount,
    message
  };
}

export function closeAdById(state, adId) {
  if (!state) {
    return state;
  }
  const filtered = state.activeAds.filter((ad) => ad.id !== adId);
  if (filtered.length === state.activeAds.length) {
    return state;
  }
  return {
    ...state,
    activeAds: filtered
  };
}

export function clearAllAds(state) {
  if (!state) {
    return state;
  }
  return {
    ...state,
    activeAds: [],
    hasInitialSpawned: true,
    spawnDelayRemainingMs: 0
  };
}

export function shouldShowStage3Hint(state) {
  return Boolean(state && state.consecutiveCaps > 5);
}

export function triggerGiveUpCap(state) {
  if (!state || state.completed) {
    return { state, cap: false, message: '' };
  }
  const message =
    'CAP! 🧢 เว็บเถื่อนยังไม่รอด จะกดยอมแพ้ง่ายๆ แบบนี้เหรอ? ลากโฆษณาออกไปก่อน!';
  return {
    state: {
      ...state,
      consecutiveCaps: (state.consecutiveCaps ?? 0) + 1,
      lastMessage: message,
      isError: true
    },
    cap: true,
    message
  };
}
