import { test, expect } from '@playwright/test';

async function openPresenterOverlay(page) {
  const isOpen = await page.evaluate(() => Boolean(window.__IS_THIS_CAP_TEST__?.getState().overlayVisible));
  if (!isOpen) {
    await page.keyboard.press('Control+Shift+KeyD');
    await expect(page.locator('#presenter-overlay')).toBeVisible();
  }
}

async function closePresenterOverlay(page) {
  const isOpen = await page.evaluate(() => Boolean(window.__IS_THIS_CAP_TEST__?.getState().overlayVisible));
  if (isOpen) {
    await page.keyboard.press('Control+Shift+KeyD');
    await expect(page.locator('#presenter-overlay')).toBeHidden();
  }
}

async function jumpToStage5ViaOverlay(page, { keepOverlay = false } = {}) {
  await page.goto('/');
  await openPresenterOverlay(page);
  await page.locator('#presenter-overlay [data-jump="stage5-manussosi"]').click();
  await page.waitForFunction(
    () => {
      const s = window.__IS_THIS_CAP_TEST__?.getState();
      if (!s || s.stageId !== 'stage5-manussosi') return false;
      if (s.stageStatus === 'permission-error') return true;
      return s.stageStatus === 'active' && Boolean(document.querySelector('[data-el="wai-badge"]'));
    }
  );
  if (!keepOverlay) {
    await closePresenterOverlay(page);
  }
}

test('boots Stage 5 via Ctrl+Shift+D with zero console/page/HTTP errors and runs Web Speech fallback on audio 404', async ({ page }) => {
  const consoleErrors = [];
  const pageErrors = [];
  const failedResponses = [];

  page.on('console', (msg) => {
    if (msg.type() === 'error') {
      consoleErrors.push(msg.text());
    }
  });
  page.on('pageerror', (err) => {
    pageErrors.push(err.message);
  });
  page.on('response', (res) => {
    if (res.status() >= 400) {
      failedResponses.push(`${res.status()} ${res.url()}`);
    }
  });

  await jumpToStage5ViaOverlay(page);
  await page.waitForFunction(
    () => window.__IS_THIS_CAP_TEST__?.getState().stageStatus === 'active'
  );
  // Allow 500ms monk_ask trigger + preload to settle
  await page.waitForTimeout(700);

  expect(consoleErrors, `consoleErrors: ${consoleErrors.join('; ')}`).toEqual([]);
  expect(pageErrors, `pageErrors: ${pageErrors.join('; ')}`).toEqual([]);
  expect(failedResponses, `failedResponses: ${failedResponses.join('; ')}`).toEqual([]);

  // Separate context with audio routes aborted to verify Web Speech fallback never throws uncaught errors
  const fallbackContext = await page.context().browser().newContext({
    viewport: { width: 1280, height: 720 }
  });
  const fallbackPage = await fallbackContext.newPage();
  const fallbackPageErrors = [];
  fallbackPage.on('pageerror', (err) => fallbackPageErrors.push(err.message));

  await fallbackPage.route('**/assets/audio/*.mp3', (route) =>
    route.fulfill({ status: 404, contentType: 'text/plain', body: 'Not Found' })
  );
  await jumpToStage5ViaOverlay(fallbackPage);
  await fallbackPage.waitForFunction(
    () => window.__IS_THIS_CAP_TEST__?.getState().stageStatus === 'active' &&
      Boolean(document.querySelector('[data-el="wai-badge"]'))
  );

  await expect.poll(async () => {
    const state = await fallbackPage.evaluate(() => window.__IS_THIS_CAP_TEST__.getState());
    return {
      hasBell: state.audioLog.some((e) => e.cueId === 'temple_bell' && e.mode === 'chime'),
      hasMonkAsk: state.audioLog.some((e) => e.cueId === 'monk_ask' && e.mode === 'speech')
    };
  }, { timeout: 8000 }).toEqual({ hasBell: true, hasMonkAsk: true });
  expect(fallbackPageErrors).toEqual([]);
  await fallbackContext.close();
});

