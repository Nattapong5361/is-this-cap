import { createAudioManager } from './core/audio-manager.js';
import { createStageManager } from './core/stage-registry.js';
import {
  createGameState,
  STAGE_ORDER,
  formatDurationMmSs
} from './core/game-state.js';
import { createRobloxSkipModal } from './core/roblox-skip-modal.js';
import { createPresenterOverlay } from './core/presenter-overlay.js';
import { createAudienceQrModal } from './core/audience-qr-modal.js';

const entryViewEl = document.getElementById('entry-view');
const entryVerifyBtn = document.getElementById('entry-verify-btn');
const muteToggleBtn = document.getElementById('mute-toggle-btn');
const permissionErrorViewEl = document.getElementById('permission-error-view');
const permissionErrorTitleEl = document.getElementById('permission-error-title');
const permissionErrorDetailEl = document.getElementById('permission-error-detail');
const permissionRetryBtn = document.getElementById('permission-retry-btn');
const stageMountEl = document.getElementById('stage-mount');
const stageScaleRootEl = document.getElementById('stage-scale-root');
const transitionViewEl = document.getElementById('transition-view');
const transitionProgressEl = document.querySelector('[data-el="transition-progress"]');
const transitionStampEl = document.querySelector('[data-el="transition-stamp"]');
const transitionMessageEl = document.querySelector('[data-el="transition-message"]');
const victoryViewEl = document.getElementById('victory-view');
const victoryCapsEl = document.querySelector('[data-el="victory-caps"]');
const victoryTimeEl = document.querySelector('[data-el="victory-time"]');
const victoryPlayAgainBtn = document.getElementById('victory-play-again-btn');
const robloxModalMountEl = document.getElementById('roblox-modal-mount');
const robloxRoastBannerEl = document.getElementById('roblox-roast-banner');
const audienceQrMountEl = document.getElementById('audience-qr-mount');
const presenterOverlayEl = document.getElementById('presenter-overlay');

const audio = createAudioManager();
const gameState = createGameState();

let view = 'entry';
let stageId = null;
let stageNumber = null;
let stageStatus = 'entry';
let activeStream = null;
let activeHandle = null;
let demoScale = 1;
let pendingTestSignals = null;
let navGeneration = 0;
let lastCompletedAntiCheatState = null;

function stopMediaStream(stream) {
  if (!stream || typeof stream.getTracks !== 'function') return;
  for (const track of stream.getTracks()) {
    try {
      track.stop();
    } catch {
      // Ignore track stop errors.
    }
  }
}

function setStageStream(stream) {
  if (activeStream && activeStream !== stream) {
    stopMediaStream(activeStream);
  }
  activeStream = stream ?? null;
}

function stopActiveStream() {
  if (activeStream) {
    stopMediaStream(activeStream);
    activeStream = null;
  }
}

function describeMediaError(err) {
  const name = err?.name || '';
  if (name === 'NotAllowedError' || name === 'PermissionDeniedError') {
    return {
      title: 'ไม่ได้รับสิทธิ์ใช้งานกล้องหรือไมโครโฟน',
      detail: 'กรุณาอนุญาตสิทธิ์กล้อง (Webcam) และไมโครโฟน (Microphone) จากแถบที่อยู่ของเบราว์เซอร์ แล้วกดลองใหม่อีกครั้ง'
    };
  }
  if (name === 'NotFoundError' || name === 'DevicesNotFoundError') {
    return {
      title: 'ไม่พบกล้องหรือไมโครโฟนบนอุปกรณ์นี้',
      detail: 'กรุณาเชื่อมต่อกล้องและไมโครโฟนให้เรียบร้อยก่อนเริ่มการยืนยันตัวตน'
    };
  }
  if (name === 'SecurityError') {
    return {
      title: 'เบราว์เซอร์ไม่อนุญาตกล้อง/ไมโครโฟนในบริบทนี้',
      detail: 'เบราว์เซอร์มือถือบล็อกกล้องและไมโครโฟนบน HTTP ปกติ กรุณาเปิดผ่านลิงก์ HTTPS (เช่น https://<IP เครื่องคอม>:4443 จากหน้า QR) แล้วกด Advanced -> Proceed'
    };
  }
  return {
    title: 'ไม่สามารถเปิดกล้องและไมโครโฟนได้',
    detail: 'โปรดตรวจสอบอุปกรณ์กล้องและไมโครโฟนของคุณ แล้วลองขอสิทธิ์ใหม่อีกครั้ง'
  };
}

