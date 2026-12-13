import { test, expect } from '@playwright/test';

async function assertMinimalUiNoClutter(page) {
  await expect(page.locator('.app-topbar')).toHaveCount(0);
  await expect(page.locator('#demo-toggle-btn')).toHaveCount(0);
  await expect(page.locator('#demo-controls')).toHaveCount(0);
  await expect(page.locator('#presenter-overlay')).toBeHidden();
  await expect(page.locator('#presenter-overlay')).not.toBeVisible();
}

async function installMediaSpy(page) {
  await page.addInitScript(() => {
    const spy = {
      calls: 0,
      stoppedTracks: 0
    };
    window.__MEDIA_SPY__ = spy;

    const origMedia = navigator.mediaDevices;
    const origGetUserMedia = origMedia?.getUserMedia?.bind(origMedia);
    if (!origMedia || !origGetUserMedia) return;

    Object.defineProperty(navigator, 'mediaDevices', {
      configurable: true,
      value: {
        ...origMedia,
        getUserMedia: async (constraints) => {
          spy.calls += 1;
          const stream = await origGetUserMedia(constraints);
          for (const track of stream.getTracks()) {
            const origStop = track.stop.bind(track);
            track.stop = () => {
              spy.stoppedTracks += 1;
              return origStop();
            };
          }
          return stream;
        }
      }
    });
  });
}

