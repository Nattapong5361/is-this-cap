import { CHANT_PARTS } from './chant-data.js';
import {
  ANTI_CHEAT_MESSAGES,
  SILENT_WAI_THRESHOLD_MS,
  STAGE4_PASS_MESSAGE,
  createInitialState,
  skipCurrentPart,
  stepAntiCheat,
  triggerManualCap,
  triggerManualVerifyNoWai
} from './anti-cheat.js';
import { createWaiDetector } from './wai-detector.js';
import { createVoiceDetector } from './voice-detector.js';

const TOTAL_REQUIRED_REPS = CHANT_PARTS.reduce((sum, part) => sum + part.requiredReps, 0);

const HAND_CONNECTIONS = [
  [0, 1], [1, 2], [2, 3], [3, 4],
  [0, 5], [5, 6], [6, 7], [7, 8],
  [5, 9], [9, 10], [10, 11], [11, 12],
  [9, 13], [13, 14], [14, 15], [15, 16],
  [13, 17], [17, 18], [18, 19], [19, 20],
  [0, 17]
];

function drawHandLandmarks(canvasEl, videoEl, landmarks, isWai) {
  if (!canvasEl) return;
  const rect = canvasEl.getBoundingClientRect();
  const cw = Math.round(rect.width);
  const ch = Math.round(rect.height);
  if (cw <= 0 || ch <= 0) return;

  if (canvasEl.width !== cw || canvasEl.height !== ch) {
    canvasEl.width = cw;
    canvasEl.height = ch;
  }

  const ctx = canvasEl.getContext('2d');
  if (!ctx) return;
  ctx.clearRect(0, 0, cw, ch);

  if (!Array.isArray(landmarks) || landmarks.length === 0) return;

  const vw = videoEl?.videoWidth || cw;
  const vh = videoEl?.videoHeight || ch;
  const scale = Math.max(cw / vw, ch / vh);
  const offsetX = (cw - vw * scale) * 0.5;
  const offsetY = (ch - vh * scale) * 0.5;
  const mapPoint = (pt) => ({
    x: pt.x * vw * scale + offsetX,
    y: pt.y * vh * scale + offsetY
  });

  const strokeColor = isWai ? '#22c55e' : '#38bdf8';
  ctx.lineWidth = 2.2;
  ctx.strokeStyle = strokeColor;
  ctx.fillStyle = strokeColor;

  for (const hand of landmarks) {
    if (!Array.isArray(hand)) continue;
    ctx.beginPath();
    for (const [a, b] of HAND_CONNECTIONS) {
      const pA = hand[a];
      const pB = hand[b];
      if (!pA || !pB) continue;
      const mA = mapPoint(pA);
      const mB = mapPoint(pB);
      ctx.moveTo(mA.x, mA.y);
      ctx.lineTo(mB.x, mB.y);
    }
    ctx.stroke();

    for (const pt of hand) {
      if (!pt) continue;
      const m = mapPoint(pt);
      ctx.beginPath();
      ctx.arc(m.x, m.y, 3.2, 0, Math.PI * 2);
      ctx.fill();
    }
  }
}

function getWaiBadgeText({ isWai, detectorStatus, handCount }) {
  if (isWai) return 'พนมมืออยู่';
  if (detectorStatus === 'error') return 'AI จับมือขัดข้อง (กด Spacebar แทนได้)';
  if (detectorStatus === 'loading') return 'กำลังเตรียม AI จับมือ...';
  if (handCount === 1) return 'ยังไม่พนมมือ (เห็น 1 มือ — ยกสองมือประกบกัน)';
  if (handCount >= 2) return 'ยังไม่พนมมือ (ประกบฝ่ามือเข้าหากัน)';
  return 'ยังไม่พนมมือ';
}