function syncMuteButton() {
  const muted = audio.isMuted();
  muteToggleBtn.setAttribute('aria-pressed', muted ? 'true' : 'false');
  muteToggleBtn.setAttribute('aria-label', muted ? 'เปิดเสียง' : 'ปิดเสียง');
  muteToggleBtn.textContent = muted ? '🔇' : '🔊';
}

function clearRoastBanner() {
  robloxModal.clearRoast();
}

function showView(nextView) {
  view = nextView;
  entryViewEl.hidden = view !== 'entry';
  stageMountEl.hidden = view !== 'stage';
  transitionViewEl.hidden = view !== 'transition';
  victoryViewEl.hidden = view !== 'victory';
  permissionErrorViewEl.hidden = view !== 'permission-error';

  refreshPresenterDiagnostics();
}

function renderTransition({ certifiedLabel, message }) {
  const idx = STAGE_ORDER.indexOf(stageId);
  const progressNumber = Math.max(1, Math.min(4, idx >= 0 ? idx + 1 : stageNumber ?? 1));
  transitionProgressEl.textContent = `ผ่านด่านที่ ${progressNumber} / 4`;
  transitionStampEl.textContent = certifiedLabel || 'CERTIFIED: NO CAP ✅';
  transitionMessageEl.textContent = message || '';
}

function renderVictory() {
  const snap = gameState.getSnapshot();
  victoryCapsEl.textContent = String(snap.totalCaps);
  victoryTimeEl.textContent = formatDurationMmSs(snap.totalTimeMs);
  stageId = null;
  stageNumber = null;
  stageStatus = 'victory';
  lastCompletedAntiCheatState = null;
  showView('victory');
}

function getCurrentAntiCheatState() {
  if (stageId !== 'stage4-manussosi') return null;
  return activeHandle?.testActions?.getAntiCheatState?.() ?? lastCompletedAntiCheatState;
}

function refreshPresenterDiagnostics() {
  const snap = gameState.getSnapshot();
  const stageState = activeHandle?.testActions?.getState?.() ?? null;
  const antiCheatState = getCurrentAntiCheatState();
  presenterOverlay.updateDiagnostics({
    view,
    stageId,
    totalCaps: snap.totalCaps,
    formattedTime: snap.formattedTime,
    demoScale,
    stageState: stageState ?? {},
    antiCheatState: antiCheatState ?? {}
  });
}

const stageManager = createStageManager({
  mountEl: stageMountEl,
  audio,
  onComplete: ({ stageId: completedStageId, certifiedLabel, message }) => {
    const completionToken = navGeneration;
    const isStage4 = completedStageId === 'stage4-manussosi';
    stageStatus = isStage4 ? 'completed' : 'transition';

    if (isStage4) {
      gameState.finishRun();
      lastCompletedAntiCheatState = activeHandle?.testActions?.getAntiCheatState?.() ?? null;
    } else {
      lastCompletedAntiCheatState = null;
    }

    robloxModal.close();
    clearRoastBanner();

    stageManager.destroyCurrent().then(() => {
      if (completionToken !== navGeneration) return;
      activeHandle = null;
      if (isStage4) {
        stopActiveStream();
      }
      renderTransition({ certifiedLabel, message });
      showView('transition');
    });
  }
});

const robloxModal = createRobloxSkipModal({
  mountEl: robloxModalMountEl,
  roastBannerEl: robloxRoastBannerEl,
  gameState,
  audio,
  onOpenChange: (isOpen) => {
    if (stageId === 'stage1-reverse-iq' && activeHandle) {
      activeHandle.demoActions?.setModalPaused?.(isOpen);
    }
    refreshPresenterDiagnostics();
  }
});

function resolveDefaultShareUrl() {
  try {
    const base = new URL('./', window.location.href).href;
    return base.endsWith('/') ? base.slice(0, -1) : base;
  } catch {
    return window.location.origin;
  }
}

const audienceQrModal = createAudienceQrModal({
  mountEl: audienceQrMountEl,
  defaultUrl: resolveDefaultShareUrl(),
  onOpenChange: () => {
    refreshPresenterDiagnostics();
  }
});

function buildStage4Deps() {
  return {
    getStream: () => activeStream,
    onHoldChange: (active) => {
      presenterOverlay.setSpaceActive(active);
    },
    onStageReset: () => {
      if (stageStatus === 'completed') {
        stageStatus = 'active';
      }
      presenterOverlay.setSpaceActive(false);
    },
    isSpaceBlocked: () => robloxModal.isOpen() || audienceQrModal.isOpen()
  };
}

