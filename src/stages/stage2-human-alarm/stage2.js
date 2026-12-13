import {
  MIN_REQUIRED_ALARMS,
  STAGE2_HINT_MESSAGE,
  createStage2State,
  evaluateStage2Decoy,
  evaluateStage2GiveUp,
  evaluateStage2Verify,
  shouldShowStage2Hint,
  toggleAlarm
} from './logic.js';

function escapeHtml(text) {
  return String(text)
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;');
}

export function createStage2HumanAlarm() {
  return {
    id: 'stage2-human-alarm',
    title: 'The Human Alarm — นาฬิกาปลุก 8 โมง',
    stageNumber: 1,

    mount(container, ctx = {}) {
      let destroyed = false;
      let state = createStage2State();

      container.innerHTML = `
        <section class="stage-card stage-card--alarm" aria-label="ด่านที่ 1 The Human Alarm">
          <header class="stage-header">
            <div class="stage-title-group">
              <span class="stage-pill">ด่านที่ 1 / 4</span>
              <h1 class="stage-title">The Human Alarm — ภารกิจตื่นไปเรียน 08:00 น.</h1>
              <p class="stage-subtitle">ตั้งนาฬิกาปลุกให้เหมือนชีวิตจริงที่สุด เพื่อยืนยันว่าคุณเป็นนักศึกษา/มนุษย์แท้</p>
            </div>
            <div class="alarm-counter-pill tabular-nums" data-el="alarm-counter">
              เปิดปลุกแล้ว: 0 / ${MIN_REQUIRED_ALARMS} อัน
            </div>
          </header>

          <div class="alarm-list" data-el="alarm-list">
            ${state.alarms
              .map(
                (alarm) => `
                  <button
                    type="button"
                    class="alarm-card"
                    role="switch"
                    aria-checked="${alarm.enabled ? 'true' : 'false'}"
                    data-alarm-id="${escapeHtml(alarm.id)}"
                  >
                    <span class="alarm-card-info">
                      <span class="alarm-time tabular-nums">${escapeHtml(alarm.time)}</span>
                      <span class="alarm-label">${escapeHtml(alarm.label)}</span>
                    </span>
                    <span class="alarm-switch-track" aria-hidden="true">
                      <span class="alarm-switch-thumb"></span>
                    </span>
                  </button>
                `
              )
              .join('')}
          </div>

          <div class="alarm-decoy-row">
            <button type="button" class="btn btn-secondary alarm-decoy-btn" data-action="decoy-first-alarm">
              ตื่นตั้งแต่ปลุกแรกเลย (Pro Mode)
            </button>
          </div>

          <div class="warning-banner" data-el="stage-banner" data-variant="none" role="status" aria-live="polite" hidden></div>

          <p class="stage-last-resort-hint" data-el="escalation-hint" hidden></p>

          <footer class="stage-footer-bar">
            <button type="button" class="stage1-giveup-link" data-action="give-up">ยอมแพ้ / ทำไม่ได้</button>
            <button type="button" class="btn btn-ghost" data-action="open-skip-modal">ข้ามด่านนี้ (Skip ⏭️)</button>
            <button type="button" class="btn btn-primary" data-action="verify">ยืนยันความตั้งใจตื่น (VERIFY)</button>
          </footer>
        </section>
      `;

      const counterEl = container.querySelector('[data-el="alarm-counter"]');
      const alarmListEl = container.querySelector('[data-el="alarm-list"]');
      const decoyBtn = container.querySelector('[data-action="decoy-first-alarm"]');
      const bannerEl = container.querySelector('[data-el="stage-banner"]');
      const escalationHintEl = container.querySelector('[data-el="escalation-hint"]');
      const giveUpBtn = container.querySelector('[data-action="give-up"]');
      const skipBtn = container.querySelector('[data-action="open-skip-modal"]');
      const verifyBtn = container.querySelector('[data-action="verify"]');

      function getEnabledCount() {
        return state.alarms.filter((alarm) => alarm.enabled).length;
      }

      function render() {
        if (destroyed) return;

        const enabledCount = getEnabledCount();
        counterEl.textContent = `เปิดปลุกแล้ว: ${enabledCount} / ${MIN_REQUIRED_ALARMS} อัน`;
        counterEl.dataset.ready = enabledCount >= MIN_REQUIRED_ALARMS ? 'true' : 'false';

        const stateById = new Map(state.alarms.map((alarm) => [alarm.id, alarm.enabled]));
        const cardEls = alarmListEl.querySelectorAll('[data-alarm-id]');
        for (const cardEl of cardEls) {
          const isEnabled = Boolean(stateById.get(cardEl.dataset.alarmId));
          cardEl.setAttribute('aria-checked', isEnabled ? 'true' : 'false');
        }

        const showHint = !state.completed && shouldShowStage2Hint(state);
        escalationHintEl.hidden = !showHint;
        escalationHintEl.textContent = showHint ? STAGE2_HINT_MESSAGE : '';

        if (state.feedback) {
          bannerEl.hidden = false;
          bannerEl.dataset.variant = state.isError ? 'cap' : 'none';
          bannerEl.textContent = state.feedback;
        } else {
          bannerEl.hidden = true;
          bannerEl.dataset.variant = 'none';
          bannerEl.textContent = '';
        }
      }

      function completeWithWin(message) {
        if (destroyed || state.completed) return;
        state = {
          ...state,
          consecutiveCaps: 0,
          completed: true,
          feedback: message,
          isError: false
        };
        render();
        ctx.onStageComplete?.({
          stageId: 'stage2-human-alarm',
          certifiedLabel: 'CERTIFIED: NO CAP ✅',
          message
        });
      }

      function onAlarmListClick(e) {
        if (destroyed || state.completed) return;
        const cardEl = e.target?.closest?.('[data-alarm-id]');
        if (!cardEl || !alarmListEl.contains(cardEl)) return;
        state = toggleAlarm(state, cardEl.dataset.alarmId);
        render();
      }

      function onDecoyClick(e) {
        e.currentTarget?.blur?.();
        if (destroyed || state.completed) return;
        ctx.onClearRoast?.();
        const res = evaluateStage2Decoy();
        state = {
          ...state,
          consecutiveCaps: (state.consecutiveCaps ?? 0) + 1,
          feedback: res.message,
          isError: true
        };
        ctx.onCap?.('decoy-first-alarm');
        ctx.audio?.speakRoast?.(res.message, { mode: 'normal' });
        render();
      }

      function onSkipClick(e) {
        e.currentTarget?.blur?.();
        if (destroyed) return;
        ctx.openSkipModal?.();
      }

      function onGiveUpClick(e) {
        e.currentTarget?.blur?.();
        if (destroyed || state.completed) return;
        ctx.onClearRoast?.();
        const res = evaluateStage2GiveUp();
        state = {
          ...state,
          consecutiveCaps: (state.consecutiveCaps ?? 0) + 1,
          feedback: res.message,
          isError: true
        };
        ctx.onCap?.('give-up-alarm');
        ctx.audio?.speakRoast?.(res.message, { mode: 'normal' });
        render();
      }

      function onVerifyClick(e) {
        e.currentTarget?.blur?.();
        if (destroyed || state.completed) return;
        ctx.onClearRoast?.();
        const res = evaluateStage2Verify(state);
        if (res.passed) {
          completeWithWin(res.message);
          return;
        }
        state = {
          ...state,
          consecutiveCaps: (state.consecutiveCaps ?? 0) + 1,
          feedback: res.message,
          isError: true
        };
        ctx.onCap?.('insufficient-alarms');
        ctx.audio?.speakRoast?.(res.message, { mode: 'normal' });
        render();
      }

      function reset() {
        if (destroyed) return;
        ctx.onClearRoast?.();
        state = createStage2State();
        render();
      }

      function destroy() {
        destroyed = true;
        alarmListEl.removeEventListener('click', onAlarmListClick);
        decoyBtn.removeEventListener('click', onDecoyClick);
        giveUpBtn.removeEventListener('click', onGiveUpClick);
        skipBtn.removeEventListener('click', onSkipClick);
        verifyBtn.removeEventListener('click', onVerifyClick);
      }

      alarmListEl.addEventListener('click', onAlarmListClick);
      decoyBtn.addEventListener('click', onDecoyClick);
      giveUpBtn.addEventListener('click', onGiveUpClick);
      skipBtn.addEventListener('click', onSkipClick);
      verifyBtn.addEventListener('click', onVerifyClick);

      render();

      return {
        reset,
        destroy,
        demoActions: {
          forcePass: () => {
            if (destroyed || state.completed) return;
            ctx.onClearRoast?.();
            state = {
              ...state,
              alarms: state.alarms.map((alarm, index) => ({
                ...alarm,
                enabled: index < MIN_REQUIRED_ALARMS
              }))
            };
            const res = evaluateStage2Verify(state);
            completeWithWin(res.message);
          }
        },
        testActions: {
          getState: () => ({
            ...state,
            alarms: state.alarms.map((alarm) => ({ ...alarm })),
            enabledCount: getEnabledCount(),
            hintActive: shouldShowStage2Hint(state)
          })
        }
      };
    }
  };
}