test('shows Thai permission error panel and retry button when getUserMedia is denied, and recovers on retry', async ({ page }) => {
  await page.addInitScript(() => {
    let attempts = 0;
    const origMedia = navigator.mediaDevices;
    const origGetUserMedia = origMedia?.getUserMedia?.bind(origMedia);
    Object.defineProperty(navigator, 'mediaDevices', {
      configurable: true,
      value: {
        getUserMedia: (constraints) => {
          attempts += 1;
          if (attempts === 1) {
            return Promise.reject(new DOMException('Permission denied', 'NotAllowedError'));
          }
          if (origGetUserMedia) {
            return origGetUserMedia(constraints);
          }
          return Promise.resolve(new MediaStream());
        }
      }
    });
  });

  await jumpToStage5ViaOverlay(page);
  await page.waitForFunction(
    () => window.__IS_THIS_CAP_TEST__?.getState().stageStatus === 'permission-error'
  );

  const retryBtn = page.getByRole('button', { name: /ลองขอสิทธิ์อีกครั้ง/ });
  await expect(retryBtn).toBeVisible();
  await expect(page.getByText('ไม่ได้รับสิทธิ์ใช้งานกล้องหรือไมโครโฟน')).toBeVisible();

  await retryBtn.click();
  await page.waitForFunction(
    () => window.__IS_THIS_CAP_TEST__?.getState().stageStatus === 'active' &&
      Boolean(document.querySelector('[data-el="wai-badge"]'))
  );
  await expect(page.getByText('มนุสฺโสสิ ?')).toBeVisible();
});

test('completes full Stage 5 flow via Spacebar hold to #transition-view and supports Ctrl+Shift+D Reset Stage', async ({ page }) => {
  test.setTimeout(45_000);
  await jumpToStage5ViaOverlay(page);
  await page.waitForFunction(
    () => window.__IS_THIS_CAP_TEST__?.getState().stageStatus === 'active'
  );

  await expect(page.getByText('ด่านที่ 5 / 5')).toBeVisible();
  await expect(page.getByText('มนุสฺโสสิ ?')).toBeVisible();
  await expect(page.getByText('อามะ ภันเต')).toBeVisible();

  // Mirrored webcam feed & visible mic meter
  const video = page.locator('video').first();
  await expect(video).toBeVisible();
  const videoTransform = await video.evaluate((el) => getComputedStyle(el).transform);
  expect(videoTransform).toBe('matrix(-1, 0, 0, 1, 0, 0)');
  await expect(page.locator('[role="progressbar"]').first()).toBeVisible();

  // Hold Spacebar through Part 1 -> Part 2 (1/3, 2/3, 3/3) -> Part 3 -> #transition-view
  await page.keyboard.down('Space');

  await page.waitForFunction(
    () => window.__IS_THIS_CAP_TEST__?.getState().antiCheatState?.partIndex === 1,
    null,
    { timeout: 10_000 }
  );
  await expect(page.getByText('1/3')).toBeVisible();

  await page.waitForFunction(
    () => window.__IS_THIS_CAP_TEST__?.getState().antiCheatState?.repIndex === 1,
    null,
    { timeout: 10_000 }
  );
  await expect(page.getByText('2/3')).toBeVisible();

  await page.waitForFunction(
    () => window.__IS_THIS_CAP_TEST__?.getState().antiCheatState?.repIndex === 2,
    null,
    { timeout: 10_000 }
  );
  await expect(page.getByText('3/3')).toBeVisible();

  await page.waitForFunction(
    () => window.__IS_THIS_CAP_TEST__?.getState().antiCheatState?.partIndex === 2,
    null,
    { timeout: 10_000 }
  );
  await expect(page.getByText(/อะระหัง สัมมาสัมพุทโธ/)).toBeVisible();

  await page.waitForFunction(
    () => window.__IS_THIS_CAP_TEST__?.getState().stageStatus === 'completed' &&
      window.__IS_THIS_CAP_TEST__?.getState().view === 'transition',
    null,
    { timeout: 10_000 }
  );
  await page.keyboard.up('Space');

  await expect(page.locator('#transition-view')).toBeVisible();
  await expect(page.getByText('ผ่านด่านที่ 5 / 5')).toBeVisible();
  await expect(page.getByText('CERTIFIED: มนุสฺโส (NO CAP) ✅')).toBeVisible();

  // Re-enter Stage 5 via Ctrl+Shift+D, advance to Part 2 via Skip Part, and verify Reset Stage returns to Part 1 (0%, active)
  await openPresenterOverlay(page);
  await page.locator('#presenter-overlay [data-jump="stage5-manussosi"]').click();
  await page.waitForFunction(
    () => window.__IS_THIS_CAP_TEST__?.getState().stageStatus === 'active'
  );
  await page.locator('#presenter-overlay [data-action="skip-part"]').click();
  await expect.poll(() =>
    page.evaluate(() => window.__IS_THIS_CAP_TEST__.getState().antiCheatState?.partIndex)
  ).toBe(1);

  await page.locator('#presenter-overlay [data-action="reset-stage"]').click();
  await closePresenterOverlay(page);

  const resetState = await page.evaluate(() => window.__IS_THIS_CAP_TEST__.getState());
  expect(resetState.stageStatus).toBe('active');
  expect(resetState.antiCheatState.partIndex).toBe(0);
  expect(resetState.antiCheatState.partProgress).toBe(0);
  await expect(page.getByText('1/3')).toBeHidden();
});