const STAGE_FACTORIES = {
  'stage1-reverse-iq': async () => (await import('./stages/stage1-reverse-iq/stage1.js')).createStage1ReverseIq(),
  'stage2-human-alarm': async () => (await import('./stages/stage2-human-alarm/stage2.js')).createStage2HumanAlarm(),
  'stage3-fake-x-boss': async () => (await import('./stages/stage3-fake-x-boss/stage3.js')).createStage3FakeXBoss(),
  'stage4-manussosi': async () =>
    (await import('./stages/stage4-manussosi/stage4.js')).createStage4Manussosi(buildStage4Deps())
};
const stageLoadPromises = new Map();

function ensureStageRegistered(targetStageId) {
  const existing = stageLoadPromises.get(targetStageId);
  if (existing) return existing;

  const factory = STAGE_FACTORIES[targetStageId];
  if (!factory) {
    return Promise.reject(new Error(`Unknown stage: ${targetStageId}`));
  }

  const promise = factory()
    .then((def) => {
      stageManager.register(def);
      return def;
    })
    .catch((err) => {
      stageLoadPromises.delete(targetStageId);
      throw err;
    });
  stageLoadPromises.set(targetStageId, promise);
  return promise;
}

function prefetchNextStage(currentStageId) {
  const idx = currentStageId ? STAGE_ORDER.indexOf(currentStageId) : -1;
  const nextId = idx >= 0 && idx + 1 < STAGE_ORDER.length ? STAGE_ORDER[idx + 1] : STAGE_ORDER[0];
  if (!nextId || stageLoadPromises.has(nextId)) return;

  const trigger = () => {
    if (nextId) {
      void ensureStageRegistered(nextId).catch(() => {});
    }
    if (currentStageId === 'stage2-human-alarm' || currentStageId === 'stage3-fake-x-boss') {
      void import('./stages/stage4-manussosi/wai-detector.js')
        .then((mod) => mod.prewarmWaiDetector?.())
        .catch(() => {});
    }
  };
  if (typeof window.requestIdleCallback === 'function') {
    window.requestIdleCallback(trigger, { timeout: 1500 });
  } else {
    setTimeout(trigger, 600);
  }
}

function onCap(reason = null) {
  gameState.recordCap(reason);
  refreshPresenterDiagnostics();
}

function onClearRoast() {
  clearRoastBanner();
}

function isOverlayOpen() {
  return presenterOverlay.isVisible();
}

function buildStageContext() {
  return {
    openSkipModal: () => robloxModal.open(),
    onClearRoast,
    onCap,
    isOverlayOpen
  };
}

async function mountNonStage4(targetStageId, navToken) {
  if (navToken !== navGeneration) return;
  lastCompletedAntiCheatState = null;
  stageId = targetStageId;
  stageNumber = STAGE_ORDER.indexOf(targetStageId) + 1;
  stageStatus = 'active';
  showView('stage');
  await ensureStageRegistered(targetStageId);
  if (navToken !== navGeneration) return;
  const handle = await stageManager.start(targetStageId, buildStageContext());
  if (navToken !== navGeneration) {
    await stageManager.destroyCurrent();
    return;
  }
  activeHandle = handle;
  if (pendingTestSignals !== null && activeHandle?.testActions?.setSignals) {
    activeHandle.testActions.setSignals(pendingTestSignals);
  }
  refreshPresenterDiagnostics();
  prefetchNextStage(targetStageId);
}

async function enterStage4(navToken) {
  lastCompletedAntiCheatState = null;
  stageId = 'stage4-manussosi';
  stageNumber = 4;
  stageStatus = 'requesting-media';
  showView('stage');

  try {
    if (!navigator.mediaDevices || typeof navigator.mediaDevices.getUserMedia !== 'function') {
      const missingErr = new Error('MediaDevices API unavailable');
      missingErr.name =
        typeof window !== 'undefined' && window.isSecureContext === false
          ? 'SecurityError'
          : 'NotFoundError';
      throw missingErr;
    }

    const [stream] = await Promise.all([
      navigator.mediaDevices.getUserMedia({
        video: { facingMode: 'user', width: { ideal: 640 }, height: { ideal: 480 } },
        audio: { echoCancellation: true, noiseSuppression: true }
      }),
      ensureStageRegistered('stage4-manussosi')
    ]);

    if (navToken !== navGeneration) {
      stopMediaStream(stream);
      return;
    }

    setStageStream(stream);
    const handle = await stageManager.start('stage4-manussosi', buildStageContext());
    if (navToken !== navGeneration) {
      await stageManager.destroyCurrent();
      stopActiveStream();
      return;
    }
    activeHandle = handle;
    stageStatus = 'active';
    if (pendingTestSignals !== null && activeHandle?.testActions?.setSignals) {
      activeHandle.testActions.setSignals(pendingTestSignals);
    }
    refreshPresenterDiagnostics();
  } catch (err) {
    if (navToken !== navGeneration) return;
    const { title, detail } = describeMediaError(err);
    permissionErrorTitleEl.textContent = title;
    permissionErrorDetailEl.textContent = detail;
    activeHandle = null;
    stageId = 'stage4-manussosi';
    stageNumber = 4;
    stageStatus = 'permission-error';
    showView('permission-error');
  }
}

