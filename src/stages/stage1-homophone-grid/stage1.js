import {
  STAGE1_TILE_POOL,
  createInitialStage1State,
  evaluateStage1Selection,
  refreshTiles,
  toggleTile
} from './logic.js';

function escapeHtml(text) {
  return String(text)
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;');
}

export function createStage1HomophoneGrid() {
  return {
    id: 'stage1-homophone-grid',
    title: 'Thai Homophone Grid — รด',
    stageNumber: 1,

    mount(container, ctx = {}) {
      let destroyed = false;
      let state = createInitialStage1State(STAGE1_TILE_POOL);

      container.innerHTML = `
        <section class="stage-card stage-card--homophone" aria-label="ด่านที่ 1 Thai Homophone Grid">
          <header class="stage1-blue-header">
            <span class="stage-pill stage1-pill">ด่านที่ 1 / 5</span>
            <h1 class="stage1-instruction">เลือกช่องทั้งหมดที่เป็นคำว่า "รด" (การเอาน้ำเทราด / รดน้ำ)</h1>
          </header>

          <div class="homophone-grid" data-el="tile-grid" role="group" aria-label="ตัวเลือกคำภาษาไทย 3x3"></div>

          <div class="warning-banner" data-el="stage-banner" data-variant="none" role="status" aria-live="polite" hidden></div>

          <footer class="stage-footer-bar stage1-toolbar">
            <div class="stage1-toolbar-left">
              <button type="button" class="btn btn-secondary" data-action="refresh">Refresh 🔄</button>
              <button type="button" class="btn btn-ghost" data-action="open-skip-modal">ข้ามด่านนี้ (Skip ⏭️)</button>
            </div>
            <button type="button" class="btn btn-primary" data-action="verify">ยืนยัน (VERIFY)</button>
          </footer>
        </section>
      `;

      const gridEl = container.querySelector('[data-el="tile-grid"]');
      const bannerEl = container.querySelector('[data-el="stage-banner"]');
      const refreshBtn = container.querySelector('[data-action="refresh"]');
      const skipBtn = container.querySelector('[data-action="open-skip-modal"]');
      const verifyBtn = container.querySelector('[data-action="verify"]');

      function renderTiles() {
        const selectedSet = new Set(state.selectedIds);
        gridEl.innerHTML = state.tiles
          .map((tile) => {
            const isSelected = selectedSet.has(tile.id);
            return `
              <button
                type="button"
                class="homophone-tile"
                data-tile-id="${escapeHtml(tile.id)}"
                aria-pressed="${isSelected ? 'true' : 'false'}"
              >
                <span class="homophone-tile-icon" aria-hidden="true">${escapeHtml(tile.icon)}</span>
                <span class="homophone-tile-word">${escapeHtml(tile.word)}</span>
                <span class="homophone-tile-label">${escapeHtml(tile.label)}</span>
              </button>
            `;
          })
          .join('');
      }

      function renderBanner() {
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

      function renderSelectionOnly() {
        const selectedSet = new Set(state.selectedIds);
        const tileBtns = gridEl.querySelectorAll('.homophone-tile');
        for (const btn of tileBtns) {
          const id = btn.dataset.tileId;
          btn.setAttribute('aria-pressed', selectedSet.has(id) ? 'true' : 'false');
        }
      }

      function renderAll() {
        if (destroyed) return;
        renderTiles();
        renderBanner();
      }

      function completeWithWin(message) {
        if (destroyed || state.completed) return;
        state = {
          ...state,
          completed: true,
          feedback: message,
          isError: false
        };
        renderBanner();
        ctx.onStageComplete?.({
          stageId: 'stage1-homophone-grid',
          certifiedLabel: 'CERTIFIED: NO CAP ✅',
          message
        });
      }

      function onGridClick(e) {
        if (destroyed || state.completed) return;
        const tileBtn = e.target?.closest?.('[data-tile-id]');
        if (!tileBtn || !gridEl.contains(tileBtn)) return;
        const tileId = tileBtn.dataset.tileId;
        state = toggleTile(state, tileId);
        renderSelectionOnly();
      }

      function onRefreshClick(e) {
        e.currentTarget?.blur?.();
        if (destroyed || state.completed) return;
        ctx.onClearRoast?.();
        state = refreshTiles(state);
        renderAll();
      }

      function onSkipClick(e) {
        e.currentTarget?.blur?.();
        if (destroyed) return;
        ctx.openSkipModal?.();
      }

      function onVerifyClick(e) {
        e.currentTarget?.blur?.();
        if (destroyed || state.completed) return;
        ctx.onClearRoast?.();
        const res = evaluateStage1Selection(state.tiles, state.selectedIds);
        if (res.passed) {
          completeWithWin(res.message);
          return;
        }
        state = {
          ...state,
          feedback: res.message,
          isError: true
        };
        ctx.onCap?.(res.reason);
        renderBanner();
      }

      function reset() {
        if (destroyed) return;
        ctx.onClearRoast?.();
        state = createInitialStage1State(STAGE1_TILE_POOL);
        renderAll();
      }

      function destroy() {
        destroyed = true;
        gridEl.removeEventListener('click', onGridClick);
        refreshBtn.removeEventListener('click', onRefreshClick);
        skipBtn.removeEventListener('click', onSkipClick);
        verifyBtn.removeEventListener('click', onVerifyClick);
      }

      gridEl.addEventListener('click', onGridClick);
      refreshBtn.addEventListener('click', onRefreshClick);
      skipBtn.addEventListener('click', onSkipClick);
      verifyBtn.addEventListener('click', onVerifyClick);

      renderAll();

      return {
        reset,
        destroy,
        demoActions: {
          forcePass: () => {
            if (destroyed || state.completed) return;
            ctx.onClearRoast?.();
            const targetIds = state.tiles.filter((tile) => tile.isTarget).map((tile) => tile.id);
            state = {
              ...state,
              selectedIds: targetIds
            };
            renderSelectionOnly();
            const res = evaluateStage1Selection(state.tiles, state.selectedIds);
            completeWithWin(res.message);
          }
        },
        testActions: {
          getState: () => ({
            ...state,
            tiles: state.tiles.map((tile) => ({ ...tile })),
            selectedIds: [...state.selectedIds]
          })
        }
      };
    }
  };
}
