import {
  STAGE1_DURATION_MS,
  STAGE1_ESCALATION_HINT,
  createStage1State,
  evaluateStage1Answer,
  formatRemainingSeconds,
  shouldShowEscalationHint,
  stepStage1Timer
} from './logic.js';

function escapeHtml(text) {
  return String(text)
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;');
}

function isTextInputElement(el) {
  if (!el || !el.tagName) return false;
  const tag = el.tagName.toUpperCase();
  return tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT';
}

function renderKatex(latex, displayMode = false, fallbackText = latex) {
  const katex = typeof window !== 'undefined' ? window.katex : null;
  if (typeof katex?.renderToString === 'function') {
    return katex.renderToString(latex, {
      displayMode,
      throwOnError: false,
      strict: false
    });
  }
  const tag = displayMode ? 'div' : 'span';
  const cls = displayMode ? 'math-fallback math-fallback--block' : 'math-fallback';
  return `<${tag} class="${cls}">${escapeHtml(fallbackText)}</${tag}>`;
}

function buildMathProblemHtml() {
  const eq1 = renderKatex(
    String.raw`R_{\mu\nu} - \frac{1}{2} R g_{\mu\nu} + \Lambda g_{\mu\nu} = \frac{8\pi G}{c^4} \left[ \rho \left( \frac{\partial \mathbf{u}}{\partial t} + (\mathbf{u} \cdot \nabla) \mathbf{u} \right) + \nabla p - \mu \nabla^2 \mathbf{u} - \mathbf{f}_{\text{ลูกชิ้น}} \right]_{\mu\nu}`,
    true,
    'R_μν − (1/2) R g_μν + Λ g_μν = (8πG/c⁴)[ρ(∂u/∂t + (u·∇)u) + ∇p − μ∇²u − f_ลูกชิ้น]_μν'
  );
  const eq2 = renderKatex(
    String.raw`\Psi(\mathbf{x}, t) = \lim_{N \to \infty} \oint_{\gamma} \iiint_{\Omega} \frac{\Gamma(z)\zeta(s)e^{i\mathbf{k}\cdot\mathbf{x}}}{\det \begin{pmatrix} \frac{\partial^2 \phi}{\partial x^2} & \frac{\partial^2 \phi}{\partial x \partial y} & \nabla \times \mathbf{B} \\ \frac{\partial^2 \phi}{\partial y \partial x} & \frac{\partial^2 \phi}{\partial y^2} & -\frac{\partial \mathbf{E}}{\partial t} \\ \sum_{n=1}^{N} \frac{(-1)^n}{n^s} & \prod_{p \in \mathbb{P}} (1 - p^{-s})^{-1} & \hbar\omega_0 \end{pmatrix}} \, dV \, dz`,
    true,
    'Ψ(x,t) = lim_{N→∞} ∮_γ ∭_Ω [Γ(z)ζ(s)e^{ik·x} / det(M)] dV dz'
  );
  const eq3 = renderKatex(
    String.raw`\frac{\partial^{\alpha} \Phi}{\partial t^{\alpha}} + \sum_{k=0}^{\infty} \frac{(-1)^k}{(2k+1)!} \left[ \int_{-\infty}^{\infty} \int_{0}^{\pi} \int_{0}^{2\pi} \frac{\sin^{2k+1}(\theta)\cosh\!\left(\sqrt{r^2+z^2}\right)}{\sqrt[3]{\ln\!\left(\det(\mathbf{A}^T\mathbf{A} + \lambda \mathbf{I})\right) + \operatorname{Tr}(e^{\mathbf{J}t})}} \, d\phi \, d\theta \, dr \right] \nabla^{2k}\Phi = \int_{0}^{\tau} \sigma(s, X_s) \, dW_s`,
    true,
    '∂^α Φ/∂t^α + Σ [(-1)^k/(2k+1)!] [∭ sin^{2k+1}(θ)cosh(√(r²+z²)) / ∛(ln det(AᵀA+λI)+Tr(e^{Jt})) dφ dθ dr] ∇^{2k}Φ = ∫₀^τ σ(s, X_s) dW_s'
  );
  const eq4 = renderKatex(
    String.raw`\mathcal{K} = \frac{1}{\pi + \dfrac{e^2}{\ln(\varphi) + \dfrac{\sqrt{2\pi}}{\sum_{m=1}^{\infty} \frac{\mu(m)}{m^2} + \dfrac{\int_{0}^{\infty} x^{s-1}e^{-x}\,dx}{\prod_{j=1}^{\infty}\left(1 - \frac{x^2}{j^2\pi^2}\right)}}}} \otimes \bigoplus_{i=1}^{n} \operatorname{Ext}_R^i(M, N)`,
    true,
    'K = 1 / (π + e² / (ln φ + √(2π) / (Σ μ(m)/m² + ∫x^{s-1}e^{-x}dx / Π(1−x²/(j²π²))))) ⊗ ⊕ Ext_R^i(M,N)'
  );

  return `
    <h2 class="math-paper-heading">โจทย์คณิตศาสตร์ระดับพื้นฐาน <span class="math-paper-note">(กรุณาคิดในใจเท่านั้น ห้ามทดลงกระดาษ)</span></h2>

    <p class="math-paper-para">
      กำหนดให้ <strong>สมชาย</strong> ถือลูกชิ้นปิ้ง 3 ไม้ เดินด้วยความเร็วคงที่ผ่านสนามความโน้มถ่วงไม่สมมาตรบนแมนิโฟลด์รีมันน์ 4 มิติ
      ${renderKatex(String.raw`(\mathcal{M}, g_{\mu\nu})`, false, '(M, g_μν)')}
      ที่มีความโค้งสเกลาร์ ${renderKatex('R', false, 'R')}
      และถูกควบคุมโดยสมการสนามไอน์สไตน์ร่วมกับพลศาสตร์ของไหลนาเวียร์-สโตกส์แบบไม่เชิงเส้นในปริภูมิฮิลเบิร์ต
      ${renderKatex(String.raw`\mathcal{H} = L^2(\mathbb{R}^3, \mathbb{C})`, false, 'H = L²(R³, C)')}
      ดังนี้:
    </p>

    ${eq1}

    <p class="math-paper-para">
      โดยที่ฟังก์ชันคลื่นของน้ำจิ้ม
      ${renderKatex(String.raw`\Psi(\mathbf{x}, t)`, false, 'Ψ(x, t)')}
      สอดคล้องกับอินทิกรัลตามเส้นทางในระนาบเชิงซ้อน ดีเทอร์มิแนนต์ของเมทริกซ์ตัวดำเนินการแมกซ์เวลล์ และผลคูณออยเลอร์ของฟังก์ชันซีตาของรีมันน์:
    </p>

    ${eq2}

    <p class="math-paper-para">
      หากในเวลาต่อมา สมชายสะดุดทางเท้าทำลูกชิ้นตกพื้น 1 ลูก ที่เวลา
      ${renderKatex(String.raw`t = \tau`, false, 't = τ')}
      ก่อให้เกิดการเคลื่อนที่แบบบราวเนียน
      ${renderKatex(String.raw`dW_t`, false, 'dW_t')}
      ซึ่งควบคุมโดยสมการเชิงอนุพันธ์ย่อยอันดับเศษส่วน
      ${renderKatex(String.raw`\alpha \in (0, 1)`, false, 'α ∈ (0, 1)')}
      และอินทิกรัลอีโต:
    </p>

    ${eq3}

    <p class="math-paper-para">
      โดยให้ความสัมพันธ์ระหว่างค่าคงที่ของพลังค์ ${renderKatex(String.raw`\hbar`, false, 'ℏ')},
      อัตราส่วนทองคำ ${renderKatex(String.raw`\varphi`, false, 'φ')},
      ฟังก์ชันเมอบิอุส ${renderKatex(String.raw`\mu(m)`, false, 'μ(m)')},
      และความเจ็บปวดทางจิตใจของสมชาย ${renderKatex(String.raw`\mathcal{K}`, false, 'K')}
      อยู่ในรูปเศษส่วนต่อเนื่องอนันต์และผลบวกตรงของฟังก์เตอร์เอ็กซ์ต์:
    </p>

    ${eq4}

    <p class="math-paper-question">
      <strong>คำถาม:</strong> จงคำนวณหาค่า
      ${renderKatex(
        String.raw`\mathcal{X} = \operatorname{Re}\!\left(\frac{\partial^{17}\Psi}{\partial t^{17}} \cdot \mathcal{K}^{-1}\right)`,
        false,
        'X = Re((∂¹⁷Ψ/∂t¹⁷) · K⁻¹)'
      )}
      ณ เวลา
      ${renderKatex(String.raw`t = e^{\pi\sqrt{163}}`, false, 't = e^(π√163)')}
      <strong>ตอบเป็นทศนิยม 14 ตำแหน่ง</strong>
    </p>
  `;
}