async function navigateToTarget(target) {
  const token = ++navGeneration;
  stopActiveStream();
  audio.stopAll();
  robloxModal.close();
  audienceQrModal.close();
  clearRoastBanner();
  lastCompletedAntiCheatState = null;
  activeHandle = null;
  await stageManager.destroyCurrent();
  if (token !== navGeneration) return;

  if (target === 'entry') {
    gameState.reset();
    stageId = null;
    stageNumber = null;
    stageStatus = 'entry';
    pendingTestSignals = null;
    showView('entry');
    return;
  }

  if (target === 'victory') {
    gameState.finishRun();
    pendingTestSignals = null;
    renderVictory();
    return;
  }

  if (STAGE_ORDER.includes(target)) {
    if (gameState.getSnapshot().startedAtMs === null) {
      gameState.startRun();
    }
    if (target === 'stage4-manussosi') {
      await enterStage4(token);
      return;
    }
    await mountNonStage4(target, token);
  }
}

async function startFromEntry() {
  const token = ++navGeneration;
  stopActiveStream();
  audio.stopAll();
  robloxModal.close();
  audienceQrModal.close();
  clearRoastBanner();
  lastCompletedAntiCheatState = null;
  activeHandle = null;
  await stageManager.destroyCurrent();
  if (token !== navGeneration) return;

  gameState.startRun();
  await mountNonStage4('stage1-reverse-iq', token);
}

async function advanceFromTransition() {
  if (view !== 'transition') return;
  const idx = STAGE_ORDER.indexOf(stageId);
  const nextStageId = idx >= 0 && idx < STAGE_ORDER.length - 1 ? STAGE_ORDER[idx + 1] : null;

  if (!nextStageId) {
    if (stageId === 'stage4-manussosi') {
      audio.stopAll();
      renderVictory();
    }
    return;
  }

  const token = ++navGeneration;
  stopActiveStream();
  audio.stopAll();
  robloxModal.close();
  audienceQrModal.close();
  clearRoastBanner();
  lastCompletedAntiCheatState = null;
  activeHandle = null;
  await stageManager.destroyCurrent();
  if (token !== navGeneration) return;

  if (nextStageId === 'stage4-manussosi') {
    await enterStage4(token);
    return;
  }

  await mountNonStage4(nextStageId, token);
}

const presenterOverlay = createPresenterOverlay({
  overlayEl: presenterOverlayEl,
  isEscapeBlocked: () => robloxModal.isOpen() || audienceQrModal.isOpen(),
  onShowAudienceQr: () => {
    audienceQrModal.open(resolveDefaultShareUrl());
  },
  onJump: async (target) => {
    await navigateToTarget(target);
  },
  onForcePass: async () => {
    if (view === 'stage') {
      activeHandle?.demoActions?.forcePass?.();
      refreshPresenterDiagnostics();
    } else if (view === 'transition') {
      await advanceFromTransition();
    } else if (view === 'entry') {
      audio.unlock().catch(() => {});
      await startFromEntry();
    }
  },
  onResetStage: async () => {
    if (view !== 'stage') return;
    clearRoastBanner();
    if (stageId === 'stage4-manussosi') {
      audio.stopAll();
    }
    await stageManager.resetCurrent();
    if (stageStatus === 'completed') {
      stageStatus = 'active';
    }
    refreshPresenterDiagnostics();
  },
  onResetAll: async () => {
    audienceQrModal.close();
    await navigateToTarget('entry');
  },
  onScaleChange: (scale) => {
    demoScale = scale;
    stageScaleRootEl.style.setProperty('--demo-scale', String(demoScale));
    refreshPresenterDiagnostics();
  },
  onTogglePause: () => {
    activeHandle?.demoActions?.togglePause?.();
    refreshPresenterDiagnostics();
  },
  onClearAds: () => {
    activeHandle?.demoActions?.clearAds?.();
    refreshPresenterDiagnostics();
  },
  onSkipPart: () => {
    activeHandle?.demoActions?.skipPart?.();
    refreshPresenterDiagnostics();
  }
});