test('enforces deterministic anti-cheat rules, audio cooldowns, and totalCaps once per warning episode via __IS_THIS_CAP_TEST__', async ({ page }) => {
  await jumpToStage5ViaOverlay(page);
  await page.waitForFunction(
    () => window.__IS_THIS_CAP_TEST__?.getState().stageStatus === 'active'
  );

  // 1. Voice-only without wai -> progress remains 0, CAP! warning visible, totalCaps increments once per episode
  await page.evaluate(() => {
    window.__IS_THIS_CAP_TEST__.setSignals({ isWai: false, isChanting: true, micLevel: 70 });
    window.__IS_THIS_CAP_TEST__.advanceTimeMs(1500);
    window.__IS_THIS_CAP_TEST__.advanceTimeMs(500);
  });
  await expect(page.getByText('CAP! 🧢 มืออยู่ไหน? กรุณาพนมมือให้เรียบร้อยก่อนสวด!')).toBeVisible();
  let state = await page.evaluate(() => window.__IS_THIS_CAP_TEST__.getState());
  expect(state.antiCheatState.partProgress).toBe(0);
  expect(state.totalCaps).toBe(1);

  // 2. Dual active -> drops wai -> progress halted, CAP! hands-dropped banner, totalCaps increments to 2, monk_hands_down cooldown (>=3s)
  await page.evaluate(() => {
    window.__IS_THIS_CAP_TEST__.setSignals({ isWai: true, isChanting: true, micLevel: 75 });
    window.__IS_THIS_CAP_TEST__.advanceTimeMs(800);
  });
  const progressBeforeDrop = await page.evaluate(
    () => window.__IS_THIS_CAP_TEST__.getState().antiCheatState.partProgress
  );
  expect(progressBeforeDrop).toBeGreaterThan(0);

  await page.evaluate(() => {
    window.__IS_THIS_CAP_TEST__.setSignals({ isWai: false, isChanting: true, micLevel: 75 });
    window.__IS_THIS_CAP_TEST__.advanceTimeMs(100);
    window.__IS_THIS_CAP_TEST__.advanceTimeMs(100);
  });
  await expect(page.getByText('CAP! 🧢 มือตก! ตั้งใจสวดหน่อย หรือคุณคือพญานาคปลอมตัวมา?')).toBeVisible();

  state = await page.evaluate(() => window.__IS_THIS_CAP_TEST__.getState());
  expect(state.antiCheatState.partProgress).toBe(progressBeforeDrop);
  expect(state.totalCaps).toBe(2);
  await expect.poll(async () => {
    const current = await page.evaluate(() => window.__IS_THIS_CAP_TEST__.getState());
    return current.audioLog.filter((e) => e.cueId === 'monk_hands_down').length;
  }).toBe(1);

  // Drop again within <3s cooldown -> no second monk_hands_down, new HANDS_DROPPED episode still increments totalCaps to 3
  await page.evaluate(() => {
    window.__IS_THIS_CAP_TEST__.setSignals({ isWai: true, isChanting: true, micLevel: 75 });
    window.__IS_THIS_CAP_TEST__.advanceTimeMs(500);
    window.__IS_THIS_CAP_TEST__.setSignals({ isWai: false, isChanting: true, micLevel: 75 });
    window.__IS_THIS_CAP_TEST__.advanceTimeMs(100);
  });
  await expect.poll(async () => {
    const current = await page.evaluate(() => window.__IS_THIS_CAP_TEST__.getState());
    return current.audioLog.filter((e) => e.cueId === 'monk_hands_down').length;
  }).toBe(1);
  state = await page.evaluate(() => window.__IS_THIS_CAP_TEST__.getState());
  expect(state.totalCaps).toBe(3);

  // Drop again after >=3s cooldown -> second monk_hands_down logged, totalCaps increments to 4
  await page.evaluate(() => {
    window.__IS_THIS_CAP_TEST__.setSignals({ isWai: true, isChanting: true, micLevel: 75 });
    window.__IS_THIS_CAP_TEST__.advanceTimeMs(2600);
    window.__IS_THIS_CAP_TEST__.setSignals({ isWai: false, isChanting: true, micLevel: 75 });
    window.__IS_THIS_CAP_TEST__.advanceTimeMs(100);
  });
  await expect.poll(async () => {
    const current = await page.evaluate(() => window.__IS_THIS_CAP_TEST__.getState());
    return current.audioLog.filter((e) => e.cueId === 'monk_hands_down').length;
  }).toBe(2);
  state = await page.evaluate(() => window.__IS_THIS_CAP_TEST__.getState());
  expect(state.totalCaps).toBe(4);

  // 3. Silent wai > 3.5s -> nudge visible, monk_too_quiet logged with 5s cooldown, totalCaps stays 4 (nudge is not a CAP)
  await page.evaluate(() => {
    window.__IS_THIS_CAP_TEST__.setSignals({ isWai: true, isChanting: false, micLevel: 5 });
    window.__IS_THIS_CAP_TEST__.advanceTimeMs(3600);
  });
  await expect(page.getByText('พนมมือสวยแล้ว... แต่สวดในใจระบบไม่ได้ยินครับ กรุณาออกเสียง!')).toBeVisible();
  state = await page.evaluate(() => window.__IS_THIS_CAP_TEST__.getState());
  expect(state.totalCaps).toBe(4);

  await expect.poll(async () => {
    const current = await page.evaluate(() => window.__IS_THIS_CAP_TEST__.getState());
    return current.audioLog.filter((e) => e.cueId === 'monk_too_quiet').length;
  }).toBe(1);

  await page.evaluate(() => {
    window.__IS_THIS_CAP_TEST__.advanceTimeMs(3000);
  });
  await expect.poll(async () => {
    const current = await page.evaluate(() => window.__IS_THIS_CAP_TEST__.getState());
    return current.audioLog.filter((e) => e.cueId === 'monk_too_quiet').length;
  }).toBe(1);

  await page.evaluate(() => {
    window.__IS_THIS_CAP_TEST__.advanceTimeMs(2100);
  });
  await expect.poll(async () => {
    const current = await page.evaluate(() => window.__IS_THIS_CAP_TEST__.getState());
    return current.audioLog.filter((e) => e.cueId === 'monk_too_quiet').length;
  }).toBe(2);
});

