import {
  STAGE2_DURATION_MS,
  STAGE2_ESCALATION_HINT,
  createStage2State,
  evaluateStage2Answer,
  formatRemainingSeconds,
  shouldShowEscalationHint,
  stepStage2Timer
} from './logic.js';

function isTextInputElement(el) {
  if (!el || !el.tagName) return false;
  const tag = el.tagName.toUpperCase();
  return tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT';
}

const MATH_PROBLEM_HTML = `
  <h2 class="math-paper-heading">โจทย์คณิตศาสตร์ระดับพื้นฐาน <span class="math-paper-note">(กรุณาคิดในใจเท่านั้น ห้ามทดลงกระดาษ)</span></h2>

  <p class="math-paper-para">
    กำหนดให้ <strong>สมชาย</strong> ถือลูกชิ้นปิ้ง 3 ไม้ เดินด้วยความเร็วคงที่ผ่านสนามความโน้มถ่วงไม่สมมาตรบนแมนิโฟลด์รีมันน์ 4 มิติ
    <math display="inline"><mrow><mo>(</mo><mi>ℳ</mi><mo>,</mo><msub><mi>g</mi><mrow><mi>μ</mi><mi>ν</mi></mrow></msub><mo>)</mo></mrow></math>
    ที่มีความโค้งสเกลาร์ <math display="inline"><mi>R</mi></math>
    และถูกควบคุมโดยสมการสนามไอน์สไตน์ร่วมกับพลศาสตร์ของไหลนาเวียร์-สโตกส์แบบไม่เชิงเส้นในปริภูมิฮิลเบิร์ต
    <math display="inline"><mrow><mi>ℋ</mi><mo>=</mo><msup><mi>L</mi><mn>2</mn></msup><mo>(</mo><msup><mi>ℝ</mi><mn>3</mn></msup><mo>,</mo><mi>ℂ</mi><mo>)</mo></mrow></math>
    ดังนี้:
  </p>

  <math display="block">
    <mrow>
      <msub><mi>R</mi><mrow><mi>μ</mi><mi>ν</mi></mrow></msub>
      <mo>−</mo>
      <mfrac><mn>1</mn><mn>2</mn></mfrac>
      <mi>R</mi>
      <msub><mi>g</mi><mrow><mi>μ</mi><mi>ν</mi></mrow></msub>
      <mo>+</mo>
      <mi>Λ</mi>
      <msub><mi>g</mi><mrow><mi>μ</mi><mi>ν</mi></mrow></msub>
      <mo>=</mo>
      <mfrac>
        <mrow><mn>8</mn><mi>π</mi><mi>G</mi></mrow>
        <msup><mi>c</mi><mn>4</mn></msup>
      </mfrac>
      <msub>
        <mrow>
          <mo>[</mo>
          <mi>ρ</mi>
          <mrow>
            <mo>(</mo>
            <mfrac><mrow><mo>∂</mo><mi>𝐮</mi></mrow><mrow><mo>∂</mo><mi>t</mi></mrow></mfrac>
            <mo>+</mo>
            <mrow><mo>(</mo><mi>𝐮</mi><mo>⋅</mo><mo>∇</mo><mo>)</mo></mrow>
            <mi>𝐮</mi>
            <mo>)</mo>
          </mrow>
          <mo>+</mo>
          <mo>∇</mo><mi>p</mi>
          <mo>−</mo>
          <mi>μ</mi><msup><mo>∇</mo><mn>2</mn></msup><mi>𝐮</mi>
          <mo>−</mo>
          <msub><mi>𝐟</mi><mtext>ลูกชิ้น</mtext></msub>
          <mo>]</mo>
        </mrow>
        <mrow><mi>μ</mi><mi>ν</mi></mrow>
      </msub>
    </mrow>
  </math>

  <p class="math-paper-para">
    โดยที่ฟังก์ชันคลื่นของน้ำจิ้ม
    <math display="inline"><mrow><mi>Ψ</mi><mo>(</mo><mi>𝐱</mi><mo>,</mo><mi>t</mi><mo>)</mo></mrow></math>
    สอดคล้องกับอินทิกรัลตามเส้นทางในระนาบเชิงซ้อน ดีเทอร์มิแนนต์ของเมทริกซ์ตัวดำเนินการแมกซ์เวลล์ และผลคูณออยเลอร์ของฟังก์ชันซีตาของรีมันน์:
  </p>

  <math display="block">
    <mrow>
      <mi>Ψ</mi><mo>(</mo><mi>𝐱</mi><mo>,</mo><mi>t</mi><mo>)</mo>
      <mo>=</mo>
      <munder><mo>lim</mo><mrow><mi>N</mi><mo>→</mo><mo>∞</mo></mrow></munder>
      <msub><mo>∮</mo><mi>γ</mi></msub>
      <msub><mo>∭</mo><mi>Ω</mi></msub>
      <mfrac>
        <mrow>
          <mi>Γ</mi><mo>(</mo><mi>z</mi><mo>)</mo>
          <mi>ζ</mi><mo>(</mo><mi>s</mi><mo>)</mo>
          <msup><mi>e</mi><mrow><mi>i</mi><mi>𝐤</mi><mo>⋅</mo><mi>𝐱</mi></mrow></msup>
        </mrow>
        <mrow>
          <mo>det</mo>
          <mrow>
            <mo>(</mo>
            <mtable>
              <mtr>
                <mtd><mfrac><mrow><msup><mo>∂</mo><mn>2</mn></msup><mi>ϕ</mi></mrow><mrow><mo>∂</mo><msup><mi>x</mi><mn>2</mn></msup></mrow></mfrac></mtd>
                <mtd><mfrac><mrow><msup><mo>∂</mo><mn>2</mn></msup><mi>ϕ</mi></mrow><mrow><mo>∂</mo><mi>x</mi><mo>∂</mo><mi>y</mi></mrow></mfrac></mtd>
                <mtd><mrow><mo>∇</mo><mo>×</mo><mi>𝐁</mi></mrow></mtd>
              </mtr>
              <mtr>
                <mtd><mfrac><mrow><msup><mo>∂</mo><mn>2</mn></msup><mi>ϕ</mi></mrow><mrow><mo>∂</mo><mi>y</mi><mo>∂</mo><mi>x</mi></mrow></mfrac></mtd>
                <mtd><mfrac><mrow><msup><mo>∂</mo><mn>2</mn></msup><mi>ϕ</mi></mrow><mrow><mo>∂</mo><msup><mi>y</mi><mn>2</mn></msup></mrow></mfrac></mtd>
                <mtd><mrow><mo>−</mo><mfrac><mrow><mo>∂</mo><mi>𝐄</mi></mrow><mrow><mo>∂</mo><mi>t</mi></mrow></mfrac></mrow></mtd>
              </mtr>
              <mtr>
                <mtd><mrow><munderover><mo>∑</mo><mrow><mi>n</mi><mo>=</mo><mn>1</mn></mrow><mi>N</mi></munderover><mfrac><msup><mrow><mo>(</mo><mo>−</mo><mn>1</mn><mo>)</mo></mrow><mi>n</mi></msup><msup><mi>n</mi><mi>s</mi></msup></mfrac></mrow></mtd>
                <mtd><mrow><munder><mo>∏</mo><mrow><mi>p</mi><mo>∈</mo><mi>ℙ</mi></mrow></munder><msup><mrow><mo>(</mo><mn>1</mn><mo>−</mo><msup><mi>p</mi><mrow><mo>−</mo><mi>s</mi></mrow></msup><mo>)</mo></mrow><mrow><mo>−</mo><mn>1</mn></mrow></msup></mrow></mtd>
                <mtd><mrow><mi>ℏ</mi><msub><mi>ω</mi><mn>0</mn></msub></mrow></mtd>
              </mtr>
            </mtable>
            <mo>)</mo>
          </mrow>
        </mrow>
      </mfrac>
      <mspace width="0.3em"/><mi>d</mi><mi>V</mi>
      <mspace width="0.3em"/><mi>d</mi><mi>z</mi>
    </mrow>
  </math>

  <p class="math-paper-para">
    หากในเวลาต่อมา สมชายสะดุดทางเท้าทำลูกชิ้นตกพื้น 1 ลูก ที่เวลา
    <math display="inline"><mrow><mi>t</mi><mo>=</mo><mi>τ</mi></mrow></math>
    ก่อให้เกิดการเคลื่อนที่แบบบราวเนียน
    <math display="inline"><mrow><mi>d</mi><msub><mi>W</mi><mi>t</mi></msub></mrow></math>
    ซึ่งควบคุมโดยสมการเชิงอนุพันธ์ย่อยอันดับเศษส่วน
    <math display="inline"><mrow><mi>α</mi><mo>∈</mo><mo>(</mo><mn>0</mn><mo>,</mo><mn>1</mn><mo>)</mo></mrow></math>
    และอินทิกรัลอีโต:
  </p>

  <math display="block">
    <mrow>
      <mfrac>
        <mrow><msup><mo>∂</mo><mi>α</mi></msup><mi>Φ</mi></mrow>
        <mrow><mo>∂</mo><msup><mi>t</mi><mi>α</mi></msup></mrow>
      </mfrac>
      <mo>+</mo>
      <munderover><mo>∑</mo><mrow><mi>k</mi><mo>=</mo><mn>0</mn></mrow><mo>∞</mo></munderover>
      <mfrac>
        <msup><mrow><mo>(</mo><mo>−</mo><mn>1</mn><mo>)</mo></mrow><mi>k</mi></msup>
        <mrow><mo>(</mo><mn>2</mn><mi>k</mi><mo>+</mo><mn>1</mn><mo>)</mo><mo>!</mo></mrow>
      </mfrac>
      <mrow>
        <mo>[</mo>
        <msubsup><mo>∫</mo><mrow><mo>−</mo><mo>∞</mo></mrow><mo>∞</mo></msubsup>
        <msubsup><mo>∫</mo><mn>0</mn><mi>π</mi></msubsup>
        <msubsup><mo>∫</mo><mn>0</mn><mrow><mn>2</mn><mi>π</mi></mrow></msubsup>
        <mfrac>
          <mrow>
            <msup><mo>sin</mo><mrow><mn>2</mn><mi>k</mi><mo>+</mo><mn>1</mn></mrow></msup><mo>(</mo><mi>θ</mi><mo>)</mo>
            <mo>cosh</mo><mrow><mo>(</mo><msqrt><mrow><msup><mi>r</mi><mn>2</mn></msup><mo>+</mo><msup><mi>z</mi><mn>2</mn></msup></mrow></msqrt><mo>)</mo></mrow>
          </mrow>
          <mroot>
            <mrow>
              <mo>ln</mo>
              <mrow>
                <mo>(</mo>
                <mo>det</mo><mrow><mo>(</mo><msup><mi>𝐀</mi><mi>T</mi></msup><mi>𝐀</mi><mo>+</mo><mi>λ</mi><mi>𝐈</mi><mo>)</mo></mrow>
                <mo>)</mo>
              </mrow>
              <mo>+</mo>
              <mo>Tr</mo><mrow><mo>(</mo><msup><mi>e</mi><mrow><mi>𝐉</mi><mi>t</mi></mrow></msup><mo>)</mo></mrow>
            </mrow>
            <mn>3</mn>
          </mroot>
        </mfrac>
        <mspace width="0.3em"/><mi>d</mi><mi>ϕ</mi>
        <mspace width="0.3em"/><mi>d</mi><mi>θ</mi>
        <mspace width="0.3em"/><mi>d</mi><mi>r</mi>
        <mo>]</mo>
      </mrow>
      <msup><mo>∇</mo><mrow><mn>2</mn><mi>k</mi></mrow></msup><mi>Φ</mi>
      <mo>=</mo>
      <msubsup><mo>∫</mo><mn>0</mn><mi>τ</mi></msubsup>
      <mi>σ</mi><mo>(</mo><mi>s</mi><mo>,</mo><msub><mi>X</mi><mi>s</mi></msub><mo>)</mo>
      <mspace width="0.3em"/><mi>d</mi><msub><mi>W</mi><mi>s</mi></msub>
    </mrow>
  </math>

  <p class="math-paper-para">
    โดยให้ความสัมพันธ์ระหว่างค่าคงที่ของพลังค์ <math display="inline"><mi>ℏ</mi></math>,
    อัตราส่วนทองคำ <math display="inline"><mi>φ</mi></math>,
    ฟังก์ชันเมอบิอุส <math display="inline"><mrow><mi>μ</mi><mo>(</mo><mi>m</mi><mo>)</mo></mrow></math>,
    และความเจ็บปวดทางจิตใจของสมชาย <math display="inline"><mi>𝒦</mi></math>
    อยู่ในรูปเศษส่วนต่อเนื่องอนันต์และผลบวกตรงของฟังก์เตอร์เอ็กซ์ต์:
  </p>

  <math display="block">
    <mrow>
      <mi>𝒦</mi>
      <mo>=</mo>
      <mfrac>
        <mn>1</mn>
        <mrow>
          <mi>π</mi>
          <mo>+</mo>
          <mfrac>
            <msup><mi>e</mi><mn>2</mn></msup>
            <mrow>
              <mo>ln</mo><mo>(</mo><mi>φ</mi><mo>)</mo>
              <mo>+</mo>
              <mfrac>
                <msqrt><mrow><mn>2</mn><mi>π</mi></mrow></msqrt>
                <mrow>
                  <munderover><mo>∑</mo><mrow><mi>m</mi><mo>=</mo><mn>1</mn></mrow><mo>∞</mo></munderover>
                  <mfrac><mrow><mi>μ</mi><mo>(</mo><mi>m</mi><mo>)</mo></mrow><msup><mi>m</mi><mn>2</mn></msup></mfrac>
                  <mo>+</mo>
                  <mfrac>
                    <mrow><msubsup><mo>∫</mo><mn>0</mn><mo>∞</mo></msubsup><msup><mi>x</mi><mrow><mi>s</mi><mo>−</mo><mn>1</mn></mrow></msup><msup><mi>e</mi><mrow><mo>−</mo><mi>x</mi></mrow></msup><mspace width="0.2em"/><mi>d</mi><mi>x</mi></mrow>
                    <mrow>
                      <munderover><mo>∏</mo><mrow><mi>j</mi><mo>=</mo><mn>1</mn></mrow><mo>∞</mo></munderover>
                      <mrow><mo>(</mo><mn>1</mn><mo>−</mo><mfrac><msup><mi>x</mi><mn>2</mn></msup><mrow><msup><mi>j</mi><mn>2</mn></msup><msup><mi>π</mi><mn>2</mn></msup></mrow></mfrac><mo>)</mo></mrow>
                    </mrow>
                  </mfrac>
                </mrow>
              </mfrac>
            </mrow>
          </mfrac>
        </mrow>
      </mfrac>
      <mo>⊗</mo>
      <munderover><mo>⨁</mo><mrow><mi>i</mi><mo>=</mo><mn>1</mn></mrow><mi>n</mi></munderover>
      <msubsup><mo>Ext</mo><mi>R</mi><mi>i</mi></msubsup><mo>(</mo><mi>M</mi><mo>,</mo><mi>N</mi><mo>)</mo>
    </mrow>
  </math>

  <p class="math-paper-question">
    <strong>คำถาม:</strong> จงคำนวณหาค่า
    <math display="inline">
      <mrow>
        <mi>𝒳</mi>
        <mo>=</mo>
        <mo>Re</mo>
        <mrow>
          <mo>(</mo>
          <mfrac>
            <mrow><msup><mo>∂</mo><mn>17</mn></msup><mi>Ψ</mi></mrow>
            <mrow><mo>∂</mo><msup><mi>t</mi><mn>17</mn></msup></mrow>
          </mfrac>
          <mo>⋅</mo>
          <msup><mi>𝒦</mi><mrow><mo>−</mo><mn>1</mn></mrow></msup>
          <mo>)</mo>
        </mrow>
      </mrow>
    </math>
    ณ เวลา
    <math display="inline">
      <mrow>
        <mi>t</mi>
        <mo>=</mo>
        <msup><mi>e</mi><mrow><mi>π</mi><msqrt><mn>163</mn></msqrt></mrow></msup>
      </mrow>
    </math>
    <strong>ตอบเป็นทศนิยม 14 ตำแหน่ง</strong>
  </p>
`;

