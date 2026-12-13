import { formatDurationMmSs } from './game-state.js';

const JUMPER_ITEMS = Object.freeze([
  Object.freeze({ target: 'entry', label: 'Start' }),
  Object.freeze({ target: 'stage1-homophone-grid', label: '1' }),
  Object.freeze({ target: 'stage2-reverse-iq', label: '2' }),
  Object.freeze({ target: 'stage3-human-alarm', label: '3' }),
  Object.freeze({ target: 'stage4-fake-x-boss', label: '4' }),
  Object.freeze({ target: 'stage5-manussosi', label: '5' }),
  Object.freeze({ target: 'victory', label: 'Win' })
]);

const SCALE_ITEMS = Object.freeze([
  Object.freeze({ value: 0.75, label: '75%' }),
  Object.freeze({ value: 1, label: '100%' }),
  Object.freeze({ value: 1.25, label: '125%' }),
  Object.freeze({ value: 1.5, label: '150%' })
]);

export function createPresenterOverlay({
  overlayEl,
  onJump,
  onForcePass,
  onResetStage,
  onScaleChange,
  onTogglePause,
  onClearAds,
  onSkipPart,
  isEscapeBlocked
} = {}) {
  let destroyed = false;
  let visible = false;
  let currentScale = 1;
  let spaceActive = false;

  if (overlayEl) {
    overlayEl.hidden = true;
    overlayEl.innerHTML = `
      <div class="presenter-panel" role="dialog" aria-label="Presenter & Debug Controls" tabindex="-1" hidden>
        <header class="presenter-header">
          <div class="presenter-title-group">
            <h2 class="presenter-title">Presenter &amp; Debug Controls</h2>
            <span class="presenter-shortcut-hint">Ctrl+Shift+D</span>
          </div>
          <button type="button" class="presenter-close-btn" data-action="close-overlay">×</button>
        </header>

        <div class="presenter-section">
          <span class="demo-label">Stage Jumper</span>
          <div class="demo-group" data-el="jumper-group">
            ${JUMPER_ITEMS.map(
              (item) => `
                <button type="button" class="demo-pill" data-jump="${item.target}">${item.label}</button>
              `
            ).join('')}
          </div>
        </div>

        <div class="presenter-section">
          <span class="demo-label">Stage Controls</span>
          <div class="demo-group">
            <button type="button" class="demo-pill" data-action="force-pass">Force Pass</button>
            <button type="button" class="demo-pill" data-action="reset-stage">Reset Stage</button>
          </div>
        </div>

        <div class="presenter-section">
          <span class="demo-label">Scale</span>
          <div class="demo-group" data-el="scale-group">
            ${SCALE_ITEMS.map(
              (item) => `
                <button
                  type="button"
                  class="demo-pill"
                  data-scale="${item.value}"
                  aria-pressed="${item.value === 1 ? 'true' : 'false'}"
                >${item.label}</button>
              `
            ).join('')}
          </div>
        </div>

        <div class="presenter-section" data-el="stage-tools-section">
          <span class="demo-label">Stage-Specific Tools</span>
          <div class="presenter-tools-stack">
            <div class="demo-group" data-tool-stage="stage2-reverse-iq" hidden>
              <button type="button" class="demo-pill" data-action="toggle-pause" aria-pressed="false">
                Pause Timer
              </button>
            </div>
            <div class="demo-group" data-tool-stage="stage4-fake-x-boss" hidden>
              <button type="button" class="demo-pill" data-action="clear-ads">Clear Ads</button>
            </div>
            <div class="demo-group" data-tool-stage="stage5-manussosi" hidden>
              <button type="button" class="demo-pill" data-action="skip-part">Skip Part</button>
              <span id="demo-space-badge" class="space-badge" data-active="false">Spacebar: Hold to Simulate</span>
            </div>
          </div>
        </div>

        <div class="presenter-section">
          <span class="demo-label">Diagnostics</span>
          <pre class="presenter-diagnostics tabular-nums" data-el="diagnostics">view: entry | stage: - | CAPs: 0 | time: 00:00</pre>
        </div>
      </div>
    `;
  }

  const panelEl = overlayEl?.querySelector('[role="dialog"]') ?? null;
  const closeBtn = overlayEl?.querySelector('[data-action="close-overlay"]') ?? null;
  const jumperBtns = Array.from(overlayEl?.querySelectorAll('[data-jump]') ?? []);
  const forcePassBtn = overlayEl?.querySelector('[data-action="force-pass"]') ?? null;
  const resetStageBtn = overlayEl?.querySelector('[data-action="reset-stage"]') ?? null;
  const scaleBtns = Array.from(overlayEl?.querySelectorAll('[data-scale]') ?? []);
  const stage2ToolEl = overlayEl?.querySelector('[data-tool-stage="stage2-reverse-iq"]') ?? null;
  const pauseBtn = overlayEl?.querySelector('[data-action="toggle-pause"]') ?? null;
  const stage4ToolEl = overlayEl?.querySelector('[data-tool-stage="stage4-fake-x-boss"]') ?? null;
  const clearAdsBtn = overlayEl?.querySelector('[data-action="clear-ads"]') ?? null;
  const stage5ToolEl = overlayEl?.querySelector('[data-tool-stage="stage5-manussosi"]') ?? null;
  const skipPartBtn = overlayEl?.querySelector('[data-action="skip-part"]') ?? null;
  const spaceBadgeEl = overlayEl?.querySelector('#demo-space-badge') ?? null;
  const diagnosticsEl = overlayEl?.querySelector('[data-el="diagnostics"]') ?? null;

  function setVisible(nextVisible) {
    if (destroyed) return;
    const target = Boolean(nextVisible);
    visible = target;
    if (overlayEl) {
      overlayEl.hidden = !target;
    }
    if (panelEl) {
      panelEl.hidden = !target;
    }
  }

  function toggle() {
    setVisible(!visible);
    return visible;
  }

  function setScale(scale) {
    const parsed = Number(scale);
    if (!Number.isFinite(parsed) || parsed <= 0) return;
    currentScale = parsed;
    for (const btn of scaleBtns) {
      const btnScale = Number(btn.dataset.scale);
      btn.setAttribute('aria-pressed', Math.abs(btnScale - currentScale) < 0.001 ? 'true' : 'false');
    }
  }

  function setSpaceActive(active) {
    spaceActive = Boolean(active);
    if (!spaceBadgeEl) return;
    spaceBadgeEl.dataset.active = spaceActive ? 'true' : 'false';
    spaceBadgeEl.textContent = spaceActive
      ? 'Spacebar: Simulating Wai + Chant'
      : 'Spacebar: Hold to Simulate';
  }

  function updateDiagnostics(snapshot = {}) {
    if (destroyed) return;
    const view = snapshot.view ?? 'entry';
    const stageId = snapshot.stageId ?? null;
    const totalCaps = Number.isFinite(snapshot.totalCaps) ? snapshot.totalCaps : 0;
    const formattedTime =
      typeof snapshot.formattedTime === 'string' && snapshot.formattedTime
        ? snapshot.formattedTime
        : formatDurationMmSs(snapshot.totalTimeMs ?? snapshot.elapsedMs ?? 0);

    for (const btn of jumperBtns) {
      const jumpTarget = btn.dataset.jump;
      const isCurrent =
        (view === 'entry' && jumpTarget === 'entry') ||
        (view === 'victory' && jumpTarget === 'victory') ||
        (view !== 'entry' && view !== 'victory' && stageId && jumpTarget === stageId);
      btn.setAttribute('aria-pressed', isCurrent ? 'true' : 'false');
    }

    if (Number.isFinite(Number(snapshot.demoScale))) {
      setScale(Number(snapshot.demoScale));
    }

    const isStageActive = view === 'stage';
    if (stage2ToolEl) {
      stage2ToolEl.hidden = !(isStageActive && stageId === 'stage2-reverse-iq');
    }
    if (pauseBtn && snapshot.stageState && 'manualPaused' in snapshot.stageState) {
      pauseBtn.setAttribute('aria-pressed', snapshot.stageState.manualPaused ? 'true' : 'false');
    }
    if (stage4ToolEl) {
      stage4ToolEl.hidden = !(isStageActive && stageId === 'stage4-fake-x-boss');
    }
    if (stage5ToolEl) {
      stage5ToolEl.hidden = !(isStageActive && stageId === 'stage5-manussosi');
    }

    if (diagnosticsEl) {
      const parts = [
        `view: ${view}`,
        `stageId: ${stageId ?? '-'}`,
        `totalCaps: ${totalCaps}`,
        `time: ${formattedTime}`
      ];
      if (stageId === 'stage5-manussosi' && snapshot.antiCheatState) {
        const ac = snapshot.antiCheatState;
        const partText = ac.completed
          ? '3 (done)'
          : String(Math.min(3, (ac.partIndex ?? 0) + 1));
        parts.push(
          `part: ${partText}`,
          `rep: ${(ac.repIndex ?? 0) + 1}`,
          `warning: ${ac.warningCode ?? 'NONE'}`
        );
      }
      diagnosticsEl.textContent = parts.join(' | ');
    }
  }

  function onOverlayClick(e) {
    if (destroyed) return;

    if (e.target === overlayEl) {
      setVisible(false);
      return;
    }

    const actionEl = e.target?.closest?.('[data-action], [data-jump], [data-scale]');
    if (!actionEl || !overlayEl?.contains(actionEl)) return;

    if (actionEl.dataset.jump) {
      onJump?.(actionEl.dataset.jump);
      return;
    }

    if (actionEl.dataset.scale) {
      const scaleVal = Number(actionEl.dataset.scale);
      setScale(scaleVal);
      onScaleChange?.(scaleVal);
      return;
    }

    const action = actionEl.dataset.action;
    if (action === 'close-overlay') {
      setVisible(false);
    } else if (action === 'force-pass') {
      onForcePass?.();
    } else if (action === 'reset-stage') {
      onResetStage?.();
    } else if (action === 'toggle-pause') {
      onTogglePause?.();
    } else if (action === 'clear-ads') {
      onClearAds?.();
    } else if (action === 'skip-part') {
      onSkipPart?.();
    }
  }

  function onKeyDown(e) {
    if (destroyed) return;
    const isToggleShortcut =
      (e.ctrlKey || e.metaKey) &&
      e.shiftKey &&
      (e.code === 'KeyD' || (typeof e.key === 'string' && e.key.toLowerCase() === 'd'));

    if (isToggleShortcut) {
      e.preventDefault();
      if (!e.repeat) {
        toggle();
      }
      return;
    }

    if (e.key === 'Escape' && visible) {
      if (e.defaultPrevented || isEscapeBlocked?.()) return;
      e.preventDefault();
      setVisible(false);
    }
  }

  overlayEl?.addEventListener('click', onOverlayClick);
  window.addEventListener('keydown', onKeyDown);

  return {
    isVisible: () => visible,
    setVisible,
    toggle,
    setScale,
    setSpaceActive,
    updateDiagnostics,
    destroy() {
      destroyed = true;
      visible = false;
      overlayEl?.removeEventListener('click', onOverlayClick);
      window.removeEventListener('keydown', onKeyDown);
      if (overlayEl) {
        overlayEl.hidden = true;
        overlayEl.replaceChildren();
      }
      void closeBtn;
      void forcePassBtn;
      void resetStageBtn;
      void clearAdsBtn;
      void skipPartBtn;
    }
  };
}