export function createStage1ReverseIq() {
  return {
    id: 'stage1-reverse-iq',
    title: 'Human Intelligence Verification',
    stageNumber: 2,

    mount(container, ctx = {}) {
      let destroyed = false;
      let state = createStage1State();
      let virtualClockActive = false;
      let rafId = null;
      let prevRafNowMs = performance.now();

      container.innerHTML = `
        <section class="stage-card stage-card--reverse-iq" aria-label="ด่านที่ 2 Human Intelligence Verification">
          <header class="stage-header">
            <div class="stage-title-group">
              <span class="stage-pill">ด่านที่ 2 / 4</span>
              <h1 class="stage-title">Human Intelligence Verification</h1>
              <p class="stage-subtitle">กรุณาแก้โจทย์คณิตศาสตร์ระดับพื้นฐานด้านล่างภายใน 10 วินาที เพื่อยืนยันว่าคุณมีสมอง (ห้ามใช้เครื่องคิดเลข)</p>
            </div>
            <div class="stage2-timer-box" data-el="timer-box">
              <span class="stage2-timer-label">เวลาที่เหลือ</span>
              <div class="stage2-timer-readout">
                <span class="stage2-timer-value tabular-nums" data-el="timer-value" data-urgent="false">10.00</span>
                <span class="stage2-timer-unit">วิ</span>
              </div>
              <span class="stage2-paused-badge" data-el="paused-badge" hidden>หยุดเวลาชั่วคราว (PAUSED)</span>
            </div>
          </header>

          <div class="math-problem-box" tabindex="0" aria-label="โจทย์คณิตศาสตร์ระดับพื้นฐาน">
            ${buildMathProblemHtml()}
          </div>

          <div class="warning-banner" data-el="feedback-banner" data-variant="none" role="status" aria-live="polite" hidden></div>

          <p class="stage-last-resort-hint" data-el="escalation-hint" hidden></p>

          <form class="stage2-form" data-el="answer-form" novalidate>
            <input
              type="text"
              class="stage2-input"
              data-el="answer-input"
              placeholder="พิมพ์คำตอบที่นี่ (ทศนิยม 14 ตำแหน่ง)"
              autocomplete="off"
              aria-label="ช่องกรอกคำตอบ"
            />
            <button type="submit" class="btn btn-primary" data-action="verify">ยืนยัน (VERIFY)</button>
          </form>

          <footer class="stage-footer-bar stage2-footer-bar">
            <button
              type="button"
              class="stage1-giveup-link"
              data-action="give-up"
              data-hint-active="false"
            >ยอมแพ้ / ทำไม่ได้</button>
            <button type="button" class="btn btn-ghost" data-action="open-skip-modal">ข้ามด่านนี้ (Skip ⏭️)</button>
          </footer>
        </section>
      `;

      const timerValueEl = container.querySelector('[data-el="timer-value"]');
      const pausedBadgeEl = container.querySelector('[data-el="paused-badge"]');
      const feedbackBannerEl = container.querySelector('[data-el="feedback-banner"]');
      const escalationHintEl = container.querySelector('[data-el="escalation-hint"]');
      const formEl = container.querySelector('[data-el="answer-form"]');
      const inputEl = container.querySelector('[data-el="answer-input"]');
      const giveUpBtn = container.querySelector('[data-action="give-up"]');
      const skipBtn = container.querySelector('[data-action="open-skip-modal"]');

      function render() {
        if (destroyed) return;

        const effectivePaused = Boolean(state.manualPaused || state.modalPaused);
        const isUrgent = state.remainingMs < 3000 && !state.completed;

        timerValueEl.textContent = formatRemainingSeconds(state.remainingMs);
        timerValueEl.dataset.urgent = isUrgent ? 'true' : 'false';
        pausedBadgeEl.hidden = !effectivePaused;

        const showHint = !state.completed && shouldShowEscalationHint(state);
        giveUpBtn.dataset.hintActive = showHint ? 'true' : 'false';
        escalationHintEl.hidden = !showHint;
        escalationHintEl.textContent = showHint ? STAGE1_ESCALATION_HINT : '';

        if (state.lastMessage) {
          feedbackBannerEl.hidden = false;
          feedbackBannerEl.dataset.variant = state.isError ? 'cap' : 'none';
          feedbackBannerEl.textContent = state.lastMessage;
        } else {
          feedbackBannerEl.hidden = true;
          feedbackBannerEl.dataset.variant = 'none';
          feedbackBannerEl.textContent = '';
        }
      }

      function stopLoop() {
        if (rafId !== null) {
          cancelAnimationFrame(rafId);
          rafId = null;
        }
      }

      function completeWithWin(message) {
        if (destroyed || state.completed) return;
        stopLoop();
        state = {
          ...state,
          consecutiveCaps: 0,
          completed: true,
          lastMessage: message,
          isError: false
        };
        render();
        ctx.onStageComplete?.({
          stageId: 'stage1-reverse-iq',
          certifiedLabel: 'CERTIFIED: NO CAP (มนุษย์แท้ 100%) ✅',
          message
        });
      }

      function rafLoop(nowMs) {
        if (destroyed || state.completed) {
          rafId = null;
          return;
        }

        if (virtualClockActive) {
          prevRafNowMs = nowMs;
        } else {
          const dtMs = Math.min(250, Math.max(0, nowMs - prevRafNowMs));
          prevRafNowMs = nowMs;
          const result = stepStage1Timer(state, dtMs);
          state = result.state;
          if (result.timedOut && result.timeoutMessage) {
            ctx.audio?.speakRoast?.(result.timeoutMessage, { mode: 'normal' });
          }
          if (result.timedOut || state.remainingMs < 3000 || !feedbackBannerEl.hidden) {
            render();
          } else {
            timerValueEl.textContent = formatRemainingSeconds(state.remainingMs);
            timerValueEl.dataset.urgent = 'false';
          }
        }

        if (!destroyed && !state.completed) {
          rafId = requestAnimationFrame(rafLoop);
        } else {
          rafId = null;
        }
      }

      function startLoop() {
        if (rafId !== null || destroyed || state.completed) return;
        prevRafNowMs = performance.now();
        rafId = requestAnimationFrame(rafLoop);
      }

      function onFormSubmit(e) {
        e.preventDefault();
        if (destroyed || state.completed) return;

        ctx.onClearRoast?.();
        const res = evaluateStage1Answer(inputEl.value);
        if (res.outcome === 'win') {
          completeWithWin(res.message);
          return;
        }

        state = {
          ...state,
          consecutiveCaps: (state.consecutiveCaps ?? 0) + 1,
          remainingMs: STAGE1_DURATION_MS,
          lastMessage: res.message,
          isError: true
        };
        prevRafNowMs = performance.now();
        ctx.onCap?.(res.capReason);
        ctx.audio?.speakRoast?.(res.message, { mode: 'normal' });
        render();
      }

      function onGiveUpClick(e) {
        e.currentTarget?.blur?.();
        if (destroyed || state.completed) return;
        ctx.onClearRoast?.();
        const res = evaluateStage1Answer('ยอมแพ้');
        completeWithWin(res.message);
      }

      function onSkipClick(e) {
        e.currentTarget?.blur?.();
        ctx.openSkipModal?.();
      }

      function togglePause() {
        if (destroyed || state.completed) return;
        state = {
          ...state,
          manualPaused: !state.manualPaused
        };
        prevRafNowMs = performance.now();
        render();
      }

      function setModalPaused(paused) {
        if (destroyed) return;
        state = {
          ...state,
          modalPaused: Boolean(paused)
        };
        prevRafNowMs = performance.now();
        render();
      }

      function onKeyDown(e) {
        if (destroyed || state.completed) return;
        if (e.repeat || e.ctrlKey || e.metaKey || e.altKey) return;
        if (e.code !== 'KeyP' && e.key !== 'p' && e.key !== 'P') return;
        if (isTextInputElement(e.target) || isTextInputElement(document.activeElement)) return;
        if (state.modalPaused || ctx.isOverlayOpen?.()) return;

        e.preventDefault();
        togglePause();
      }

      function advanceTimeMs(ms) {
        if (destroyed) return;
        virtualClockActive = true;
        let remaining = Math.max(0, Number(ms) || 0);
        if (remaining === 0) {
          render();
          return;
        }
        while (remaining > 0 && !state.completed) {
          const step = Math.min(250, remaining);
          const result = stepStage1Timer(state, step);
          state = result.state;
          if (result.timedOut && result.timeoutMessage) {
            ctx.audio?.speakRoast?.(result.timeoutMessage, { mode: 'normal' });
          }
          remaining -= step;
        }
        render();
      }

      function reset() {
        if (destroyed) return;
        virtualClockActive = false;
        state = createStage1State();
        inputEl.value = '';
        prevRafNowMs = performance.now();
        ctx.onClearRoast?.();
        render();
        startLoop();
      }

      function destroy() {
        destroyed = true;
        virtualClockActive = false;
        stopLoop();
        formEl.removeEventListener('submit', onFormSubmit);
        giveUpBtn.removeEventListener('click', onGiveUpClick);
        skipBtn.removeEventListener('click', onSkipClick);
        window.removeEventListener('keydown', onKeyDown);
      }

      formEl.addEventListener('submit', onFormSubmit);
      giveUpBtn.addEventListener('click', onGiveUpClick);
      skipBtn.addEventListener('click', onSkipClick);
      window.addEventListener('keydown', onKeyDown);

      render();
      startLoop();

      return {
        reset,
        destroy,
        demoActions: {
          togglePause,
          forcePass: () => {
            if (destroyed || state.completed) return;
            ctx.onClearRoast?.();
            const res = evaluateStage1Answer('ยอมแพ้');
            completeWithWin(res.message);
          },
          setModalPaused
        },
        testActions: {
          advanceTimeMs,
          getState: () => ({
            ...state,
            virtualClockActive,
            effectivePaused: Boolean(state.manualPaused || state.modalPaused),
            hintActive: shouldShowEscalationHint(state)
          })
        }
      };
    }
  };
}