const ICONS = {
  hands: '<svg class="icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 3v12"/><path d="M8.5 7.5 12 3l3.5 4.5"/><path d="M8 14v-3.5a1.5 1.5 0 0 1 3 0V15"/><path d="M16 14v-3.5a1.5 1.5 0 0 0-3 0V15"/><path d="M7 14.5c0 3 2.2 5.5 5 5.5s5-2.5 5-5.5"/></svg>',
  mic: '<svg class="icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="9" y="3" width="6" height="11" rx="3"/><path d="M5 10a7 7 0 0 0 14 0"/><path d="M12 17v4"/><path d="M8 21h8"/></svg>',
  speaker: '<svg class="icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><polygon points="11 5 6 9 2 9 2 15 6 15 11 19 11 5"/><path d="M15.5 8.5a5 5 0 0 1 0 7"/><path d="M18.5 5.5a9 9 0 0 1 0 13"/></svg>',
  check: '<svg class="icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><polyline points="20 6 9 17 4 12"/></svg>'
};

const BLOCKED_SPACE_SELECTOR =
  'input, textarea, select, button, a, [role="button"], [role="switch"]';

function isSpaceTargetBlocked(el) {
  if (!el || typeof el.closest !== 'function') return false;
  return Boolean(el.closest(BLOCKED_SPACE_SELECTOR));
}

function escapeHtml(text) {
  return String(text)
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;');
}

function computeOverallProgress(state) {
  if (state.completed) return 100;
  let completedReps = 0;
  for (let i = 0; i < state.partIndex && i < CHANT_PARTS.length; i += 1) {
    completedReps += CHANT_PARTS[i].requiredReps;
  }
  completedReps += state.repIndex + state.partProgress;
  return Math.max(0, Math.min(100, Math.round((completedReps / TOTAL_REQUIRED_REPS) * 100)));
}