let presenterDiagnosticsIntervalId = null;

function startPresenterDiagnosticsLoop() {
  stopPresenterDiagnosticsLoop();
  refreshPresenterDiagnostics();
  presenterDiagnosticsIntervalId = setInterval(() => {
    if (presenterOverlay.isVisible()) {
      refreshPresenterDiagnostics();
    } else {
      stopPresenterDiagnosticsLoop();
    }
  }, 250);
}

function stopPresenterDiagnosticsLoop() {
  if (presenterDiagnosticsIntervalId !== null) {
    clearInterval(presenterDiagnosticsIntervalId);
    presenterDiagnosticsIntervalId = null;
  }
}

const overlayVisibilityObserver = new MutationObserver(() => {
  if (presenterOverlay.isVisible()) {
    startPresenterDiagnosticsLoop();
  } else {
    stopPresenterDiagnosticsLoop();
  }
});
overlayVisibilityObserver.observe(presenterOverlayEl, {
  attributes: true,
  attributeFilter: ['hidden']
});

muteToggleBtn.addEventListener('click', () => {
  audio.toggleMuted();
  syncMuteButton();
prefetchNextStage(null);
  refreshPresenterDiagnostics();
});

entryVerifyBtn.addEventListener('click', async () => {
  if (entryVerifyBtn.disabled) return;
  entryVerifyBtn.disabled = true;
  audio.unlock().catch(() => {});
  try {
    await startFromEntry();
  } finally {
    entryVerifyBtn.disabled = false;
  }
});

permissionRetryBtn.addEventListener('click', async () => {
  if (permissionRetryBtn.disabled) return;
  permissionRetryBtn.disabled = true;
  const token = ++navGeneration;
  try {
    await enterStage4(token);
  } finally {
    permissionRetryBtn.disabled = false;
  }
});

transitionViewEl.addEventListener('click', async (e) => {
  const nextBtn = e.target?.closest?.('[data-action="next-stage"]');
  if (!nextBtn) return;
  await advanceFromTransition();
});

victoryPlayAgainBtn.addEventListener('click', async () => {
  await navigateToTarget('entry');
});

window.addEventListener('beforeunload', () => {
  stopPresenterDiagnosticsLoop();
  overlayVisibilityObserver.disconnect();
  stopActiveStream();
});

syncMuteButton();
prefetchNextStage(null);

window.__IS_THIS_CAP_TEST__ = {
  setSignals(signals) {
    pendingTestSignals = signals ? { ...signals } : null;
    activeHandle?.testActions?.setSignals?.(pendingTestSignals);
    refreshPresenterDiagnostics();
  },

  advanceTimeMs(ms) {
    activeHandle?.testActions?.advanceTimeMs?.(ms);
    refreshPresenterDiagnostics();
  },

  async jumpTo(target) {
    await navigateToTarget(target);
  },

  getState() {
    const snap = gameState.getSnapshot();
    return {
      view,
      stageId,
      stageNumber,
      stageStatus,
      totalCaps: snap.totalCaps,
      totalTimeMs: snap.totalTimeMs,
      skipAttempts: snap.skipAttempts,
      muted: audio.isMuted(),
      overlayVisible: presenterOverlay.isVisible(),
      audienceQrVisible: audienceQrModal.isOpen(),
      demoScale,
      audioLog: audio.getLog(),
      antiCheatState: getCurrentAntiCheatState(),
      stageState: activeHandle?.testActions?.getState?.() ?? null
    };
  },

  async reset() {
    pendingTestSignals = null;
    audienceQrModal.close();
    if (view === 'stage' && activeHandle) {
      activeHandle.testActions?.setSignals?.(null);
      clearRoastBanner();
      if (stageId === 'stage4-manussosi') {
        audio.stopAll();
      }
      await stageManager.resetCurrent();
      stageStatus = 'active';
      presenterOverlay.setSpaceActive(false);
      refreshPresenterDiagnostics();
      return;
    }
    await navigateToTarget('entry');
  }
};
