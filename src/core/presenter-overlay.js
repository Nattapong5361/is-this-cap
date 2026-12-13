import { formatDurationMmSs } from './game-state.js';

const JUMPER_ITEMS = Object.freeze([
  Object.freeze({ target: 'entry', label: 'Start' }),
  Object.freeze({ target: 'stage2-human-alarm', label: '1: ปลุก' }),
  Object.freeze({ target: 'stage1-reverse-iq', label: '2: แคล' }),
  Object.freeze({ target: 'stage3-fake-x-boss', label: '3: เว็บเถื่อน' }),
  Object.freeze({ target: 'stage4-manussosi', label: '4: มนุสฺโสสิ' }),
  Object.freeze({ target: 'victory', label: 'Win' })
]);

const SCALE_ITEMS = Object.freeze([
  Object.freeze({ value: 0.75, label: '75%' }),
  Object.freeze({ value: 1, label: '100%' }),
  Object.freeze({ value: 1.25, label: '125%' }),
  Object.freeze({ value: 1.5, label: '150%' })
]);

const CORNER_ZONE_PX = 88;
const CORNER_TAP_COUNT = 5;
const CORNER_TAP_WINDOW_MS = 2000;
const INTERACTIVE_TARGET_SELECTOR =
  'button, input, textarea, select, a, [role="button"], [role="switch"]';

function isElementOpen(selector) {
  return typeof document !== 'undefined' && Boolean(document.querySelector(`${selector}:not([hidden])`));
}

