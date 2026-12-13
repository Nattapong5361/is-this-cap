const QR_INVITE_HEADING = 'สแกนเลย! มาดูกันว่าในห้องนี้ใครเป็นบอท 🧢 (เปิดเสียงด้วยนะ!)';
const QR_CLOSE_LABEL = 'ปิดหน้าต่าง QR';
const QR_URL_LABEL = 'URL สำหรับสแกน (แก้ไขได้)';
const QR_INVALID_URL = 'กรุณากรอก URL ที่ขึ้นต้นด้วย http:// หรือ https://';
const QR_LIB_MISSING = 'ไม่พบไลบรารีสร้าง QR Code';
const QR_RENDER_FAILED = 'ไม่สามารถสร้าง QR Code จาก URL นี้ได้';
const QR_LOOPBACK_WARN =
  '⚠️ ลิงก์ 127.0.0.1 / localhost เปิดได้เฉพาะเครื่องนี้ มือถือสแกนจะเข้าไม่ได้ — เลือกลิงก์ด้านล่าง:';

const QR_OPTIONS = Object.freeze({
  width: 280,
  margin: 2,
  errorCorrectionLevel: 'M'
});

export function formatShortUrl(url) {
  const parsed = new URL(url);
  if (parsed.pathname === '/' && !parsed.search && !parsed.hash) {
    return parsed.host;
  }
  return `${parsed.host}${parsed.pathname}${parsed.search}${parsed.hash}`;
}

function isHttpUrl(value) {
  try {
    const { protocol } = new URL(value);
    return protocol === 'http:' || protocol === 'https:';
  } catch {
    return false;
  }
}

function isLoopbackHost(value) {
  try {
    const host = new URL(value).hostname.toLowerCase();
    return host === '127.0.0.1' || host === 'localhost' || host === '::1' || host === '[::1]';
  } catch {
    return false;
  }
}

