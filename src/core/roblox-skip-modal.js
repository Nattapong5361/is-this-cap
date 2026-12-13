const ROAST_MESSAGES = Object.freeze({
  first: 'CAP! 🧢 แหกตาดูยอดเงินด้วย! มีอยู่ 0 R$ (จน) ยังสะเออะจะกดซื้อ 99,999 R$ อีก กลับไปเล่นเองเลย!',
  repeated: 'CAP! 🧢 จนแล้วยังขี้เกียจอีก! Pay-to-Win ใช้กับที่นี่ไม่ได้โว้ย!'
});

function getRoastForAttempt(attempts) {
  return attempts <= 1 ? ROAST_MESSAGES.first : ROAST_MESSAGES.repeated;
}

export function createRobloxSkipModal({
  mountEl,
  roastBannerEl,
  gameState,
  audio,
  onOpenChange
} = {}) {
  let destroyed = false;
  let openState = false;
  let backdropEl = null;
  let dialogEl = null;
  let buyBtn = null;
  let cancelBtn = null;
  let previousFocusEl = null;

  function ensureRendered() {
    if (!mountEl || backdropEl) return;

    mountEl.innerHTML = `
      <div class="roblox-modal-backdrop" data-el="roblox-backdrop" hidden>
        <div
          class="roblox-modal"
          role="dialog"
          aria-modal="true"
          aria-labelledby="roblox-modal-title"
          tabindex="-1"
          hidden
        >
          <div class="roblox-modal-topbar">
            <span class="roblox-modal-brand">Developer Product</span>
            <span class="roblox-balance">ยอดเงินของคุณ: 0 R$ (จน)</span>
          </div>
          <h2 id="roblox-modal-title" class="roblox-modal-heading">
            ซื้อบัตรผ่านด่านอัตโนมัติ (Skip Stage Gamepass)
          </h2>
          <div class="roblox-item-row">
            <div class="roblox-item-icon" aria-hidden="true">
              <span class="roblox-icon-cap">🧢</span>
              <span class="roblox-icon-tag">VIP SKIP</span>
            </div>
            <div class="roblox-item-info">
              <p class="roblox-item-desc">
                ขี้เกียจคิดเองใช่ไหม? จ่ายเงินเพื่อข้ามด่านนี้ไปเลยแบบตัวตึง Pay-to-Win!
              </p>
              <div class="roblox-price-row">
                <span class="roblox-price-label">ราคา:</span>
                <strong class="roblox-price">99,999 R$</strong>
              </div>
            </div>
          </div>
          <div class="roblox-modal-actions">
            <button type="button" class="roblox-btn roblox-btn-buy" data-action="roblox-buy">
              ซื้อเลย (99,999 R$)
            </button>
            <button type="button" class="roblox-btn roblox-btn-cancel" data-action="roblox-cancel">
              ยกเลิก (Cancel)
            </button>
          </div>
        </div>
      </div>
    `;

    backdropEl = mountEl.querySelector('[data-el="roblox-backdrop"]');
    dialogEl = mountEl.querySelector('[role="dialog"]');
    buyBtn = mountEl.querySelector('[data-action="roblox-buy"]');
    cancelBtn = mountEl.querySelector('[data-action="roblox-cancel"]');

    backdropEl?.addEventListener('click', onBackdropClick);
    buyBtn?.addEventListener('click', onBuyClick);
    cancelBtn?.addEventListener('click', onCancelClick);
  }

  function showRoast(msg) {
    if (!roastBannerEl) return;
    const text = msg == null ? '' : String(msg);
    if (!text) {
      clearRoast();
      return;
    }
    roastBannerEl.setAttribute('role', 'status');
    roastBannerEl.dataset.variant = 'cap';
    roastBannerEl.textContent = text;
    roastBannerEl.hidden = false;
  }

  function clearRoast() {
    if (!roastBannerEl) return;
    roastBannerEl.hidden = true;
    roastBannerEl.dataset.variant = 'none';
    roastBannerEl.textContent = '';
  }

  function setModalVisible(nextOpen, { restoreFocus = false } = {}) {
    if (destroyed) return;
    ensureRendered();
    if (openState === nextOpen) return;
    openState = nextOpen;

    if (backdropEl) backdropEl.hidden = !nextOpen;
    if (dialogEl) dialogEl.hidden = !nextOpen;

    if (nextOpen) {
      previousFocusEl = document.activeElement;
      buyBtn?.focus?.();
    } else if (restoreFocus && previousFocusEl && typeof previousFocusEl.focus === 'function') {
      if (document.contains(previousFocusEl)) {
        previousFocusEl.focus();
      }
      previousFocusEl = null;
    }

    onOpenChange?.(openState);
  }

  function open() {
    setModalVisible(true);
  }

  function close() {
    setModalVisible(false, { restoreFocus: true });
  }

  function onBuyClick(e) {
    e.currentTarget?.blur?.();
    if (destroyed) return;
    const snap = gameState?.recordSkipAttempt?.() ?? { skipAttempts: 1 };
    const roast = getRoastForAttempt(snap.skipAttempts ?? 1);
    setModalVisible(false, { restoreFocus: true });
    showRoast(roast);
    audio?.speakRoast?.(roast, { mode: 'normal' });
  }

  function onCancelClick(e) {
    e.currentTarget?.blur?.();
    close();
  }

  function onBackdropClick(e) {
    if (e.target === backdropEl) {
      close();
    }
  }

  function onKeyDown(e) {
    if (destroyed || !openState) return;
    if (e.key === 'Escape') {
      e.preventDefault();
      e.stopImmediatePropagation?.();
      close();
    }
  }

  ensureRendered();
  window.addEventListener('keydown', onKeyDown, true);

  return {
    open,
    close,
    isOpen: () => openState,
    clearRoast,
    showRoast,
    destroy() {
      destroyed = true;
      openState = false;
      window.removeEventListener('keydown', onKeyDown, true);
      backdropEl?.removeEventListener('click', onBackdropClick);
      buyBtn?.removeEventListener('click', onBuyClick);
      cancelBtn?.removeEventListener('click', onCancelClick);
      if (mountEl) {
        mountEl.replaceChildren();
      }
      backdropEl = null;
      dialogEl = null;
      buyBtn = null;
      cancelBtn = null;
      previousFocusEl = null;
    }
  };
}
