import {
  STAGE3_HINT_MESSAGE,
  clampPopupPosition,
  clearAllAds,
  closeAdById,
  createStage3State,
  shouldShowStage3Hint,
  stepStage3Timer,
  triggerFakeCta,
  triggerFakeX,
  triggerGiveUpCap
} from './logic.js';

const STAGE3_WIN_MESSAGE =
  'สายตาเหยี่ยวมาก! หลบ X ปลอม ลากโฆษณาเว็บเถื่อนทิ้งได้แบบมือโปร พร้อมเจอบอสใหญ่หรือยัง?';

function escapeHtml(text) {
  return String(text)
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;');
}

export function createStage3FakeXBoss() {
  return {
    id: 'stage3-fake-x-boss',
    title: 'Final Boss Pre-Check: Pop-up Survival Verification',
    stageNumber: 3,

    mount(container, ctx = {}) {
      let destroyed = false;
      let state = createStage3State();
      let virtualClockActive = false;
      let rafId = null;
      let prevRafNowMs = performance.now();
      let topZ = 10;
      const positionsMap = new Map();
      const cardElsMap = new Map();
      let dragState = null;

      container.innerHTML = `
        <section class="stage-card stage-card--fake-x" aria-label="ด่านที่ 3 Final Boss Pre-Check: Pop-up Survival Verification">
          <header class="stage-header">
            <div class="stage-title-group">
              <span class="stage-pill">ด่านที่ 3 / 4</span>
              <h1 class="stage-title">Final Boss Pre-Check: Pop-up Survival Verification</h1>
              <p class="stage-subtitle">กดปุ่ม VERIFY ด้านล่างเพื่อยืนยันว่าคุณเป็นมนุษย์</p>
            </div>
            <div class="scam-counter" data-el="scam-counter">
              โดนหลอกกดโฆษณาไปแล้ว: <strong class="tabular-nums" data-el="scam-count">0</strong> ครั้ง
            </div>
          </header>

          <div class="warning-banner" data-el="warning-banner" data-variant="none" role="status" aria-live="polite" hidden></div>

          <p class="stage-last-resort-hint" data-el="escalation-hint" hidden></p>

          <div class="boss-arena" data-el="boss-arena">
            <button type="button" class="btn btn-primary boss-verify-btn" data-action="boss-verify">
              VERIFY (กดเพื่อผ่านด่าน)
            </button>
          </div>

          <footer class="stage-footer-bar">
            <button type="button" class="stage1-giveup-link" data-action="give-up">ยอมแพ้ / ทำไม่ได้</button>
            <button type="button" class="btn btn-ghost" data-action="open-skip-modal">ข้ามด่านนี้ (Skip ⏭️)</button>
          </footer>
        </section>
      `;

      const scamCountEl = container.querySelector('[data-el="scam-count"]');
      const warningBannerEl = container.querySelector('[data-el="warning-banner"]');
      const escalationHintEl = container.querySelector('[data-el="escalation-hint"]');
      const arenaEl = container.querySelector('[data-el="boss-arena"]');
      const verifyBtn = container.querySelector('[data-action="boss-verify"]');
      const giveUpBtn = container.querySelector('[data-action="give-up"]');
      const skipBtn = container.querySelector('[data-action="open-skip-modal"]');

      function getArenaScale() {
        const offsetW = arenaEl.offsetWidth;
        if (!offsetW) return 1;
        const rectW = arenaEl.getBoundingClientRect().width;
        const ratio = rectW / offsetW;
        return Number.isFinite(ratio) && ratio > 0 ? ratio : 1;
      }

      function computeInitialAdPosition(ad, cardEl) {
        const arenaW = arenaEl.offsetWidth || 640;
        const arenaH = arenaEl.offsetHeight || 440;
        const adW = cardEl.offsetWidth || Math.min(310, Math.max(220, arenaW - 24));
        const adH = cardEl.offsetHeight || 200;

        const baseCenterX = (arenaW - adW) / 2;
        const baseCenterY = (arenaH - adH) / 2;
        const idx = ad.offsetIndex ?? 0;

        let dx = 0;
        let dy = 0;
        if (idx < 3) {
          dx = (idx - 1) * 16;
          dy = (idx - 1) * 14;
        } else {
          dx = ((idx % 5) - 2) * 26;
          dy = ((Math.floor(idx / 2) % 3) - 1) * 22;
        }

        return clampPopupPosition({
          x: baseCenterX + dx,
          y: baseCenterY + dy,
          width: adW,
          height: adH,
          arenaWidth: arenaW,
          arenaHeight: arenaH,
          minVisiblePx: 56
        });
      }

      function createAdCardElement(ad) {
        const cardEl = document.createElement('article');
        cardEl.className = 'fake-ad-card';
        cardEl.dataset.adId = ad.id;
        cardEl.dataset.template = ad.templateId;
        cardEl.style.touchAction = 'none';

        const ctaButtonsHtml = Array.from({ length: ad.ctaCount || 1 }, () => `
          <button type="button" class="fake-ad-cta" data-ad-action="fake-cta">${escapeHtml(ad.ctaText)}</button>
        `).join('');

        cardEl.innerHTML = `
          <div class="fake-ad-header">
            <span class="fake-ad-title">${escapeHtml(ad.title)}</span>
            <button type="button" class="fake-ad-x" data-ad-action="fake-x" aria-label="ปิดโฆษณาปลอม">X</button>
          </div>
          <p class="fake-ad-body">${escapeHtml(ad.body)}</p>
          <div class="fake-ad-ctas">
            ${ctaButtonsHtml}
          </div>
          <div class="fake-ad-footer">
            <button type="button" class="fake-ad-real-close" data-ad-action="real-close" data-hint-active="false">ปิดหน้าต่างนี้ (x)</button>
          </div>
        `;

        return cardEl;
      }

      function render() {
        if (destroyed) return;

        scamCountEl.textContent = String(state.scamCount);

        const showHint = !state.completed && shouldShowStage3Hint(state);
        escalationHintEl.hidden = !showHint;
        escalationHintEl.textContent = showHint ? STAGE3_HINT_MESSAGE : '';

        if (state.lastMessage) {
          warningBannerEl.hidden = false;
          warningBannerEl.dataset.variant = state.isError ? 'cap' : 'nudge';
          warningBannerEl.textContent = state.lastMessage;
        } else {
          warningBannerEl.hidden = true;
          warningBannerEl.dataset.variant = 'none';
          warningBannerEl.textContent = '';
        }

        const activeIds = new Set(state.activeAds.map((ad) => ad.id));

        for (const [adId, cardEl] of cardElsMap.entries()) {
          if (!activeIds.has(adId)) {
            cardEl.remove();
            cardElsMap.delete(adId);
            positionsMap.delete(adId);
          }
        }

        for (const ad of state.activeAds) {
          let cardEl = cardElsMap.get(ad.id);
          if (!cardEl) {
            cardEl = createAdCardElement(ad);
            topZ += 1;
            cardEl.style.zIndex = String(topZ);
            arenaEl.appendChild(cardEl);
            cardElsMap.set(ad.id, cardEl);

            const pos = positionsMap.get(ad.id) ?? computeInitialAdPosition(ad, cardEl);
            positionsMap.set(ad.id, pos);
            cardEl.style.left = `${pos.x}px`;
            cardEl.style.top = `${pos.y}px`;
          } else {
            const pos = positionsMap.get(ad.id);
            if (pos) {
              cardEl.style.left = `${pos.x}px`;
              cardEl.style.top = `${pos.y}px`;
            }
          }

          const realCloseBtn = cardEl.querySelector('[data-ad-action="real-close"]');
          if (realCloseBtn) {
            realCloseBtn.dataset.hintActive = showHint ? 'true' : 'false';
          }
        }
      }

      function stopLoop() {
        if (rafId !== null) {
          cancelAnimationFrame(rafId);
          rafId = null;
        }
      }

      function completeStage() {
        if (destroyed || state.completed) return;
        stopLoop();
        dragState = null;
        state = {
          ...clearAllAds(state),
          consecutiveCaps: 0,
          completed: true,
          lastMessage: '',
          isError: false
        };
        positionsMap.clear();
        ctx.onClearRoast?.();
        render();
        ctx.onStageComplete?.({
          stageId: 'stage3-fake-x-boss',
          certifiedLabel: 'CERTIFIED: NO CAP ✅',
          message: STAGE3_WIN_MESSAGE
        });
      }

      function rafLoop(nowMs) {
        if (destroyed || state.completed || state.hasInitialSpawned) {
          rafId = null;
          return;
        }

        if (virtualClockActive) {
          prevRafNowMs = nowMs;
        } else {
          const dtMs = Math.min(250, Math.max(0, nowMs - prevRafNowMs));
          prevRafNowMs = nowMs;
          const result = stepStage3Timer(state, dtMs);
          state = result.state;
          if (result.spawned) {
            render();
          }
        }

        if (!destroyed && !state.completed && !state.hasInitialSpawned) {
          rafId = requestAnimationFrame(rafLoop);
        } else {
          rafId = null;
        }
      }

      function startLoop() {
        if (rafId !== null || destroyed || state.completed || state.hasInitialSpawned) return;
        prevRafNowMs = performance.now();
        rafId = requestAnimationFrame(rafLoop);
      }

      function onArenaPointerDown(e) {
        if (destroyed || state.completed) return;
        if (e.pointerType === 'mouse' && e.button !== 0) return;
        if (e.target?.closest?.('[data-ad-action]')) return;

        const cardEl = e.target?.closest?.('.fake-ad-card');
        if (!cardEl || !arenaEl.contains(cardEl)) return;

        const adId = cardEl.dataset.adId;
        const currentPos = positionsMap.get(adId) ?? {
          x: parseFloat(cardEl.style.left) || 0,
          y: parseFloat(cardEl.style.top) || 0
        };

        topZ += 1;
        cardEl.style.zIndex = String(topZ);
        cardEl.dataset.dragging = 'true';
        try {
          cardEl.setPointerCapture?.(e.pointerId);
        } catch {
          // Ignore pointer capture errors on synthetic events.
        }

        dragState = {
          adId,
          pointerId: e.pointerId,
          startClientX: e.clientX,
          startClientY: e.clientY,
          startX: currentPos.x,
          startY: currentPos.y,
          cardEl
        };
        e.preventDefault();
      }

      function onWindowPointerMove(e) {
        if (!dragState || e.pointerId !== dragState.pointerId || destroyed) return;

        const scale = getArenaScale();
        const dx = (e.clientX - dragState.startClientX) / scale;
        const dy = (e.clientY - dragState.startClientY) / scale;

        const arenaW = arenaEl.offsetWidth || 640;
        const arenaH = arenaEl.offsetHeight || 440;
        const adW = dragState.cardEl.offsetWidth || 300;
        const adH = dragState.cardEl.offsetHeight || 200;

        const clamped = clampPopupPosition({
          x: dragState.startX + dx,
          y: dragState.startY + dy,
          width: adW,
          height: adH,
          arenaWidth: arenaW,
          arenaHeight: arenaH,
          minVisiblePx: 56
        });

        positionsMap.set(dragState.adId, clamped);
        dragState.cardEl.style.left = `${clamped.x}px`;
        dragState.cardEl.style.top = `${clamped.y}px`;
      }

      function onWindowPointerUp(e) {
        if (!dragState || e.pointerId !== dragState.pointerId) return;
        dragState.cardEl.dataset.dragging = 'false';
        try {
          dragState.cardEl.releasePointerCapture?.(e.pointerId);
        } catch {
          // Ignore pointer release errors.
        }
        dragState = null;
      }

      function onArenaClick(e) {
        if (destroyed || state.completed) return;

        const actionEl = e.target?.closest?.('[data-ad-action]');
        if (actionEl && arenaEl.contains(actionEl)) {
          const action = actionEl.dataset.adAction;
          const cardEl = actionEl.closest('.fake-ad-card');
          const adId = cardEl?.dataset.adId;

          if (action === 'fake-x') {
            ctx.onClearRoast?.();
            const res = triggerFakeX(state);
            state = res.state;
            if (res.cap) {
              ctx.onCap?.('fake-x');
              ctx.audio?.speakRoast?.(res.message, { mode: 'normal' });
            }
            render();
            return;
          }

          if (action === 'fake-cta') {
            ctx.onClearRoast?.();
            const res = triggerFakeCta(state);
            state = res.state;
            if (res.cap) {
              ctx.onCap?.('fake-cta');
              ctx.audio?.speakRoast?.(res.message, { mode: 'normal' });
            }
            render();
            return;
          }

          if (action === 'real-close') {
            ctx.onClearRoast?.();
            if (adId) {
              state = closeAdById(state, adId);
            }
            render();
            return;
          }
        }

        const verifyTarget = e.target?.closest?.('[data-action="boss-verify"]');
        if (verifyTarget && verifyTarget === verifyBtn) {
          completeStage();
        }
      }

      function onSkipClick(e) {
        e.currentTarget?.blur?.();
        ctx.openSkipModal?.();
      }

      function onGiveUpClick(e) {
        e.currentTarget?.blur?.();
        if (destroyed || state.completed) return;
        ctx.onClearRoast?.();
        const res = triggerGiveUpCap(state);
        state = res.state;
        if (res.cap) {
          ctx.onCap?.('give-up-boss');
          ctx.audio?.speakRoast?.(res.message, { mode: 'normal' });
        }
        render();
      }

      function clearAdsAction() {
        if (destroyed || state.completed) return;
        state = clearAllAds(state);
        positionsMap.clear();
        render();
      }

      function advanceTimeMs(ms) {
        if (destroyed) return;
        virtualClockActive = true;
        let remaining = Math.max(0, Number(ms) || 0);
        if (remaining === 0) {
          render();
          return;
        }
        let anySpawned = false;
        while (remaining > 0 && !state.completed && !state.hasInitialSpawned) {
          const step = Math.min(250, remaining);
          const result = stepStage3Timer(state, step);
          state = result.state;
          if (result.spawned) {
            anySpawned = true;
          }
          remaining -= step;
        }
        if (anySpawned) {
          render();
        }
      }

      function reset() {
        if (destroyed) return;
        stopLoop();
        dragState = null;
        virtualClockActive = false;
        state = createStage3State();
        positionsMap.clear();
        topZ = 10;
        prevRafNowMs = performance.now();
        ctx.onClearRoast?.();
        render();
        startLoop();
      }

      function destroy() {
        destroyed = true;
        virtualClockActive = false;
        dragState = null;
        stopLoop();
        arenaEl.removeEventListener('pointerdown', onArenaPointerDown);
        arenaEl.removeEventListener('click', onArenaClick);
        giveUpBtn.removeEventListener('click', onGiveUpClick);
        skipBtn.removeEventListener('click', onSkipClick);
        window.removeEventListener('pointermove', onWindowPointerMove);
        window.removeEventListener('pointerup', onWindowPointerUp);
        window.removeEventListener('pointercancel', onWindowPointerUp);
      }

      arenaEl.addEventListener('pointerdown', onArenaPointerDown);
      arenaEl.addEventListener('click', onArenaClick);
      giveUpBtn.addEventListener('click', onGiveUpClick);
      skipBtn.addEventListener('click', onSkipClick);
      window.addEventListener('pointermove', onWindowPointerMove);
      window.addEventListener('pointerup', onWindowPointerUp);
      window.addEventListener('pointercancel', onWindowPointerUp);

      render();
      startLoop();

      return {
        reset,
        destroy,
        demoActions: {
          clearAds: clearAdsAction,
          forcePass: completeStage
        },
        testActions: {
          advanceTimeMs,
          getState: () => ({
            ...state,
            activeAdCount: state.activeAds.length,
            virtualClockActive,
            hintActive: shouldShowStage3Hint(state),
            positions: Object.fromEntries(positionsMap)
          })
        }
      };
    }
  };
}