export function createStage4Manussosi({
  getStream,
  onHoldChange,
  onStageReset,
  isSpaceBlocked
} = {}) {
  return {
    id: 'stage4-manussosi',
    title: 'มนุสฺโสสิ ?',
    stageNumber: 4,

    async mount(container, ctx = {}) {
      const {
        audio,
        onStageComplete,
        onCap,
        onClearRoast,
        openSkipModal,
        getStream: ctxGetStream,
        isSpaceBlocked: ctxIsSpaceBlocked
      } = ctx;

      const resolveStream = getStream ?? ctxGetStream;
      const checkSpaceBlocked = () => Boolean(isSpaceBlocked?.() || ctxIsSpaceBlocked?.());

      let destroyed = false;
      let antiCheatState = createInitialState();
      let prevWarningCode = antiCheatState.warningCode;
      let simulatedHold = false;
      let testSignals = null;
      let virtualClockActive = false;
      let virtualNowMs = 0;
      let manualSilentNudgeUntilMs = -Infinity;
      let prevRafNowMs = performance.now();
      let rafId = null;
      let askTimerId = null;
      let waiStartTimerId = null;
      let lastSignals = { isWai: false, isChanting: false, level: 0 };

      container.innerHTML = `
        <section class="stage-card" aria-label="ด่านที่ 4 มนุสฺโสสิ">
          <header class="stage-header">
            <div class="stage-title-group">
              <span class="stage-pill">ด่านที่ 4 / 4</span>
              <h1 class="stage-title">มนุสฺโสสิ ?</h1>
              <p class="stage-subtitle">
                <span class="pronunciation">(มะ-นุส-โส-สิ)</span>
                <span class="meaning">"เธอเป็นมนุษย์ใช่ไหม?"</span>
              </p>
            </div>
            <button type="button" class="btn btn-secondary" data-action="replay-audio">
              ${ICONS.speaker}
              <span>ฟังเสียงพระถามอีกครั้ง</span>
            </button>
          </header>

          <div class="completion-panel" data-el="completion-panel" hidden>
            <div class="completion-stamp">
              ${ICONS.check}
              <span>CERTIFIED: มนุสฺโส (NO CAP) ✅</span>
            </div>
            <p class="completion-message">${escapeHtml(STAGE4_PASS_MESSAGE)}</p>
          </div>

          <div class="stage-grid">
            <div class="sensor-column">
              <div class="video-frame">
                <video class="stage-video" autoplay muted playsinline></video>
                <canvas class="stage-hand-canvas" data-el="hand-canvas" aria-hidden="true"></canvas>
                <div class="wai-badge" data-el="wai-badge" data-active="false">
                  ${ICONS.hands}
                  <span data-el="wai-label">ยังไม่พนมมือ</span>
                </div>
              </div>

              <div class="mic-panel">
                <div class="mic-header">
                  <span class="mic-title">${ICONS.mic}<span>ระดับเสียงสวด</span></span>
                  <span class="mic-value tabular-nums" data-el="mic-value">0%</span>
                </div>
                <div class="meter-track" role="progressbar" aria-label="ระดับเสียงไมโครโฟน" aria-valuemin="0" aria-valuemax="100" aria-valuenow="0" data-el="mic-track">
                  <div class="meter-fill" data-el="mic-fill"></div>
                </div>
              </div>
            </div>

            <div class="chant-column">
              <div class="warning-banner" data-el="warning-banner" data-variant="none" role="status" aria-live="polite" hidden></div>

              <div class="teleprompter" data-el="teleprompter">
                ${CHANT_PARTS.map((part, index) => `
                  <article class="chant-part" data-part-index="${index}" data-state="${index === 0 ? 'active' : 'upcoming'}">
                    <div class="chant-part-top">
                      <span class="chant-label">${escapeHtml(part.label)}</span>
                      ${part.requiredReps > 1 ? `<span class="rep-counter tabular-nums" data-el="namo-counter" hidden>1/${part.requiredReps}</span>` : ''}
                    </div>
                    <p class="chant-pali">${escapeHtml(part.pali)}</p>
                    <p class="chant-meaning">${escapeHtml(part.meaning)}</p>
                  </article>
                `).join('')}
              </div>

              <div class="chant-progress-block">
                <div class="chant-progress-header">
                  <span>ความคืบหน้าการสวด</span>
                  <span class="tabular-nums" data-el="chant-progress-pct">0%</span>
                </div>
                <div class="meter-track progress-track">
                  <div class="meter-fill progress-fill" data-el="chant-progress-fill"></div>
                </div>
              </div>
            </div>
          </div>

          <footer class="stage-footer-bar">
            <button type="button" class="stage1-giveup-link" data-action="give-up">ยอมแพ้ / ทำไม่ได้</button>
            <button type="button" class="btn btn-ghost" data-action="open-skip-modal">ข้ามด่านนี้ (Skip ⏭️)</button>
            <button type="button" class="btn btn-primary" data-action="verify-wai">ยืนยันการพนมมือ (VERIFY)</button>
          </footer>
        </section>
      `;

      const videoEl = container.querySelector('.stage-video');
      const handCanvasEl = container.querySelector('[data-el="hand-canvas"]');
      const replayBtn = container.querySelector('[data-action="replay-audio"]');
      const giveUpBtn = container.querySelector('[data-action="give-up"]');
      const skipBtn = container.querySelector('[data-action="open-skip-modal"]');
      const verifyWaiBtn = container.querySelector('[data-action="verify-wai"]');
      const waiBadgeEl = container.querySelector('[data-el="wai-badge"]');
      const waiLabelEl = container.querySelector('[data-el="wai-label"]');
      const micValueEl = container.querySelector('[data-el="mic-value"]');
      const micTrackEl = container.querySelector('[data-el="mic-track"]');
      const micFillEl = container.querySelector('[data-el="mic-fill"]');
      const warningBannerEl = container.querySelector('[data-el="warning-banner"]');
      const namoCounterEl = container.querySelector('[data-el="namo-counter"]');
      const partEls = Array.from(container.querySelectorAll('.chant-part'));
      const progressPctEl = container.querySelector('[data-el="chant-progress-pct"]');
      const progressFillEl = container.querySelector('[data-el="chant-progress-fill"]');
      const stageGridEl = container.querySelector('.stage-grid');
      const completionPanelEl = container.querySelector('[data-el="completion-panel"]');

      const waiDetector = createWaiDetector({ videoEl });
      const voiceDetector = createVoiceDetector();

      function attachStream() {
        const stream = resolveStream?.() ?? null;
        videoEl.playsInline = true;
        videoEl.muted = true;
        if (videoEl.srcObject !== stream) {
          videoEl.srcObject = stream;
        }
        videoEl.play().catch(() => {});
        return stream;
      }

      function clearAskTimer() {
        if (askTimerId !== null) {
          clearTimeout(askTimerId);
          askTimerId = null;
        }
      }

      function scheduleIntroAudio() {
        clearAskTimer();
        audio?.play?.('temple_bell', { volume: 0.4 });
        askTimerId = setTimeout(() => {
          askTimerId = null;
          if (!destroyed && !antiCheatState.completed) {
            audio?.play?.('monk_ask');
          }
        }, 500);
      }

      function setHoldState(nextHold) {
        if (simulatedHold === nextHold) return;
        simulatedHold = nextHold;
        onHoldChange?.(simulatedHold);
      }

      function stopLoop() {
        if (rafId !== null) {
          cancelAnimationFrame(rafId);
          rafId = null;
        }
      }

      function emitCapIfTransitioned(nextState) {
        const nextCode = nextState.warningCode;
        if (
          nextCode !== prevWarningCode &&
          (nextCode === 'VOICE_WITHOUT_WAI' || nextCode === 'HANDS_DROPPED')
        ) {
          onCap?.(nextCode);
        }
        prevWarningCode = nextCode;
      }

      function handleAntiCheatEvents(events) {
        for (const event of events) {
          if (event === 'PLAY_HANDS_DOWN') {
            audio?.speakRoast?.(ANTI_CHEAT_MESSAGES.HANDS_DROPPED, { mode: 'monk' });
          } else if (event === 'PLAY_VOICE_WITHOUT_WAI') {
            audio?.speakRoast?.(ANTI_CHEAT_MESSAGES.VOICE_WITHOUT_WAI, { mode: 'monk' });
          } else if (event === 'PLAY_NO_WAI_TIMEOUT') {
            onCap?.('NO_WAI_TIMEOUT');
            audio?.speakRoast?.(ANTI_CHEAT_MESSAGES.NO_WAI_TIMEOUT, { mode: 'monk' });
          } else if (event === 'PLAY_TOO_QUIET') {
            audio?.play?.('monk_too_quiet');
          } else if (event === 'STAGE_COMPLETED') {
            manualSilentNudgeUntilMs = -Infinity;
            setHoldState(false);
            clearAskTimer();
            stopLoop();
            audio?.play?.('temple_bell', { volume: 0.7 });
            audio?.speakRoast?.(STAGE4_PASS_MESSAGE, { mode: 'monk' });
            onStageComplete?.({
              stageId: 'stage4-manussosi',
              certifiedLabel: 'CERTIFIED: มนุสฺโส (NO CAP) ✅',
              message: STAGE4_PASS_MESSAGE
            });
          }
        }
      }

      function resolveSignals(nowMs) {
        if (testSignals !== null) {
          const isWai = Boolean(testSignals.isWai);
          const isChanting = Boolean(testSignals.isChanting);
          const level = Number.isFinite(testSignals.micLevel)
            ? Math.max(0, Math.min(100, Math.round(testSignals.micLevel)))
            : (isChanting ? 78 : 0);
          return {
            isWai,
            isChanting,
            level,
            handCount: Number.isFinite(testSignals.handCount) ? testSignals.handCount : (isWai ? 2 : 0),
            detectorStatus: testSignals.detectorStatus ?? 'ready',
            landmarks: Array.isArray(testSignals.landmarks) ? testSignals.landmarks : []
          };
        }

        if (simulatedHold) {
          return {
            isWai: true,
            isChanting: true,
            level: 78,
            handCount: 2,
            detectorStatus: 'ready',
            landmarks: []
          };
        }

        const waiSample = waiDetector.getSample();
        const voiceSample = voiceDetector.getSample(nowMs);
        return {
          isWai: Boolean(waiSample.isWai),
          isChanting: Boolean(voiceSample.isChanting),
          level: voiceSample.level ?? 0,
          handCount: waiSample.handCount ?? 0,
          detectorStatus: waiSample.status ?? (waiSample.ready ? 'ready' : 'loading'),
          landmarks: Array.isArray(waiSample.landmarks) ? waiSample.landmarks : []
        };
      }

      function render(signals = lastSignals) {
        if (destroyed) return;

        waiBadgeEl.dataset.active = signals.isWai ? 'true' : 'false';
        waiLabelEl.textContent = getWaiBadgeText(signals);
        drawHandLandmarks(handCanvasEl, videoEl, signals.landmarks, signals.isWai);

        const micLevel = Math.max(0, Math.min(100, Math.round(signals.level ?? 0)));
        micValueEl.textContent = `${micLevel}%`;
        micFillEl.style.width = `${micLevel}%`;
        micTrackEl.setAttribute('aria-valuenow', String(micLevel));

        const showManualNudge =
          !antiCheatState.completed &&
          antiCheatState.warningCode === 'NONE' &&
          signals.isWai &&
          !signals.isChanting &&
          virtualNowMs < manualSilentNudgeUntilMs;

        const showLoadingNudge =
          !antiCheatState.completed &&
          antiCheatState.warningCode === 'NONE' &&
          signals.detectorStatus === 'loading';

        if (antiCheatState.warningCode !== 'NONE' && antiCheatState.warningMessage) {
          warningBannerEl.hidden = false;
          warningBannerEl.dataset.variant = antiCheatState.bannerVariant;
          warningBannerEl.textContent = antiCheatState.warningMessage;
        } else if (showManualNudge) {
          warningBannerEl.hidden = false;
          warningBannerEl.dataset.variant = 'nudge';
          warningBannerEl.textContent = ANTI_CHEAT_MESSAGES.SILENT_WAI;
        } else if (showLoadingNudge) {
          warningBannerEl.hidden = false;
          warningBannerEl.dataset.variant = 'nudge';
          warningBannerEl.textContent = '⏳ กำลังโหลด AI ตรวจจับท่าพนมมือ... รอสักครู่แล้วค่อยเริ่มสวดได้เลย';
        } else {
          warningBannerEl.hidden = true;
          warningBannerEl.dataset.variant = 'none';
          warningBannerEl.textContent = '';
        }

        partEls.forEach((el, idx) => {
          if (antiCheatState.completed || idx < antiCheatState.partIndex) {
            el.dataset.state = 'done';
          } else if (idx === antiCheatState.partIndex) {
            el.dataset.state = 'active';
          } else {
            el.dataset.state = 'upcoming';
          }
        });

        if (namoCounterEl) {
          const namoPart = CHANT_PARTS[1];
          let shownRep = 1;
          if (antiCheatState.completed || antiCheatState.partIndex > 1) {
            shownRep = namoPart.requiredReps;
          } else if (antiCheatState.partIndex === 1) {
            shownRep = Math.min(antiCheatState.repIndex + 1, namoPart.requiredReps);
          }
          namoCounterEl.textContent = `${shownRep}/${namoPart.requiredReps}`;
          namoCounterEl.hidden = antiCheatState.partIndex === 0 && !antiCheatState.completed;
        }

        const pct = computeOverallProgress(antiCheatState);
        progressPctEl.textContent = `${pct}%`;
        progressFillEl.style.width = `${pct}%`;

        stageGridEl.hidden = antiCheatState.completed;
        completionPanelEl.hidden = !antiCheatState.completed;
        verifyWaiBtn.disabled = antiCheatState.completed;
      }

      function stepClock(dtMs) {
        if (destroyed || antiCheatState.completed) return;
        const signals = resolveSignals(virtualNowMs);
        lastSignals = signals;
        if (signals.detectorStatus === 'loading') {
          return;
        }
        if (!signals.isWai || signals.isChanting) {
          manualSilentNudgeUntilMs = -Infinity;
        }
        const result = stepAntiCheat(
          antiCheatState,
          { dtMs, isWai: signals.isWai, isChanting: signals.isChanting, nowMs: virtualNowMs },
          CHANT_PARTS
        );
        antiCheatState = result.state;
        emitCapIfTransitioned(antiCheatState);
        if (result.events.length > 0) {
          handleAntiCheatEvents(result.events);
        }
      }

      function rafLoop(nowMs) {
        if (destroyed || antiCheatState.completed) {
          rafId = null;
          return;
        }

        if (testSignals !== null || virtualClockActive) {
          prevRafNowMs = nowMs;
          lastSignals = resolveSignals(virtualNowMs);
          render(lastSignals);
        } else {
          const dtMs = Math.min(250, Math.max(0, nowMs - prevRafNowMs));
          prevRafNowMs = nowMs;
          virtualNowMs += dtMs;
          stepClock(dtMs);
          render(lastSignals);
        }

        if (!destroyed && !antiCheatState.completed) {
          rafId = requestAnimationFrame(rafLoop);
        } else {
          rafId = null;
        }
      }

      function startLoop() {
        if (rafId !== null || destroyed || antiCheatState.completed) return;
        prevRafNowMs = performance.now();
        rafId = requestAnimationFrame(rafLoop);
      }

      function onKeyDown(e) {
        if (e.code !== 'Space') return;
        if (destroyed || antiCheatState.completed) return;
        if (checkSpaceBlocked()) {
          setHoldState(false);
          return;
        }
        if (isSpaceTargetBlocked(e.target) || isSpaceTargetBlocked(document.activeElement)) {
          return;
        }

        e.preventDefault();
        if (!e.repeat) {
          setHoldState(true);
          lastSignals = resolveSignals(virtualNowMs);
          render(lastSignals);
        }
      }

      function onKeyUp(e) {
        if (e.code !== 'Space') return;
        setHoldState(false);
        if (!destroyed) {
          lastSignals = resolveSignals(virtualNowMs);
          render(lastSignals);
        }
      }

      function onWindowBlur() {
        setHoldState(false);
        if (!destroyed) {
          lastSignals = resolveSignals(virtualNowMs);
          render(lastSignals);
        }
      }

      function onReplayClick(e) {
        e.currentTarget?.blur?.();
        audio?.play?.('monk_ask');
      }

      function onSkipClick(e) {
        e.currentTarget?.blur?.();
        openSkipModal?.();
      }

      function onGiveUpClick(e) {
        e.currentTarget?.blur?.();
        if (destroyed || antiCheatState.completed) return;
        onClearRoast?.();
        manualSilentNudgeUntilMs = -Infinity;
        antiCheatState = triggerManualCap(antiCheatState, virtualNowMs, 'MANUAL_GIVE_UP');
        prevWarningCode = antiCheatState.warningCode;
        onCap?.('give-up-monk');
        audio?.speakRoast?.(ANTI_CHEAT_MESSAGES.MANUAL_GIVE_UP, { mode: 'monk' });
        render(lastSignals);
      }

      function onVerifyWaiClick(e) {
        e.currentTarget?.blur?.();
        if (destroyed || antiCheatState.completed) return;

        onClearRoast?.();
        const signals = resolveSignals(virtualNowMs);
        lastSignals = signals;

        if (!signals.isWai) {
          manualSilentNudgeUntilMs = -Infinity;
          antiCheatState = triggerManualVerifyNoWai(antiCheatState, virtualNowMs);
          prevWarningCode = antiCheatState.warningCode;
          onCap?.('MANUAL_VERIFY_NO_WAI');
          audio?.speakRoast?.(ANTI_CHEAT_MESSAGES.MANUAL_VERIFY_NO_WAI, { mode: 'monk' });
          render(lastSignals);
          return;
        }

        if (!signals.isChanting) {
          manualSilentNudgeUntilMs = virtualNowMs + SILENT_WAI_THRESHOLD_MS;
          render(lastSignals);
        }
      }

      function reset() {
        if (destroyed) return;
        clearAskTimer();
        setHoldState(false);
        virtualClockActive = false;
        voiceDetector.reset();
        antiCheatState = createInitialState();
        prevWarningCode = antiCheatState.warningCode;
        virtualNowMs = 0;
        manualSilentNudgeUntilMs = -Infinity;
        prevRafNowMs = performance.now();
        onClearRoast?.();
        audio?.stopAll?.();
        attachStream();
        lastSignals = resolveSignals(virtualNowMs);
        render(lastSignals);
        onStageReset?.();
        scheduleIntroAudio();
        startLoop();
      }

      function skipPart() {
        if (destroyed || antiCheatState.completed) return;
        const result = skipCurrentPart(antiCheatState, CHANT_PARTS);
        antiCheatState = result.state;
        prevWarningCode = antiCheatState.warningCode;
        handleAntiCheatEvents(result.events);
        render(lastSignals);
      }

      function forcePass() {
        if (destroyed || antiCheatState.completed) return;
        while (!antiCheatState.completed) {
          const result = skipCurrentPart(antiCheatState, CHANT_PARTS);
          antiCheatState = result.state;
          prevWarningCode = antiCheatState.warningCode;
          if (result.events.length > 0) {
            handleAntiCheatEvents(result.events);
          }
        }
        render(lastSignals);
      }

      function setTestSignals(sig) {
        testSignals = sig ? { ...sig } : null;
        if (testSignals === null && !virtualClockActive) {
          prevRafNowMs = performance.now();
        }
        lastSignals = resolveSignals(virtualNowMs);
        render(lastSignals);
      }

      function advanceTimeMs(ms) {
        if (destroyed) return;
        virtualClockActive = true;
        let remaining = Math.max(0, Number(ms) || 0);
        if (remaining === 0) {
          stepClock(0);
          render(lastSignals);
          return;
        }
        while (remaining > 0 && !antiCheatState.completed) {
          const step = Math.min(50, remaining);
          virtualNowMs += step;
          stepClock(step);
          remaining -= step;
        }
        render(lastSignals);
      }

      function getAntiCheatState() {
        return { ...antiCheatState };
      }

      replayBtn.addEventListener('click', onReplayClick);
      giveUpBtn.addEventListener('click', onGiveUpClick);
      skipBtn.addEventListener('click', onSkipClick);
      verifyWaiBtn.addEventListener('click', onVerifyWaiClick);
      window.addEventListener('keydown', onKeyDown);
      window.addEventListener('keyup', onKeyUp);
      window.addEventListener('blur', onWindowBlur);

      const stream = attachStream();
      waiStartTimerId = setTimeout(() => {
        waiStartTimerId = null;
        if (!destroyed) {
          waiDetector.start().catch(() => {});
        }
      }, 80);
      voiceDetector.start(stream, audio?.getAudioContext?.()).catch(() => {});
      scheduleIntroAudio();
      lastSignals = resolveSignals(virtualNowMs);
      render(lastSignals);
      startLoop();

      return {
        reset,
        destroy() {
          const wasCompleted = Boolean(antiCheatState.completed);
          destroyed = true;
          virtualClockActive = false;
          stopLoop();
          clearAskTimer();
          if (waiStartTimerId !== null) {
            clearTimeout(waiStartTimerId);
            waiStartTimerId = null;
          }
          setHoldState(false);
          replayBtn.removeEventListener('click', onReplayClick);
          giveUpBtn.removeEventListener('click', onGiveUpClick);
          skipBtn.removeEventListener('click', onSkipClick);
          verifyWaiBtn.removeEventListener('click', onVerifyWaiClick);
          window.removeEventListener('keydown', onKeyDown);
          window.removeEventListener('keyup', onKeyUp);
          window.removeEventListener('blur', onWindowBlur);
          waiDetector.stop();
          voiceDetector.stop();
          videoEl.srcObject = null;
          if (!wasCompleted) {
            audio?.stopAll?.();
          }
        },
        demoActions: {
          skipPart,
          forcePass,
          setSimulatedHold: (active) => {
            setHoldState(Boolean(active));
            lastSignals = resolveSignals(virtualNowMs);
            render(lastSignals);
          }
        },
        testActions: {
          setSignals: setTestSignals,
          advanceTimeMs,
          getAntiCheatState
        }
      };
    }
  };
}