test('full 5-stage progression (Entry -> 1 -> 2 -> 3 -> 4 -> 5 -> Victory -> Play Again) with minimal UI, lazy getUserMedia, Roblox Skip traps, and zero errors', async ({ page }) => {
  test.setTimeout(60_000);
  const consoleErrors = [];
  const pageErrors = [];
  const failedResponses = [];

  page.on('console', (msg) => {
    if (msg.type() === 'error') consoleErrors.push(msg.text());
  });
  page.on('pageerror', (err) => pageErrors.push(err.message));
  page.on('response', (res) => {
    if (res.status() >= 400) failedResponses.push(`${res.status()} ${res.url()}`);
  });

  await installMediaSpy(page);
  await page.goto('/');

  // Entry minimal UI & 0 getUserMedia calls
  await assertMinimalUiNoClutter(page);
  await expect(page.locator('#entry-view')).toBeVisible();
  expect(await page.evaluate(() => window.__MEDIA_SPY__.calls)).toBe(0);

  await page.locator('#entry-verify-btn').click();
  await page.waitForFunction(
    () => window.__IS_THIS_CAP_TEST__?.getState().stageId === 'stage1-homophone-grid'
  );

  // ---------------- STAGE 1: Thai Homophone Grid ----------------
  await assertMinimalUiNoClutter(page);
  expect(await page.evaluate(() => window.__MEDIA_SPY__.calls)).toBe(0);
  await expect(page.locator('#stage-mount').getByText('ด่านที่ 1 / 5', { exact: true })).toBeVisible();

  // Roblox Modal: Escape closes without CAP
  await page.locator('[data-action="open-skip-modal"]').click();
  await expect(page.locator('.roblox-modal[role="dialog"]')).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(page.locator('.roblox-modal[role="dialog"]')).toBeHidden();
  expect(await page.evaluate(() => window.__IS_THIS_CAP_TEST__.getState().totalCaps)).toBe(0);

  // Roblox Modal Attempt 1: Buy increments totalCaps (1) & skipAttempts (1), shows roast 1
  await page.locator('[data-action="open-skip-modal"]').click();
  await page.locator('[data-action="roblox-buy"]').click();
  await expect(page.locator('#roblox-roast-banner')).toBeVisible();
  await expect(page.locator('#roblox-roast-banner')).toContainText('เงินในบัญชียังมี 0 R$');
  expect(await page.evaluate(() => window.__IS_THIS_CAP_TEST__.getState().totalCaps)).toBe(1);

  // Refresh clears roast banner & selections without adding CAP
  await page.locator('[data-action="refresh"]').click();
  await expect(page.locator('#roblox-roast-banner')).toBeHidden();
  expect(await page.evaluate(() => window.__IS_THIS_CAP_TEST__.getState().totalCaps)).toBe(1);

  // Select ร.ด. decoy trap -> CAP! (totalCaps = 2)
  await page.locator('[data-tile-id="rot-rd-cadet"]').click();
  await page.locator('[data-action="verify"]').click();
  await expect(page.locator('#stage-mount [data-el="stage-banner"]')).toContainText('รักษาดินแดน');
  expect(await page.evaluate(() => window.__IS_THIS_CAP_TEST__.getState().totalCaps)).toBe(2);

  // Deselect trap, select exact 3 รด targets -> Win Stage 1
  await page.locator('[data-tile-id="rot-rd-cadet"]').click();
  await page.locator('[data-tile-id="rot-water-plants"]').click();
  await page.locator('[data-tile-id="rot-conch"]').click();
  await page.locator('[data-tile-id="rot-rain-roof"]').click();
  await page.locator('[data-action="verify"]').click();

  await expect(page.locator('#transition-view')).toBeVisible();
  await expect(page.getByText('ผ่านด่านที่ 1 / 5')).toBeVisible();
  await expect(page.getByText('CERTIFIED: NO CAP ✅')).toBeVisible();
  await page.locator('#transition-view [data-action="next-stage"]').click();

  // ---------------- STAGE 2: Reverse IQ Test ----------------
  await page.waitForFunction(
    () => window.__IS_THIS_CAP_TEST__?.getState().stageId === 'stage2-reverse-iq'
  );
  await assertMinimalUiNoClutter(page);
  expect(await page.evaluate(() => window.__MEDIA_SPY__.calls)).toBe(0);
  await expect(page.locator('.math-problem-box math').first()).toBeVisible();

  // High-precision decimal CAP (totalCaps = 3, failOrTimeoutCount = 1)
  await page.locator('[data-el="answer-input"]').fill('3.14159265358979');
  await page.locator('#stage-mount [data-action="verify"]').click();
  await expect(page.locator('#stage-mount [data-el="feedback-banner"]')).toContainText('ทศนิยม 14 ตำแหน่ง');
  expect(await page.evaluate(() => window.__IS_THIS_CAP_TEST__.getState().totalCaps)).toBe(3);

  // Pause via P key -> advanceTimeMs(5000) keeps remainingMs frozen; Roblox modal pause preserves manualPaused
  await page.keyboard.press('KeyP');
  await expect(page.locator('[data-el="paused-badge"]')).toBeVisible();
  const remainingBeforeAdvance = await page.evaluate(() => window.__IS_THIS_CAP_TEST__.getState().stageState.remainingMs);
  await page.evaluate(() => window.__IS_THIS_CAP_TEST__.advanceTimeMs(5000));
  expect(await page.evaluate(() => window.__IS_THIS_CAP_TEST__.getState().stageState.remainingMs)).toBe(remainingBeforeAdvance);

  // Roblox Modal Attempt 2 while manualPaused=true -> modalPaused activates & closes cleanly while manualPaused stays true
  await page.locator('[data-action="open-skip-modal"]').click();
  await expect(page.locator('.roblox-modal[role="dialog"]')).toBeVisible();
  expect(await page.evaluate(() => window.__IS_THIS_CAP_TEST__.getState().stageState.modalPaused)).toBe(true);
  await page.locator('[data-action="roblox-buy"]').click();
  await expect(page.locator('#roblox-roast-banner')).toContainText('Pay-to-Win ใช้กับเว็บนี้ไม่ได้');
  expect(await page.evaluate(() => window.__IS_THIS_CAP_TEST__.getState().totalCaps)).toBe(4);
  expect(await page.evaluate(() => window.__IS_THIS_CAP_TEST__.getState().stageState.manualPaused)).toBe(true);

  // Unpause via P key and trigger 2 timeouts -> failOrTimeoutCount = 3 -> escalation hint visible
  await page.keyboard.press('KeyP');
  await expect(page.locator('[data-el="paused-badge"]')).toBeHidden();
  await page.evaluate(() => {
    window.__IS_THIS_CAP_TEST__.advanceTimeMs(10_000);
    window.__IS_THIS_CAP_TEST__.advanceTimeMs(10_000);
  });
  await expect(page.locator('#stage-mount [data-el="feedback-banner"]')).toContainText('หมดเวลา!');
  await expect(page.locator('#stage-mount [data-el="feedback-banner"]')).toContainText('ปล. มนุษย์ปกติเขาไม่มานั่งคำนวณแรงลูกชิ้นปิ้งกันหรอกนะ...');
  await expect(page.locator('[data-action="give-up"]')).toHaveAttribute('data-hint-active', 'true');
  // Pure timeouts must not add CAPs
  expect(await page.evaluate(() => window.__IS_THIS_CAP_TEST__.getState().totalCaps)).toBe(4);

  // Submit Thai give-up phrase -> Win Stage 2
  await page.locator('[data-el="answer-input"]').fill('ยอมแพ้');
  await page.locator('#stage-mount [data-action="verify"]').click();
  await expect(page.locator('#transition-view')).toBeVisible();
  await expect(page.getByText('ผ่านด่านที่ 2 / 5')).toBeVisible();
  await page.locator('#transition-view [data-action="next-stage"]').click();

  // ---------------- STAGE 3: The Human Alarm ----------------
  await page.waitForFunction(
    () => window.__IS_THIS_CAP_TEST__?.getState().stageId === 'stage3-human-alarm'
  );
  await assertMinimalUiNoClutter(page);
  expect(await page.evaluate(() => window.__MEDIA_SPY__.calls)).toBe(0);

  // Roblox Modal Attempt 3+ -> repeated roast, totalCaps = 5
  await page.locator('[data-action="open-skip-modal"]').click();
  await page.locator('[data-action="roblox-buy"]').click();
  await expect(page.locator('#roblox-roast-banner')).toContainText('เอาตังค์ไปซื้อข้าวกินก่อนไหม?');
  expect(await page.evaluate(() => window.__IS_THIS_CAP_TEST__.getState().totalCaps)).toBe(5);

  // Decoy button CAP (totalCaps = 6)
  await page.locator('[data-action="decoy-first-alarm"]').click();
  await expect(page.locator('#stage-mount [data-el="stage-banner"]')).toContainText('ขี้โม้');
  expect(await page.evaluate(() => window.__IS_THIS_CAP_TEST__.getState().totalCaps)).toBe(6);

  // Enable 3 alarms -> verify -> CAP (totalCaps = 7)
  const alarmBtns = page.locator('#stage-mount [data-alarm-id]');
  for (let i = 0; i < 3; i += 1) {
    await alarmBtns.nth(i).click();
  }
  await page.locator('#stage-mount [data-action="verify"]').click();
  await expect(page.locator('#stage-mount [data-el="stage-banner"]')).toContainText('แค่ 3 อันยังน้อยไป');
  expect(await page.evaluate(() => window.__IS_THIS_CAP_TEST__.getState().totalCaps)).toBe(7);

  // Enable 3 more (6/6) -> verify -> Win Stage 3
  for (let i = 3; i < 6; i += 1) {
    await alarmBtns.nth(i).click();
  }
  await expect(page.locator('[data-el="alarm-counter"]')).toContainText('6 / 6');
  await page.locator('#stage-mount [data-action="verify"]').click();
  await expect(page.locator('#transition-view')).toBeVisible();
  await expect(page.getByText('ผ่านด่านที่ 3 / 5')).toBeVisible();
  await page.locator('#transition-view [data-action="next-stage"]').click();

  // ---------------- STAGE 4: The Fake X Boss Fight ----------------
  await page.waitForFunction(
    () => window.__IS_THIS_CAP_TEST__?.getState().stageId === 'stage4-fake-x-boss'
  );
  await assertMinimalUiNoClutter(page);
  expect(await page.evaluate(() => window.__MEDIA_SPY__.calls)).toBe(0);

  // Advance 500ms -> 3 initial ads spawn
  await page.evaluate(() => window.__IS_THIS_CAP_TEST__.advanceTimeMs(500));
  await expect(page.locator('.fake-ad-card')).toHaveCount(3);

  // Click fake-x -> CAP (totalCaps = 8), Hydra spawns 1 (4 ads)
  await page.locator('.fake-ad-card').last().locator('[data-ad-action="fake-x"]').click();
  await expect(page.locator('.fake-ad-card')).toHaveCount(4);
  expect(await page.evaluate(() => window.__IS_THIS_CAP_TEST__.getState().totalCaps)).toBe(8);

  // Click fake-cta -> CAP (totalCaps = 9), Hydra spawns 1 (5 ads)
  await page.locator('.fake-ad-card').last().locator('[data-ad-action="fake-cta"]').first().click();
  await expect(page.locator('.fake-ad-card')).toHaveCount(5);
  expect(await page.evaluate(() => window.__IS_THIS_CAP_TEST__.getState().totalCaps)).toBe(9);

  // Pointer drag top ad off-center on desktop
  const topAd = page.locator('.fake-ad-card').last();
  const topAdBody = topAd.locator('.fake-ad-body');
  await topAdBody.scrollIntoViewIfNeeded();
  const beforeDragLeft = await topAd.evaluate((el) => parseFloat(el.style.left));
  const box = await topAdBody.boundingBox();
  await page.mouse.move(box.x + box.width * 0.5, box.y + box.height * 0.5);
  await page.mouse.down();
  await page.mouse.move(box.x + box.width * 0.5 + 180, box.y + box.height * 0.5 - 80, { steps: 5 });
  await page.mouse.up();
  const afterDragLeft = await topAd.evaluate((el) => parseFloat(el.style.left));
  expect(afterDragLeft).not.toBe(beforeDragLeft);

  // Close all ads via real-close link -> click VERIFY -> Win Stage 4
  while ((await page.locator('.fake-ad-card').count()) > 0) {
    await page.locator('.fake-ad-card').last().locator('[data-ad-action="real-close"]').click();
  }
  await page.locator('[data-action="boss-verify"]').click();
  await expect(page.locator('#transition-view')).toBeVisible();
  await expect(page.getByText('ผ่านด่านที่ 4 / 5')).toBeVisible();
  await page.locator('#transition-view [data-action="next-stage"]').click();

  // ---------------- STAGE 5: มนุสฺโสสิ (Lazy getUserMedia) ----------------
  await page.waitForFunction(
    () => window.__IS_THIS_CAP_TEST__?.getState().stageId === 'stage5-manussosi' &&
      window.__IS_THIS_CAP_TEST__?.getState().stageStatus === 'active' &&
      Boolean(document.querySelector('[data-el="wai-badge"]'))
  );
  await assertMinimalUiNoClutter(page);
  expect(await page.evaluate(() => window.__MEDIA_SPY__.calls)).toBe(1);

  // Spacebar MUST be suppressed while Roblox Skip Modal is open
  await page.locator('[data-action="open-skip-modal"]').click();
  await expect(page.locator('.roblox-modal[role="dialog"]')).toBeVisible();
  await page.keyboard.down('Space');
  await page.waitForTimeout(250);
  await page.keyboard.up('Space');
  expect(
    await page.evaluate(() => window.__IS_THIS_CAP_TEST__.getState().antiCheatState.partProgress)
  ).toBe(0);
  await page.keyboard.press('Escape');
  await expect(page.locator('.roblox-modal[role="dialog"]')).toBeHidden();
  await page.evaluate(() => document.activeElement?.blur?.());

  // Complete Stage 5 via Spacebar hold -> #transition-view preserves completion audio & stops tracks
  await page.keyboard.down('Space');
  await page.waitForFunction(
    () => window.__IS_THIS_CAP_TEST__?.getState().stageStatus === 'completed' &&
      window.__IS_THIS_CAP_TEST__?.getState().view === 'transition',
    null,
    { timeout: 30_000 }
  );
  await page.keyboard.up('Space');

  await expect(page.locator('#transition-view')).toBeVisible();
  await expect(page.getByText('ผ่านด่านที่ 5 / 5')).toBeVisible();
  await expect(page.getByText('CERTIFIED: มนุสฺโส (NO CAP) ✅')).toBeVisible();

  const spyAfterStage5 = await page.evaluate(() => window.__MEDIA_SPY__);
  expect(spyAfterStage5.stoppedTracks).toBeGreaterThan(0);
  await expect.poll(async () => {
    const audioLog = await page.evaluate(() => window.__IS_THIS_CAP_TEST__.getState().audioLog);
    return {
      hasBell: audioLog.some((e) => e.cueId === 'temple_bell'),
      hasPass: audioLog.some((e) => e.cueId === 'monk_pass')
    };
  }).toEqual({ hasBell: true, hasPass: true });

  const expectedVictoryCaps = await page.evaluate(() => window.__IS_THIS_CAP_TEST__.getState().totalCaps);
  expect(expectedVictoryCaps).toBeGreaterThanOrEqual(9);

  await page.locator('#transition-view [data-action="next-stage"]').click();

  // ---------------- VICTORY -> PLAY AGAIN ----------------
  await expect(page.locator('#victory-view')).toBeVisible();
  await assertMinimalUiNoClutter(page);
  await expect(page.getByText('🏆 ULTIMATE CERTIFIED: 100% HUMAN (NO CAP) ✅')).toBeVisible();
  await expect(page.locator('[data-el="victory-caps"]')).toHaveText(String(expectedVictoryCaps));
  await expect(page.locator('[data-el="victory-time"]')).toHaveText(/^\d{2}:\d{2}$/);

  await page.locator('#victory-play-again-btn').click();
  await expect(page.locator('#entry-view')).toBeVisible();
  const afterPlayAgain = await page.evaluate(() => window.__IS_THIS_CAP_TEST__.getState());
  expect(afterPlayAgain.view).toBe('entry');
  expect(afterPlayAgain.totalCaps).toBe(0);
  expect(afterPlayAgain.skipAttempts).toBe(0);
  expect(afterPlayAgain.totalTimeMs).toBe(0);

  expect(consoleErrors, `consoleErrors: ${consoleErrors.join('; ')}`).toEqual([]);
  expect(pageErrors, `pageErrors: ${pageErrors.join('; ')}`).toEqual([]);
  expect(failedResponses, `failedResponses: ${failedResponses.join('; ')}`).toEqual([]);
});