export function createAudienceQrModal({ mountEl, defaultUrl, onOpenChange } = {}) {
  let destroyed = false;
  let openState = false;
  let modalEl = null;
  let canvasEl = null;
  let shortUrlEl = null;
  let statusEl = null;
  let loopbackWarnEl = null;
  let lanActionsEl = null;
  let inputEl = null;
  let closeBtn = null;
  let previousFocusEl = null;
  let renderToken = 0;
  let lanPollTimer = null;
  let lanPollCount = 0;

  function ensureRendered() {
    if (!mountEl || modalEl) return;

    mountEl.innerHTML = `
      <div
        id="audience-qr-modal"
        class="audience-qr-modal"
        role="dialog"
        aria-modal="true"
        aria-labelledby="audience-qr-title"
        tabindex="-1"
        hidden
      >
        <div class="audience-qr-card">
          <h2 id="audience-qr-title" class="audience-qr-title">${QR_INVITE_HEADING}</h2>
          <div class="audience-qr-canvas-wrap">
            <canvas class="audience-qr-canvas" data-el="qr-canvas" width="280" height="280"></canvas>
          </div>
          <p class="audience-qr-short-url" data-el="qr-short-url"></p>
          <p class="audience-qr-status" data-el="qr-status" role="status" aria-live="polite" hidden></p>
          <label class="audience-qr-field">
            <span class="audience-qr-field-label">${QR_URL_LABEL}</span>
            <input
              type="url"
              class="audience-qr-input"
              data-el="qr-url-input"
              autocomplete="off"
              spellcheck="false"
            />
          </label>
          <p class="audience-qr-loopback-warn" data-el="qr-loopback-warn" hidden>${QR_LOOPBACK_WARN}</p>
          <div class="audience-qr-lan-actions" data-el="qr-lan-actions" hidden></div>
          <button type="button" class="btn btn-primary audience-qr-close-btn" data-action="close-qr-modal">
            ${QR_CLOSE_LABEL}
          </button>
        </div>
      </div>
    `;

    modalEl = mountEl.querySelector('#audience-qr-modal');
    canvasEl = mountEl.querySelector('[data-el="qr-canvas"]');
    shortUrlEl = mountEl.querySelector('[data-el="qr-short-url"]');
    statusEl = mountEl.querySelector('[data-el="qr-status"]');
    loopbackWarnEl = mountEl.querySelector('[data-el="qr-loopback-warn"]');
    lanActionsEl = mountEl.querySelector('[data-el="qr-lan-actions"]');
    inputEl = mountEl.querySelector('[data-el="qr-url-input"]');
    closeBtn = mountEl.querySelector('[data-action="close-qr-modal"]');

    const initialUrl = defaultUrl || (typeof window !== 'undefined' ? window.location.origin : '');
    if (inputEl) {
      inputEl.value = initialUrl;
      inputEl.addEventListener('input', onInput);
    }
    modalEl?.addEventListener('click', onModalClick);
  }

  function setStatus(message, isInvalid = false) {
    if (!statusEl || !inputEl) return;
    statusEl.textContent = message;
    statusEl.hidden = !message;
    inputEl.setAttribute('aria-invalid', isInvalid ? 'true' : 'false');
  }

  function clearCanvas() {
    if (!canvasEl) return;
    const ctx = canvasEl.getContext?.('2d');
    ctx?.clearRect(0, 0, canvasEl.width, canvasEl.height);
  }

  function fail(message, isInvalid = false) {
    clearCanvas();
    setStatus(message, isInvalid);
  }

  function renderQr(rawUrl) {
    if (destroyed || !canvasEl || !shortUrlEl) return;
    const trimmed = String(rawUrl ?? '').trim();
    const token = ++renderToken;

    if (!trimmed || !isHttpUrl(trimmed)) {
      shortUrlEl.textContent = '';
      if (loopbackWarnEl) loopbackWarnEl.hidden = true;
      fail(QR_INVALID_URL, true);
      return;
    }

    if (loopbackWarnEl) {
      loopbackWarnEl.hidden = !isLoopbackHost(trimmed);
    }
    shortUrlEl.textContent = formatShortUrl(trimmed);

    const qr = typeof window !== 'undefined' ? window.QRCode : null;
    if (typeof qr?.toCanvas !== 'function') {
      fail(QR_LIB_MISSING, false);
      return;
    }

    setStatus('', false);
    try {
      qr.toCanvas(canvasEl, trimmed, { ...QR_OPTIONS }, (err) => {
        if (err && token === renderToken && !destroyed) {
          fail(QR_RENDER_FAILED, false);
        }
      });
    } catch {
      fail(QR_RENDER_FAILED, false);
    }
  }

  function setModalVisible(nextOpen, { restoreFocus = false } = {}) {
    if (destroyed) return;
    ensureRendered();
    if (openState === nextOpen) return;
    openState = nextOpen;

    if (modalEl) {
      modalEl.hidden = !nextOpen;
    }

    if (nextOpen) {
      previousFocusEl = document.activeElement;
      renderQr(inputEl?.value ?? '');
      closeBtn?.focus?.();
    } else if (restoreFocus && previousFocusEl && typeof previousFocusEl.focus === 'function') {
      if (document.contains(previousFocusEl)) {
        previousFocusEl.focus();
      }
      previousFocusEl = null;
    }

    onOpenChange?.(openState);
  }

  function clearLanPoll() {
    if (lanPollTimer !== null) {
      clearTimeout(lanPollTimer);
      lanPollTimer = null;
    }
  }

  function renderLanButtons(info) {
    if (!lanActionsEl) return;
    const buttons = [];
    if (info?.publicUrl && isHttpUrl(info.publicUrl)) {
      buttons.push({
        url: info.publicUrl,
        isPublic: true,
        label: `🌐 ใช้ลิงก์ออนไลน์ (ข้าม Wi-Fi / 4G / 5G + กล้องด่าน 4): ${formatShortUrl(info.publicUrl)}`
      });
    }
    if (info?.httpsUrl && isHttpUrl(info.httpsUrl)) {
      buttons.push({
        url: info.httpsUrl,
        isPublic: false,
        label: `📱 ใช้ Wi-Fi เดียวกัน HTTPS (เปิดกล้องด่าน 4 ได้): ${formatShortUrl(info.httpsUrl)}`
      });
    }
    if (info?.httpUrl && isHttpUrl(info.httpUrl)) {
      buttons.push({
        url: info.httpUrl,
        isPublic: false,
        label: `📱 ใช้ Wi-Fi เดียวกัน HTTP: ${formatShortUrl(info.httpUrl)}`
      });
    }
    if (buttons.length === 0) return;

    lanActionsEl.replaceChildren(
      ...buttons.map(({ url, isPublic, label }) => {
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = isPublic
          ? 'btn btn-primary audience-qr-lan-btn audience-qr-lan-btn--public'
          : 'btn btn-secondary audience-qr-lan-btn';
        btn.dataset.lanUrl = url;
        btn.textContent = label;
        return btn;
      })
    );
    lanActionsEl.hidden = false;
  }

  async function loadLanSuggestions() {
    clearLanPoll();
    if (destroyed || !openState || typeof fetch !== 'function' || typeof window === 'undefined') return;
    if (!isLoopbackHost(window.location.origin)) return;

    try {
      const res = await fetch('./__lan-info', { cache: 'no-store' });
      if (!res.ok || destroyed || !openState) return;
      const info = await res.json();
      renderLanButtons(info);
      if (info?.tunnelStarting && !info?.publicUrl && lanPollCount < 5) {
        lanPollCount += 1;
        lanPollTimer = setTimeout(() => {
          lanPollTimer = null;
          void loadLanSuggestions();
        }, 1500);
      }
    } catch {
      // Optional LAN discovery; ignore on static hosts without __lan-info.
    }
  }

  function open(nextUrl) {
    ensureRendered();
    if (typeof nextUrl === 'string' && inputEl) {
      inputEl.value = nextUrl;
    }
    setModalVisible(true);
    if (openState && typeof nextUrl === 'string') {
      renderQr(nextUrl);
    }
    lanPollCount = 0;
    void loadLanSuggestions();
  }

  function close() {
    clearLanPoll();
    setModalVisible(false, { restoreFocus: true });
  }

  function onInput() {
    renderQr(inputEl?.value ?? '');
  }

  function onModalClick(e) {
    if (destroyed) return;
    const lanBtn = e.target?.closest?.('[data-lan-url]');
    if (lanBtn && inputEl) {
      const nextUrl = lanBtn.dataset.lanUrl || '';
      inputEl.value = nextUrl;
      renderQr(nextUrl);
      return;
    }
    if (e.target === modalEl || e.target?.closest?.('[data-action="close-qr-modal"]')) {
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
    destroy() {
      destroyed = true;
      openState = false;
      clearLanPoll();
      renderToken += 1;
      window.removeEventListener('keydown', onKeyDown, true);
      inputEl?.removeEventListener('input', onInput);
      modalEl?.removeEventListener('click', onModalClick);
      if (mountEl) {
        mountEl.replaceChildren();
      }
      modalEl = null;
      canvasEl = null;
      shortUrlEl = null;
      statusEl = null;
      loopbackWarnEl = null;
      lanActionsEl = null;
      inputEl = null;
      closeBtn = null;
      previousFocusEl = null;
    }
  };
}