test('supports Ctrl+Shift+D Presenter Overlay (scale 75%-150% zero overflow on 1280x720 & 375x812, Skip Part, Reset Stage)', async ({ page }) => {
  await jumpToStage5ViaOverlay(page, { keepOverlay: true });
  await page.waitForFunction(
    () => window.__IS_THIS_CAP_TEST__?.getState().stageStatus === 'active'
  );

  // Toggle visibility via Ctrl+Shift+D
  await expect(page.locator('#presenter-overlay')).toBeVisible();
  await page.keyboard.press('Control+Shift+KeyD');
  await expect(page.locator('#presenter-overlay')).toBeHidden();
  await page.keyboard.press('Control+Shift+KeyD');
  await expect(page.locator('#presenter-overlay')).toBeVisible();

  // Cycle scales 75%, 100%, 125%, 150% and verify zero horizontal overflow on 1280x720
  for (const pct of ['75%', '100%', '125%', '150%']) {
    await page.locator('#presenter-overlay').getByRole('button', { name: pct, exact: true }).click();
    const layout = await page.evaluate(() => ({
      scale: window.__IS_THIS_CAP_TEST__.getState().demoScale,
      scrollWidth: document.documentElement.scrollWidth,
      innerWidth: window.innerWidth
    }));
    expect(layout.scale).toBe(Number.parseInt(pct, 10) / 100);
    expect(layout.scrollWidth, `Horizontal overflow at ${pct}`).toBeLessThanOrEqual(layout.innerWidth);
  }

  // Verify zero horizontal overflow on 375x812 mobile viewport at 150%
  await page.setViewportSize({ width: 375, height: 812 });
  await page.locator('#presenter-overlay').getByRole('button', { name: '150%', exact: true }).click();
  await closePresenterOverlay(page);
  const mobileLayout = await page.evaluate(() => ({
    scale: window.__IS_THIS_CAP_TEST__.getState().demoScale,
    scrollWidth: document.documentElement.scrollWidth,
    innerWidth: window.innerWidth
  }));
  expect(mobileLayout.scale).toBe(1.5);
  expect(mobileLayout.scrollWidth, 'Horizontal overflow on 375x812 at 150%').toBeLessThanOrEqual(mobileLayout.innerWidth);
  await page.setViewportSize({ width: 1280, height: 720 });

  // Reset scale to 100% and test Skip Part -> Part 2 -> Reset Stage -> Part 1
  await openPresenterOverlay(page);
  await page.locator('#presenter-overlay').getByRole('button', { name: '100%', exact: true }).click();
  await page.locator('#presenter-overlay [data-action="skip-part"]').click();
  let state = await page.evaluate(() => window.__IS_THIS_CAP_TEST__.getState());
  expect(state.antiCheatState.partIndex).toBe(1);

  await page.locator('#presenter-overlay [data-action="reset-stage"]').click();
  state = await page.evaluate(() => window.__IS_THIS_CAP_TEST__.getState());
  expect(state.antiCheatState.partIndex).toBe(0);
  expect(state.stageStatus).toBe('active');
});