export function createStage2ReverseIq() {
  return {
    id: 'stage2-reverse-iq',
    title: 'Human Intelligence Verification',
    stageNumber: 2,

    mount(container, ctx = {}) {
      let destroyed = false;
      let state = createStage2State();
      let virtualClockActive = false;
      let rafId = null;
      let prevRafNowMs = performance.now();

      container.innerHTML = `
        <section class="stage-card stage-card--reverse-iq" aria-label="ด่านที่ 2 Human Intelligence Verification">
          <header class="stage-header">
            <div class="stage-title-group">
              <span class="stage-pill">ด่านที่ 2 / 5</span>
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
            ${MATH_PROBLEM_HTML}
          </div>

          <div class="warning-banner" data-el="feedback-banner" data-variant="none" role="status" aria-live="polite" hidden></div>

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
              class="stage2-giveup-link"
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

        const showHint = shouldShowEscalationHint(state);
        giveUpBtn.dataset.hintActive = showHint ? 'true' : 'false';

        if (state.lastMessage) {
          feedbackBannerEl.hidden = false;
          feedbackBannerEl.dataset.variant = state.isError ? 'cap' : 'none';
          feedbackBannerEl.textContent = showHint
            ? `${state.lastMessage} ${STAGE2_ESCALATION_HINT}`
            : state.lastMessage;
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
          completed: true,
          lastMessage: message,
          isError: false
        };
        render();
        ctx.onStageComplete?.({
          stageId: 'stage2-reverse-iq',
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
          const result = stepStage2Timer(state, dtMs);
          state = result.state;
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
        const res = evaluateStage2Answer(inputEl.value);
        if (res.outcome === 'win') {
          completeWithWin(res.message);
          return;
        }

        state = {
          ...state,
          failOrTimeoutCount: state.failOrTimeoutCount + 1,
          remainingMs: STAGE2_DURATION_MS,
          lastMessage: res.message,
          isError: true
        };
        prevRafNowMs = performance.now();
        ctx.onCap?.(res.capReason);
        render();
      }

      function onGiveUpClick(e) {
        e.currentTarget?.blur?.();
        if (destroyed || state.completed) return;
        ctx.onClearRoast?.();
        const res = evaluateStage2Answer('ยอมแพ้');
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
          const result = stepStage2Timer(state, step);
          state = result.state;
          remaining -= step;
        }
        render();
      }

      function reset() {
        if (destroyed) return;
        virtualClockActive = false;
        state = createStage2State();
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
            const res = evaluateStage2Answer('ยอมแพ้');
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