test('Ctrl+Shift+D Presenter Overlay controls, Stage 2/4/5 tools, and zero overflow across 75%-150% scale on 1280x720 & 375x812', async ({ page }) => {
  await installMediaSpy(page);
  await page.goto('/');

  // Toggle open/close with Ctrl+Shift+D, Escape, and ×
  await expect(page.locator('#presenter-overlay')).toBeHidden();
  await page.keyboard.press('Control+Shift+KeyD');
  await expect(page.locator('#presenter-overlay')).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(page.locator('#presenter-overlay')).toBeHidden();

  await page.keyboard.press('Control+Shift+KeyD');
  await expect(page.locator('#presenter-overlay')).toBeVisible();
  await page.locator('#presenter-overlay [data-action="close-overlay"]').click();
  await expect(page.locator('#presenter-overlay')).toBeHidden();

  // Jump to Stage 2 -> verify MathML zero overflow across 75%-150% on 1280x720 & 375x812 + Pause Timer tool
  await page.keyboard.press('Control+Shift+KeyD');
  await page.locator('#presenter-overlay [data-jump="stage2-reverse-iq"]').click();
  await page.waitForFunction(() => window.__IS_THIS_CAP_TEST__?.getState().stageId === 'stage2-reverse-iq');
  expect(await page.evaluate(() => window.__MEDIA_SPY__.calls)).toBe(0);

  const pauseToolBtn = page.locator('#presenter-overlay [data-action="toggle-pause"]');
  await expect(pauseToolBtn).toBeVisible();
  await pauseToolBtn.click();
  expect(await page.evaluate(() => window.__IS_THIS_CAP_TEST__.getState().stageState.manualPaused)).toBe(true);

  for (const pct of ['75%', '100%', '125%', '150%']) {
    await page.locator('#presenter-overlay').getByRole('button', { name: pct, exact: true }).click();
    const layout = await page.evaluate(() => ({
      scrollWidth: document.documentElement.scrollWidth,
      innerWidth: window.innerWidth
    }));
    expect(layout.scrollWidth, `Stage 2 overflow on 1280x720 at ${pct}`).toBeLessThanOrEqual(layout.innerWidth);
  }

  await page.setViewportSize({ width: 375, height: 812 });
  await page.locator('#presenter-overlay').getByRole('button', { name: '150%', exact: true }).click();
  await page.locator('#presenter-overlay [data-action="close-overlay"]').click();
  const mobileStage2 = await page.evaluate(() => ({
    scrollWidth: document.documentElement.scrollWidth,
    innerWidth: window.innerWidth
  }));
  expect(mobileStage2.scrollWidth, 'Stage 2 overflow on 375x812 at 150%').toBeLessThanOrEqual(mobileStage2.innerWidth);

  // Jump to Stage 4 on 375x812 @ 150% scale -> verify scaled pointer drag + Clear Ads + zero overflow
  await page.keyboard.press('Control+Shift+KeyD');
  await page.locator('#presenter-overlay [data-jump="stage4-fake-x-boss"]').click();
  await page.waitForFunction(() => window.__IS_THIS_CAP_TEST__?.getState().stageId === 'stage4-fake-x-boss');
  await page.evaluate(() => window.__IS_THIS_CAP_TEST__.advanceTimeMs(500));
  await page.locator('#presenter-overlay [data-action="close-overlay"]').click();

  await expect(page.locator('.fake-ad-card')).toHaveCount(3);
  const mobileAd = page.locator('.fake-ad-card').last();
  const mobileAdBody = mobileAd.locator('.fake-ad-body');
  await mobileAdBody.scrollIntoViewIfNeeded();
  const beforeMobileDrag = await mobileAd.evaluate((el) => ({
    left: parseFloat(el.style.left),
    top: parseFloat(el.style.top)
  }));
  const mobileBox = await mobileAdBody.boundingBox();
  await page.mouse.move(mobileBox.x + mobileBox.width * 0.5, mobileBox.y + mobileBox.height * 0.5);
  await page.mouse.down();
  await page.mouse.move(mobileBox.x + mobileBox.width * 0.5 + 45, mobileBox.y + mobileBox.height * 0.5 - 60, { steps: 5 });
  await page.mouse.up();
  const afterMobileDrag = await mobileAd.evaluate((el) => ({
    left: parseFloat(el.style.left),
    top: parseFloat(el.style.top)
  }));
  expect(afterMobileDrag.left).toBeGreaterThan(beforeMobileDrag.left);
  expect(afterMobileDrag.top).toBeLessThan(beforeMobileDrag.top);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);

  await page.setViewportSize({ width: 1280, height: 720 });
  await page.keyboard.press('Control+Shift+KeyD');
  await page.locator('#presenter-overlay').getByRole('button', { name: '100%', exact: true }).click();
  await page.locator('#presenter-overlay [data-action="clear-ads"]').click();
  await expect(page.locator('.fake-ad-card')).toHaveCount(0);

  // Regression: when both #presenter-overlay and Roblox Skip Modal are open, first Escape closes ONLY Roblox modal; second Escape closes #presenter-overlay
  await page.locator('#stage-mount [data-action="open-skip-modal"]').click();
  await expect(page.locator('.roblox-modal[role="dialog"]')).toBeVisible();
  await expect(page.locator('#presenter-overlay')).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(page.locator('.roblox-modal[role="dialog"]')).toBeHidden();
  await expect(page.locator('#presenter-overlay')).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(page.locator('#presenter-overlay')).toBeHidden();
  await page.keyboard.press('Control+Shift+KeyD');
  await expect(page.locator('#presenter-overlay')).toBeVisible();

  // Force Pass Stage 4 -> Transition -> Force Pass Transition -> Stage 5 (getUserMedia called once)
  await page.locator('#presenter-overlay [data-action="force-pass"]').click();
  await expect(page.locator('#transition-view')).toBeVisible();
  await page.locator('#presenter-overlay [data-action="force-pass"]').click();
  await page.waitForFunction(
    () => window.__IS_THIS_CAP_TEST__?.getState().stageId === 'stage5-manussosi' &&
      window.__IS_THIS_CAP_TEST__?.getState().stageStatus === 'active' &&
      Boolean(document.querySelector('[data-el="wai-badge"]'))
  );
  expect(await page.evaluate(() => window.__MEDIA_SPY__.calls)).toBe(1);

  // Stage 5 tools: blur focused overlay button so Spacebar simulation is not blocked by button focus, then verify #demo-space-badge & Skip Part
  await page.evaluate(() => document.activeElement?.blur?.());
  const spaceBadge = page.locator('#demo-space-badge');
  await expect(spaceBadge).toHaveText('Spacebar: Hold to Simulate');
  await page.keyboard.down('Space');
  await expect(spaceBadge).toHaveText('Spacebar: Simulating Wai + Chant');
  await page.keyboard.up('Space');
  await expect(spaceBadge).toHaveText('Spacebar: Hold to Simulate');

  await page.locator('#presenter-overlay [data-action="skip-part"]').click();
  expect(await page.evaluate(() => window.__IS_THIS_CAP_TEST__.getState().antiCheatState.partIndex)).toBe(1);

  // Jump Win -> Victory with valid 00:00+ time -> Jump Start -> Entry
  await page.locator('#presenter-overlay [data-jump="victory"]').click();
  await expect(page.locator('#victory-view')).toBeVisible();
  await expect(page.locator('[data-el="victory-time"]')).toHaveText(/^\d{2}:\d{2}$/);
  await page.locator('#presenter-overlay [data-jump="entry"]').click();
  await expect(page.locator('#entry-view')).toBeVisible();
});