export function createPresenterOverlay({
  overlayEl,
  onJump,
  onForcePass,
  onResetStage,
  onResetAll,
  onShowAudienceQr,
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
  let cornerTapTimes = [];

  if (overlayEl) {
    overlayEl.hidden = true;
    overlayEl.innerHTML = `
      <div class="presenter-panel" role="dialog" aria-label="Presenter & Debug Controls" tabindex="-1" hidden>
        <header class="presenter-header">
          <div class="presenter-title-group">
            <h2 class="presenter-title">Presenter &amp; Debug Controls</h2>
            <span class="presenter-shortcut-hint">Ctrl+Shift+D</span>
          </div>
          <button type="button" class="presenter-close-btn" data-action="close-overlay" aria-label="Close">×</button>
        </header>

        <div class="presenter-section">
          <span class="demo-label">Audience Mode</span>
          <div class="demo-group">
            <button type="button" class="demo-pill presenter-qr-btn" data-action="show-audience-qr">
              📱 เปิด QR Code ให้คนในงานเล่น (Show Audience QR)
            </button>
          </div>
        </div>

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
          <span class="demo-label">Stage &amp; Run Controls</span>
          <div class="demo-group">
            <button type="button" class="demo-pill" data-action="force-pass">Force Pass</button>
            <button type="button" class="demo-pill" data-action="reset-stage">Reset Stage</button>
            <button type="button" class="demo-pill" data-action="reset-all">Reset All</button>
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
            <div class="demo-group" data-tool-stage="stage1-reverse-iq" hidden>
              <button type="button" class="demo-pill" data-action="toggle-pause" aria-pressed="false">
                Pause Timer
              </button>
            </div>
            <div class="demo-group" data-tool-stage="stage3-fake-x-boss" hidden>
              <button type="button" class="demo-pill" data-action="clear-ads">Clear Ads</button>
            </div>
            <div class="demo-group" data-tool-stage="stage4-manussosi" hidden>
              <button type="button" class="demo-pill" data-action="skip-part">Skip Part</button>
              <span id="demo-space-badge" class="space-badge" data-active="false">Spacebar: Hold to Simulate</span>
            </div>
          </div>
        </div>

        <div class="presenter-section">
          <span class="demo-label">Diagnostics</span>
          <pre class="presenter-diagnostics tabular-nums" data-el="diagnostics">view: entry | stageId: - | totalCaps: 0 | time: 00:00</pre>
        </div>
      </div>
    `;
  }

  const panelEl = overlayEl?.querySelector('[role="dialog"]') ?? null;
  const jumperBtns = Array.from(overlayEl?.querySelectorAll('[data-jump]') ?? []);
  const scaleBtns = Array.from(overlayEl?.querySelectorAll('[data-scale]') ?? []);
  const stage1ToolEl = overlayEl?.querySelector('[data-tool-stage="stage1-reverse-iq"]') ?? null;
  const pauseBtn = overlayEl?.querySelector('[data-action="toggle-pause"]') ?? null;
  const stage3ToolEl = overlayEl?.querySelector('[data-tool-stage="stage3-fake-x-boss"]') ?? null;
  const stage4ToolEl = overlayEl?.querySelector('[data-tool-stage="stage4-manussosi"]') ?? null;
  const spaceBadgeEl = overlayEl?.querySelector('#demo-space-badge') ?? null;
  const diagnosticsEl = overlayEl?.querySelector('[data-el="diagnostics"]') ?? null;

  function setVisible(nextVisible) {
    if (destroyed) return;
    const target = Boolean(nextVisible);
    visible = target;
    cornerTapTimes = [];
    if (overlayEl) overlayEl.hidden = !target;
    if (panelEl) panelEl.hidden = !target;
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
    if (stage1ToolEl) {
      stage1ToolEl.hidden = !(isStageActive && stageId === 'stage1-reverse-iq');
    }
    if (pauseBtn && snapshot.stageState && 'manualPaused' in snapshot.stageState) {
      pauseBtn.setAttribute('aria-pressed', snapshot.stageState.manualPaused ? 'true' : 'false');
    }
    if (stage3ToolEl) {
      stage3ToolEl.hidden = !(isStageActive && stageId === 'stage3-fake-x-boss');
    }
    if (stage4ToolEl) {
      stage4ToolEl.hidden = !(isStageActive && stageId === 'stage4-manussosi');
    }

    if (diagnosticsEl) {
      const parts = [
        `view: ${view}`,
        `stageId: ${stageId ?? '-'}`,
        `totalCaps: ${totalCaps}`,
        `time: ${formattedTime}`
      ];
      if (stageId === 'stage4-manussosi' && snapshot.antiCheatState) {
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
    } else if (action === 'show-audience-qr') {
      onShowAudienceQr?.();
    } else if (action === 'force-pass') {
      onForcePass?.();
    } else if (action === 'reset-stage') {
      onResetStage?.();
    } else if (action === 'reset-all') {
      onResetAll?.();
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

  function onWindowPointerDown(e) {
    if (destroyed) return;
    if (visible || isElementOpen('#presenter-overlay') || isElementOpen('#audience-qr-modal') || isElementOpen('.roblox-modal')) {
      return;
    }
    if (e.pointerType === 'mouse' && e.button !== 0) return;
    if (e.target?.closest?.(INTERACTIVE_TARGET_SELECTOR)) return;
    if (
      e.clientX < window.innerWidth - CORNER_ZONE_PX ||
      e.clientY < window.innerHeight - CORNER_ZONE_PX
    ) {
      return;
    }

    const now = performance.now();
    cornerTapTimes = cornerTapTimes.filter((t) => now - t <= CORNER_TAP_WINDOW_MS);
    cornerTapTimes.push(now);
    if (cornerTapTimes.length >= CORNER_TAP_COUNT) {
      cornerTapTimes = [];
      setVisible(true);
    }
  }

  overlayEl?.addEventListener('click', onOverlayClick);
  window.addEventListener('keydown', onKeyDown);
  window.addEventListener('pointerdown', onWindowPointerDown);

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
      cornerTapTimes = [];
      overlayEl?.removeEventListener('click', onOverlayClick);
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('pointerdown', onWindowPointerDown);
      if (overlayEl) {
        overlayEl.hidden = true;
        overlayEl.replaceChildren();
      }
    }
  };
}
