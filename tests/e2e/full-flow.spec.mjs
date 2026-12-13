// @ts-check
import { test, expect } from '@playwright/test';
import {
  STAGE1_ESCALATION_HINT,
  createStage1State,
  evaluateStage1Answer,
  stepStage1Timer
} from '../../src/stages/stage1-reverse-iq/logic.js';
import {
  ALARM_ITEMS,
  STAGE2_HINT_MESSAGE,
  createStage2State,
  evaluateStage2Decoy,
  evaluateStage2GiveUp,
  evaluateStage2Verify,
  toggleAlarm
} from '../../src/stages/stage2-human-alarm/logic.js';
import {
  STAGE3_HINT_MESSAGE,
  createStage3State,
  triggerFakeCta,
  triggerFakeX,
  triggerGiveUpCap
} from '../../src/stages/stage3-fake-x-boss/logic.js';
import { ANTI_CHEAT_MESSAGES, STAGE4_PASS_MESSAGE } from '../../src/stages/stage4-manussosi/anti-cheat.js';

const DESKTOP = { width: 1280, height: 720 };
const MOBILE = { width: 375, height: 812 };
const SCALES = ['0.75', '1', '1.25', '1.5'];
const NUMERIC_CAP = '3.14159265358979';
const GUESS_CAP = 'abc';
const EXTRA_WRONG_GUESSES = ['42', 'xyz', '-1', '???'];
const GIVE_UP_ANSWER = 'ยอมแพ้';
const CERTIFIED_STAMP = 'CERTIFIED: มนุสฺโส (NO CAP) ✅';
const NEUTRAL_SIGNALS = {
  isWai: false,
  isChanting: false,
  micLevel: 0,
  handCount: 0,
  detectorStatus: 'ready'
};
const ALWAYS_IGNORED = [/\/favicon\.ico(\?|$)/i];

test.use({ viewport: DESKTOP });

function trackPage(page, { ignore = [] } = {}) {
  const patterns = [...ALWAYS_IGNORED, ...ignore];
  const isIgnored = (url = '') => patterns.some((re) => re.test(url));
  const consoleErrors = [];
  const pageErrors = [];
  const httpErrors = [];
  const responses = [];

  page.on('console', (msg) => {
    if (msg.type() !== 'error') return;
    if (isIgnored(msg.location()?.url)) return;
    consoleErrors.push(msg.text());
  });
  page.on('pageerror', (err) => pageErrors.push(String(err?.message ?? err)));
  page.on('response', (res) => {
    responses.push({ url: res.url(), status: res.status() });
    if (res.status() >= 400 && !isIgnored(res.url())) {
      httpErrors.push(`${res.status()} ${res.url()}`);
    }
  });

  return {
    responses,
    expectClean() {
      expect(consoleErrors, 'console errors').toEqual([]);
      expect(pageErrors, 'page errors').toEqual([]);
      expect(httpErrors, 'HTTP responses >= 400').toEqual([]);
    }
  };
}

async function installMediaSpy(page, { deny = false } = {}) {
  await page.addInitScript(({ denyInit }) => {
    const spy = { calls: 0, lastConstraints: null, stoppedTracks: 0, deny: denyInit };
    Object.defineProperty(window, '__MEDIA_SPY__', { value: spy, configurable: true });

    if (!navigator.mediaDevices) {
      Object.defineProperty(navigator, 'mediaDevices', { value: {}, configurable: true });
    }
    const md = navigator.mediaDevices;
    const original = typeof md.getUserMedia === 'function' ? md.getUserMedia.bind(md) : null;

    const syntheticStream = () => {
      const canvas = document.createElement('canvas');
      canvas.width = 640;
      canvas.height = 480;
      const ctx = canvas.getContext('2d');
      if (ctx) {
        ctx.fillStyle = '#777';
        ctx.fillRect(0, 0, canvas.width, canvas.height);
      }
      const stream = canvas.captureStream(15);
      try {
        const AC = window.AudioContext || window.webkitAudioContext;
        const ac = new AC();
        const osc = ac.createOscillator();
        const dest = ac.createMediaStreamDestination();
        osc.connect(dest);
        osc.start();
        dest.stream.getAudioTracks().forEach((t) => stream.addTrack(t));
      } catch {
        // Optional audio track
      }
      return stream;
    };

    const instrument = (stream) => {
      for (const track of stream.getTracks()) {
        const stop = track.stop.bind(track);
        track.stop = () => {
          spy.stoppedTracks += 1;
          stop();
        };
      }
      return stream;
    };

    md.getUserMedia = async (constraints) => {
      spy.calls += 1;
      spy.lastConstraints = JSON.parse(JSON.stringify(constraints ?? null));
      if (spy.deny) throw new DOMException('Permission denied', 'NotAllowedError');
      let stream = null;
      if (original) {
        try {
          stream = await Promise.race([
            original(constraints),
            new Promise((_, reject) => setTimeout(() => reject(new Error('gum-timeout')), 1500))
          ]);
        } catch {
          stream = null;
        }
      }
      return instrument(stream ?? syntheticStream());
    };
  }, { denyInit: deny });
}

const readMediaSpy = (page) => page.evaluate(() => ({ ...window.__MEDIA_SPY__ }));

async function waitForBridge(page) {
  await page.waitForFunction(() => typeof window.__IS_THIS_CAP_TEST__?.getState === 'function');
}

async function bridge(page, method, ...args) {
  return page.evaluate(async ([m, a]) => {
    const api = window.__IS_THIS_CAP_TEST__;
    if (!api || typeof api[m] !== 'function') throw new Error(`test bridge missing: ${m}`);
    const result = await api[m](...a);
    return m === 'getState' ? JSON.parse(JSON.stringify(result)) : null;
  }, [method, args]);
}

const getState = (page) => bridge(page, 'getState');
const audioLogLength = async (page) => (await getState(page)).audioLog.length;

async function blurActive(page) {
  await page.evaluate(() => {
    const el = document.activeElement;
    if (el && el !== document.body && typeof el.blur === 'function') el.blur();
  });
}

async function expectCapsToBe(page, expected) {
  await expect.poll(async () => (await getState(page)).totalCaps, { message: 'totalCaps' }).toBe(expected);
}

async function waitForRoast(page, roastMode, since, { text = null, cueId = null } = {}) {
  await expect
    .poll(
      async () => {
        const { audioLog } = await getState(page);
        return audioLog
          .slice(since)
          .some(
            (e) =>
              e.roastMode === roastMode &&
              (!cueId || e.cueId === cueId) &&
              (!text || String(e.text ?? '').includes(text))
          );
      },
      { message: `speakRoast(${roastMode}${cueId ? `, ${cueId}` : ''})` }
    )
    .toBe(true);
}

async function assertMinimalUiNoClutter(page) {
  await expect(page.locator('.app-topbar')).toHaveCount(0);
  await expect(page.locator('#demo-toggle-btn')).toHaveCount(0);
  await expect(page.locator('#demo-controls')).toHaveCount(0);
  await expect(page.locator('#presenter-overlay')).toBeHidden();
  await expect(page.locator('#mute-toggle-btn')).toBeVisible();
}

async function assertTouchTargetMinSize(locator, label = 'touch target') {
  const count = await locator.count();
  expect(count, `${label} count`).toBeGreaterThan(0);
  for (let i = 0; i < count; i += 1) {
    const el = locator.nth(i);
    if (!(await el.isVisible())) continue;
    const box = await el.boundingBox();
    expect(box, `${label}[${i}] bounding box`).not.toBeNull();
    expect(
      box.width >= 43.5 && box.height >= 43.5,
      `${label}[${i}] is ${Math.round(box.width)}x${Math.round(box.height)}, expected >= 44x44`
    ).toBe(true);
  }
}

async function assertNoHorizontalOverflow(page, label = '') {
  const { scrollWidth, innerWidth } = await page.evaluate(() => ({
    scrollWidth: document.documentElement.scrollWidth,
    innerWidth: window.innerWidth
  }));
  expect(scrollWidth, `horizontal overflow ${label}`).toBeLessThanOrEqual(innerWidth);
}

async function assertMuteClearOfHeader(page, label = '') {
  const overlap = await page.evaluate(() => {
    const mute = document.getElementById('mute-toggle-btn');
    const header = document.querySelector('#stage-mount .stage-header');
    if (!mute || !header) return null;
    const m = mute.getBoundingClientRect();
    const h = header.getBoundingClientRect();
    const intersects = !(m.right <= h.left || m.left >= h.right || m.bottom <= h.top || m.top >= h.bottom);
    return { intersects, muteBottom: m.bottom, headerTop: h.top };
  });
  expect(overlap, `mute/header overlap check (${label})`).not.toBeNull();
  expect(overlap.intersects, `mute button overlaps stage header (${label})`).toBe(false);
}

async function openPresenter(page) {
  const overlay = page.locator('#presenter-overlay');
  if (!(await overlay.isVisible())) {
    await blurActive(page);
    await page.keyboard.press('Control+Shift+KeyD');
  }
  await expect(overlay).toBeVisible();
  return overlay;
}

async function closePresenter(page) {
  const overlay = page.locator('#presenter-overlay');
  if (await overlay.isVisible()) {
    await overlay.locator('[data-action="close-overlay"]').click();
  }
  await expect(overlay).toBeHidden();
}

async function setScale(page, scale) {
  const overlay = await openPresenter(page);
  await overlay.locator(`[data-scale="${scale}"]`).click();
  await expect.poll(async () => (await getState(page)).demoScale).toBe(Number(scale));
  await closePresenter(page);
}

async function openSkipModal(page) {
  await page.locator('#stage-mount [data-action="open-skip-modal"]').click();
  const modal = page.locator('.roblox-modal[role="dialog"]');
  await expect(modal).toBeVisible();
  return modal;
}

async function expectTransition(page, stageNumber) {
  const transition = page.locator('#transition-view');
  await expect(transition).toBeVisible();
  await expect(transition.locator('[data-el="transition-progress"]')).toHaveText(`ผ่านด่านที่ ${stageNumber} / 4`);
  await expect(transition.locator('[data-el="transition-stamp"]')).toBeVisible();
  return transition;
}

async function nextStage(page) {
  const transition = page.locator('#transition-view');
  await transition.locator('[data-action="next-stage"]').click();
  await expect(transition).toBeHidden();
}

async function submitStage1(page, value) {
  await page.locator('#stage-mount [data-el="answer-input"]').fill(value);
  await page.locator('#stage-mount [data-action="verify"]').click();
}

async function topAd(page) {
  const index = await page.locator('.fake-ad-card').evaluateAll((els) => {
    let best = -1;
    let bestZ = Number.NEGATIVE_INFINITY;
    els.forEach((el, i) => {
      const z = Number.parseInt(getComputedStyle(el).zIndex, 10);
      const zz = Number.isNaN(z) ? 0 : z;
      if (zz >= bestZ) {
        bestZ = zz;
        best = i;
      }
    });
    return best;
  });
  expect(index, 'a fake ad is on screen').toBeGreaterThanOrEqual(0);
  return page.locator('.fake-ad-card').nth(index);
}

async function dragTopAd(page) {
  const ad = await topAd(page);
  await ad.scrollIntoViewIfNeeded();
  const leftBefore = await ad.evaluate((el) => el.style.left);
  const grip = await ad.evaluate((el) => {
    const r = el.getBoundingClientRect();
    const spots = [[0.5, 0.12], [0.25, 0.5], [0.5, 0.5], [0.75, 0.5], [0.5, 0.88]];
    for (const [fx, fy] of spots) {
      const x = r.left + r.width * fx;
      const y = r.top + r.height * fy;
      const hit = document.elementFromPoint(x, y);
      if (hit && el.contains(hit) && !hit.closest('button, a, input, [data-ad-action]')) return { x, y };
    }
    return null;
  });
  expect(grip, 'inert grip point on top ad').not.toBeNull();

  const vp = page.viewportSize() ?? DESKTOP;
  const dx = grip.x > vp.width / 2 ? -48 : 48;
  const dy = grip.y > vp.height / 2 ? -36 : 36;
  await page.mouse.move(grip.x, grip.y);
  await page.mouse.down();
  await page.mouse.move(grip.x + dx / 2, grip.y + dy / 2, { steps: 4 });
  await page.mouse.move(grip.x + dx, grip.y + dy, { steps: 4 });
  await page.mouse.up();
  await expect.poll(() => ad.evaluate((el) => el.style.left)).not.toBe(leftBefore);
}

async function clickTopAdAction(page, action) {
  const ad = await topAd(page);
  await ad.locator(`[data-ad-action="${action}"]`).first().click();
}

async function closeAllAds(page) {
  const ads = page.locator('.fake-ad-card');
  for (let guard = 0; guard < 25; guard += 1) {
    const before = await ads.count();
    if (before === 0) break;
    await clickTopAdAction(page, 'real-close');
    await expect.poll(() => ads.count()).toBeLessThan(before);
  }
  await expect(ads).toHaveCount(0);
}

async function holdSpace(page, { until, stepMs = 250, maxSteps = 120 }) {
  await blurActive(page);
  await page.keyboard.down('Space');
  try {
    for (let i = 0; i < maxSteps; i += 1) {
      if (await until()) return true;
      await bridge(page, 'advanceTimeMs', stepMs);
    }
    return until();
  } finally {
    await page.keyboard.up('Space');
  }
}

test('desktop: full 4-stage progression Entry -> Stage 1-4 -> Victory -> Play Again with zero errors', async ({ page }) => {
  test.setTimeout(120_000);
  await installMediaSpy(page);
  const tracker = trackPage(page);

  await page.goto('/');
  await waitForBridge(page);

  // Entry
  await expect(page.locator('#entry-view')).toBeVisible();
  await assertMinimalUiNoClutter(page);
  expect((await readMediaSpy(page)).calls).toBe(0);
  await page.locator('#entry-verify-btn').click();
  await expect.poll(async () => (await getState(page)).stageId).toBe('stage2-human-alarm');
  expect((await readMediaSpy(page)).calls).toBe(0);

  // Stage 1 — The Human Alarm
  {
    const mount = page.locator('#stage-mount');
    const banner = mount.locator('[data-el="stage-banner"]');
    const hint = mount.locator('[data-el="escalation-hint"]');

    await expect(mount).toContainText('ด่านที่ 1 / 4');
    await assertMinimalUiNoClutter(page);
    expect(await page.locator('.alarm-list').evaluate((el) => getComputedStyle(el).overflowY)).toBe('auto');

    // Roblox Skip Modal Attempt 1
    let caps = (await getState(page)).totalCaps;
    const modal = await openSkipModal(page);
    let since = await audioLogLength(page);
    await modal.locator('[data-action="roblox-buy"]').click();
    await expect(page.locator('#roblox-roast-banner')).toBeVisible();
    await expectCapsToBe(page, ++caps);
    expect((await getState(page)).skipAttempts).toBe(1);
    await waitForRoast(page, 'normal', since);

    // Give-up button trap: CAP! roast, increments totalCaps, stays on Human Alarm
    since = await audioLogLength(page);
    const alarmGiveUpMsg = evaluateStage2GiveUp().message;
    await mount.locator('[data-action="give-up"]').click();
    await expect(banner).toContainText(alarmGiveUpMsg);
    await expectCapsToBe(page, ++caps);
    await waitForRoast(page, 'normal', since, { text: alarmGiveUpMsg });
    expect((await getState(page)).stageId).toBe('stage2-human-alarm');

    // 0 alarms CAP
    let s2 = createStage2State();
    await mount.locator('[data-action="verify"]').click();
    await expect(banner).toContainText(evaluateStage2Verify(s2).message);
    await expectCapsToBe(page, ++caps);

    // 1 alarm CAP
    await mount.locator(`[data-alarm-id="${ALARM_ITEMS[0].id}"]`).click();
    s2 = toggleAlarm(s2, ALARM_ITEMS[0].id);
    await mount.locator('[data-action="verify"]').click();
    await expect(banner).toContainText(evaluateStage2Verify(s2).message);
    await expectCapsToBe(page, ++caps);

    // 3 alarms CAP
    await mount.locator(`[data-alarm-id="${ALARM_ITEMS[1].id}"]`).click();
    await mount.locator(`[data-alarm-id="${ALARM_ITEMS[2].id}"]`).click();
    s2 = toggleAlarm(toggleAlarm(s2, ALARM_ITEMS[1].id), ALARM_ITEMS[2].id);
    await mount.locator('[data-action="verify"]').click();
    await expect(banner).toContainText(evaluateStage2Verify(s2).message);
    await expectCapsToBe(page, ++caps);

    // Decoy x3 -> > 5 consecutive CAPs -> hint visible
    const decoyMsg = evaluateStage2Decoy().message;
    for (let i = 0; i < 3; i += 1) {
      since = await audioLogLength(page);
      await mount.locator('[data-action="decoy-first-alarm"]').click();
      await expect(banner).toContainText(decoyMsg);
      await expectCapsToBe(page, ++caps);
      await waitForRoast(page, 'normal', since, { text: decoyMsg });
    }
    await expect(hint).toBeVisible();
    await expect(hint).toHaveText(STAGE2_HINT_MESSAGE);

    // Enable 3 more alarms (6 / 6) -> Pass
    for (const item of ALARM_ITEMS.slice(3, 6)) {
      await mount.locator(`[data-alarm-id="${item.id}"]`).click();
    }
    await expect(mount.locator('[data-el="alarm-counter"]')).toContainText('6 / 6');
    await mount.locator('[data-action="verify"]').click();
    await expectTransition(page, 1);
    await nextStage(page);
  }

  // Stage 2 — Reverse IQ (only stage where Give-up passes!)
  {
    await expect.poll(async () => (await getState(page)).stageId).toBe('stage1-reverse-iq');
    expect((await readMediaSpy(page)).calls).toBe(0);
    const mount = page.locator('#stage-mount');
    const feedback = mount.locator('[data-el="feedback-banner"]');
    const hint = mount.locator('[data-el="escalation-hint"]');

    await expect(mount.locator('.stage-card--reverse-iq')).toBeVisible();
    await expect(mount).toContainText('ด่านที่ 2 / 4');
    await assertMinimalUiNoClutter(page);
    expect(await page.locator('.math-problem-box .katex').count()).toBeGreaterThan(0);
    await expect(page.locator('.math-problem-box .katex-display').first()).toBeVisible();
    expect(await page.locator('.math-problem-box').evaluate((el) => getComputedStyle(el).overflowX)).toBe('auto');

    // Numeric CAP + normal speakRoast
    let caps = (await getState(page)).totalCaps;
    let since = await audioLogLength(page);
    const expectedNumeric = evaluateStage1Answer(NUMERIC_CAP).message;
    await submitStage1(page, NUMERIC_CAP);
    await expectCapsToBe(page, ++caps);
    await expect(feedback).toContainText(expectedNumeric);
    await waitForRoast(page, 'normal', since, { cueId: 'roast', text: expectedNumeric });

    // Guess CAP
    since = await audioLogLength(page);
    const expectedGuess = evaluateStage1Answer(GUESS_CAP).message;
    await submitStage1(page, GUESS_CAP);
    await expectCapsToBe(page, ++caps);
    await expect(feedback).toContainText(expectedGuess);
    await waitForRoast(page, 'normal', since);
    await expect(hint).toBeHidden();

    // KeyP manual pause + Roblox Skip Modal Attempt 2
    await blurActive(page);
    await page.keyboard.press('KeyP');
    await expect(mount.locator('[data-el="paused-badge"]')).toBeVisible();
    const remBeforePause = (await getState(page)).stageState.remainingMs;
    await bridge(page, 'advanceTimeMs', 5000);
    expect((await getState(page)).stageState.remainingMs).toBe(remBeforePause);

    const modal = await openSkipModal(page);
    await expect.poll(async () => (await getState(page)).stageState?.modalPaused).toBe(true);
    expect((await getState(page)).stageState?.manualPaused).toBe(true);
    since = await audioLogLength(page);
    await modal.locator('[data-action="roblox-buy"]').click();
    await expect(modal).toBeHidden();
    await expect(page.locator('#roblox-roast-banner')).toBeVisible();
    await expectCapsToBe(page, ++caps);
    expect((await getState(page)).skipAttempts).toBe(2);
    expect((await getState(page)).stageState?.manualPaused).toBe(true);
    await waitForRoast(page, 'normal', since);

    await blurActive(page);
    await page.keyboard.press('KeyP');
    await expect(mount.locator('[data-el="paused-badge"]')).toBeHidden();

    // 10s timeout triggers spoken timeout roast without incrementing totalCaps
    since = await audioLogLength(page);
    const expectedTimeout = stepStage1Timer(createStage1State(), 10_000).timeoutMessage;
    await bridge(page, 'advanceTimeMs', 10_000);
    await expect(feedback).toContainText(expectedTimeout);
    await waitForRoast(page, 'normal', since, { text: expectedTimeout });
    expect((await getState(page)).totalCaps).toBe(caps);

    // 4 more CAP submissions -> consecutiveCaps = 6 (> 5) -> hint visible & give-up highlighted
    for (const wrong of EXTRA_WRONG_GUESSES) {
      await submitStage1(page, wrong);
      await expectCapsToBe(page, ++caps);
    }
    await expect(hint).toBeVisible();
    await expect(hint).toHaveText(STAGE1_ESCALATION_HINT);
    await expect(mount.locator('[data-action="give-up"]')).toHaveAttribute('data-hint-active', 'true');

    // Give-up button passes ONLY on Reverse IQ (Math stage)
    await mount.locator('[data-action="give-up"]').click();
    await expectTransition(page, 2);
    await nextStage(page);
  }

  // Stage 3 — Fake X Boss
  {
    await expect.poll(async () => (await getState(page)).stageId).toBe('stage3-fake-x-boss');
    expect((await readMediaSpy(page)).calls).toBe(0);
    const mount = page.locator('#stage-mount');
    const banner = mount.locator('[data-el="warning-banner"]');
    const hint = mount.locator('[data-el="escalation-hint"]');

    await expect(mount).toContainText('ด่านที่ 3 / 4');
    await assertMinimalUiNoClutter(page);
    await bridge(page, 'advanceTimeMs', 500);
    await expect(page.locator('.fake-ad-card')).toHaveCount(3);
    expect(await page.locator('.fake-ad-card').first().evaluate((el) => getComputedStyle(el).touchAction)).toBe('none');

    let caps = (await getState(page)).totalCaps;
    const expectedFakeX = triggerFakeX(createStage3State()).message;
    const expectedFakeCta = triggerFakeCta(createStage3State()).message;
    const expectedStage3GiveUp = triggerGiveUpCap(createStage3State()).message;

    // Give-up button trap on Fake X Boss -> CAP! roast, increments totalCaps, stays on Stage 3
    let since = await audioLogLength(page);
    await mount.locator('[data-action="give-up"]').click();
    await expect(banner).toContainText(expectedStage3GiveUp);
    await expectCapsToBe(page, ++caps);
    await waitForRoast(page, 'normal', since, { text: expectedStage3GiveUp });
    expect((await getState(page)).stageId).toBe('stage3-fake-x-boss');

    // 1 fake-x + 1 fake-cta + 4 fake-x (> 5 consecutive CAPs)
    since = await audioLogLength(page);
    await clickTopAdAction(page, 'fake-x');
    await expect(banner).toContainText(expectedFakeX);
    await expectCapsToBe(page, ++caps);
    await waitForRoast(page, 'normal', since, { text: expectedFakeX });

    since = await audioLogLength(page);
    await clickTopAdAction(page, 'fake-cta');
    await expect(banner).toContainText(expectedFakeCta);
    await expectCapsToBe(page, ++caps);
    await waitForRoast(page, 'normal', since, { text: expectedFakeCta });

    for (let i = 0; i < 4; i += 1) {
      await clickTopAdAction(page, 'fake-x');
      await expectCapsToBe(page, ++caps);
    }
    await expect(hint).toBeVisible();
    await expect(hint).toHaveText(STAGE3_HINT_MESSAGE);

    // Drag top ad with pointer events, close all real-close, boss-verify
    await dragTopAd(page);
    await closeAllAds(page);
    await mount.locator('[data-action="boss-verify"]').click();
    await expectTransition(page, 3);
    await nextStage(page);
  }

  // Stage 4 — มนุสฺโสสิ (lazy getUserMedia)
  {
    await page.waitForFunction(
      () =>
        window.__IS_THIS_CAP_TEST__?.getState().stageId === 'stage4-manussosi' &&
        window.__IS_THIS_CAP_TEST__?.getState().stageStatus === 'active' &&
        Boolean(document.querySelector('[data-el="wai-badge"]'))
    );
    await assertMinimalUiNoClutter(page);
    const spy = await readMediaSpy(page);
    expect(spy.calls).toBe(1);
    expect(spy.lastConstraints?.video?.facingMode).toBe('user');
    await expect(page.locator('#stage-mount')).toContainText('ด่านที่ 4 / 4');

    const video = page.locator('#stage-mount video.stage-video');
    await expect(video).toBeVisible();
    const videoProps = await video.evaluate((el) => ({
      playsInline: el.playsInline,
      muted: el.muted,
      transform: getComputedStyle(el).transform
    }));
    expect(videoProps.playsInline).toBe(true);
    expect(videoProps.muted).toBe(true);
    expect(videoProps.transform).toBe('matrix(-1, 0, 0, 1, 0, 0)');

    // Spacebar suppressed while Roblox Skip Modal is open
    const modal = await openSkipModal(page);
    await page.keyboard.down('Space');
    await bridge(page, 'advanceTimeMs', 500);
    await page.keyboard.up('Space');
    expect((await getState(page)).antiCheatState.partProgress).toBe(0);
    await page.keyboard.press('Escape');
    await expect(modal).toBeHidden();

    // Give-up button trap on Stage 4 -> monk voice CAP! roast, increments totalCaps, stays active
    let stage4Caps = (await getState(page)).totalCaps;
    let since = await audioLogLength(page);
    await page.locator('#stage-mount [data-action="give-up"]').click();
    await expect(page.locator('#stage-mount [data-el="warning-banner"]')).toContainText(
      ANTI_CHEAT_MESSAGES.MANUAL_GIVE_UP
    );
    await expectCapsToBe(page, ++stage4Caps);
    await waitForRoast(page, 'monk', since, { text: ANTI_CHEAT_MESSAGES.MANUAL_GIVE_UP });
    expect((await getState(page)).stageId).toBe('stage4-manussosi');

    // Clear testSignals so simulatedHold (Spacebar) controls Stage 4 signals
    await bridge(page, 'setSignals', null);
    since = await audioLogLength(page);
    await holdSpace(page, {
      until: async () => {
        const s = await getState(page);
        return s.stageStatus === 'completed' && s.view === 'transition';
      }
    });

    const transition = await expectTransition(page, 4);
    await expect(transition).toContainText(CERTIFIED_STAMP);
    expect((await readMediaSpy(page)).stoppedTracks).toBeGreaterThan(0);
    await expect
      .poll(async () => {
        const log = (await getState(page)).audioLog.slice(since);
        return {
          hasBell: log.some((e) => e.cueId === 'temple_bell'),
          hasPassMonk: log.some((e) => e.roastMode === 'monk' && String(e.text ?? '').includes(STAGE4_PASS_MESSAGE))
        };
      })
      .toEqual({ hasBell: true, hasPassMonk: true });

    const finalCaps = (await getState(page)).totalCaps;
    await nextStage(page);

    // Victory -> Play Again
    await expect(page.locator('#victory-view')).toBeVisible();
    await expect(page.locator('#victory-view')).toContainText('🏆 ULTIMATE CERTIFIED: 100% HUMAN (NO CAP) ✅');
    await expect(page.locator('[data-el="victory-caps"]')).toHaveText(String(finalCaps));
    await expect(page.locator('[data-el="victory-time"]')).toHaveText(/^\d{2}:\d{2}$/);

    await page.locator('#victory-play-again-btn').click();
    await expect(page.locator('#entry-view')).toBeVisible();
    const afterReset = await getState(page);
    expect(afterReset.totalCaps).toBe(0);
    expect(afterReset.skipAttempts).toBe(0);
    expect(afterReset.totalTimeMs).toBe(0);
  }

  // Confirm KaTeX font & QRCode script loaded with 200 OK
  expect(tracker.responses.some((r) => /\.woff2(\?|$)/i.test(r.url) && r.status === 200)).toBe(true);
  expect(tracker.responses.some((r) => /qrcode\.min\.js/i.test(r.url) && r.status === 200)).toBe(true);
  tracker.expectClean();
});

test('global #mute-toggle-btn mutes and unmutes speech and audio cleanly', async ({ page }) => {
  await installMediaSpy(page);
  const tracker = trackPage(page);
  await page.goto('/');
  await waitForBridge(page);

  const muteBtn = page.locator('#mute-toggle-btn');
  await expect(muteBtn).toHaveAttribute('aria-pressed', 'false');
  await expect(muteBtn).toHaveAttribute('aria-label', 'ปิดเสียง');
  await expect(muteBtn).toHaveText('🔊');

  await page.locator('#entry-verify-btn').click();
  await expect.poll(async () => (await getState(page)).stageId).toBe('stage2-human-alarm');

  await muteBtn.click();
  await expect(muteBtn).toHaveAttribute('aria-pressed', 'true');
  await expect(muteBtn).toHaveAttribute('aria-label', 'เปิดเสียง');
  await expect(muteBtn).toHaveText('🔇');
  expect((await getState(page)).muted).toBe(true);

  let since = await audioLogLength(page);
  await page.locator('#stage-mount [data-action="decoy-first-alarm"]').click();
  await expect
    .poll(async () => {
      const entries = (await getState(page)).audioLog.slice(since);
      return entries.some((e) => e.mode === 'muted' && e.roastMode === 'normal');
    })
    .toBe(true);
  expect(
    (await getState(page)).audioLog.slice(since).some((e) => e.mode === 'speech' || e.mode === 'audio')
  ).toBe(false);

  await muteBtn.click();
  await expect(muteBtn).toHaveAttribute('aria-pressed', 'false');
  expect((await getState(page)).muted).toBe(false);

  since = await audioLogLength(page);
  await page.locator('#stage-mount [data-action="give-up"]').click();
  await expect
    .poll(async () => {
      const entries = (await getState(page)).audioLog.slice(since);
      return entries.some((e) => e.mode === 'speech' && e.roastMode === 'normal');
    })
    .toBe(true);

  tracker.expectClean();
});

test('admin panel dual triggers (5 corner taps + Ctrl+Shift+D), Audience QR modal, Escape precedence, jumper & Reset All', async ({ page }) => {
  await installMediaSpy(page);
  const tracker = trackPage(page);
  await page.goto('/');
  await waitForBridge(page);

  // Interactive target inside corner must be ignored
  await page.evaluate(() => {
    const btn = document.getElementById('entry-verify-btn');
    for (let i = 0; i < 5; i += 1) {
      btn.dispatchEvent(new PointerEvent('pointerdown', {
        bubbles: true,
        pointerType: 'touch',
        clientX: window.innerWidth - 10,
        clientY: window.innerHeight - 10
      }));
    }
  });
  await expect(page.locator('#presenter-overlay')).toBeHidden();

  // 5 rapid taps in empty bottom-right 88x88px corner opens #presenter-overlay
  const tapX = DESKTOP.width - 20;
  const tapY = DESKTOP.height - 20;
  for (let i = 0; i < 5; i += 1) {
    await page.mouse.click(tapX, tapY);
  }
  await expect(page.locator('#presenter-overlay')).toBeVisible();

  // Audience QR Modal: canvas rendered from origin, live URL edit updates short URL + canvas, Escape closes ONLY QR modal
  await page.locator('#presenter-overlay [data-action="show-audience-qr"]').click();
  const qrModal = page.locator('#audience-qr-modal');
  await expect(qrModal).toBeVisible();

  const originInfo = await page.evaluate(() => ({
    host: window.location.host,
    origin: window.location.origin
  }));
  await expect(qrModal.locator('[data-el="qr-short-url"]')).toHaveText(originInfo.host);
  await expect(qrModal.locator('[data-el="qr-url-input"]')).toHaveValue(originInfo.origin);

  const hasDarkPixels = () =>
    qrModal.locator('[data-el="qr-canvas"]').evaluate((canvas) => {
      const ctx = canvas.getContext('2d');
      const { data } = ctx.getImageData(0, 0, canvas.width, canvas.height);
      for (let i = 0; i < data.length; i += 4) {
        if (data[i] < 100 && data[i + 3] > 200) return true;
      }
      return false;
    });
  await expect.poll(hasDarkPixels).toBe(true);

  await qrModal.locator('[data-el="qr-url-input"]').fill('https://example.com/cap-live');
  await expect(qrModal.locator('[data-el="qr-short-url"]')).toHaveText('example.com/cap-live');
  await expect.poll(hasDarkPixels).toBe(true);

  await page.keyboard.press('Escape');
  await expect(qrModal).toBeHidden();
  await expect(page.locator('#presenter-overlay')).toBeVisible();

  // 4-stage jumper + Escape precedence with Roblox modal
  for (const target of [
    'stage2-human-alarm',
    'stage1-reverse-iq',
    'stage3-fake-x-boss',
    'stage4-manussosi',
    'victory',
    'entry'
  ]) {
    await page.locator(`#presenter-overlay [data-jump="${target}"]`).click();
    if (target === 'victory') {
      await expect(page.locator('#victory-view')).toBeVisible();
    } else if (target === 'entry') {
      await expect(page.locator('#entry-view')).toBeVisible();
    } else {
      await expect.poll(async () => (await getState(page)).stageId).toBe(target);
    }
  }

  await page.locator('#presenter-overlay [data-jump="stage1-reverse-iq"]').click();
  await expect.poll(async () => (await getState(page)).stageId).toBe('stage1-reverse-iq');
  await submitStage1(page, NUMERIC_CAP);
  expect((await getState(page)).totalCaps).toBe(1);

  await openSkipModal(page);
  await page.keyboard.press('Escape');
  await expect(page.locator('.roblox-modal[role="dialog"]')).toBeHidden();
  await expect(page.locator('#presenter-overlay')).toBeVisible();

  // Reset All clears run state & returns to entry
  await page.locator('#presenter-overlay [data-action="reset-all"]').click();
  await expect(page.locator('#entry-view')).toBeVisible();
  expect((await getState(page)).totalCaps).toBe(0);

  await closePresenter(page);
  tracker.expectClean();
});

test('mobile (375x812): card width <= 480px, zero overflow across stages/scales, mute clearance & >= 44x44px touch targets', async ({ page }) => {
  await page.setViewportSize(MOBILE);
  await installMediaSpy(page);
  const tracker = trackPage(page);

  await page.goto('/');
  await waitForBridge(page);

  // Entry mobile checks
  await assertNoHorizontalOverflow(page, 'mobile entry');
  const entryWidth = await page.locator('#entry-view').evaluate((el) => el.getBoundingClientRect().width);
  expect(entryWidth).toBeLessThanOrEqual(480);
  await assertTouchTargetMinSize(page.locator('#mute-toggle-btn'), 'mobile mute');
  await assertTouchTargetMinSize(page.locator('#entry-verify-btn'), 'mobile entry checkbox');

  // Stage 1 mobile checks (Human Alarm)
  await page.locator('#entry-verify-btn').click();
  await expect.poll(async () => (await getState(page)).stageId).toBe('stage2-human-alarm');
  await assertNoHorizontalOverflow(page, 'mobile stage1 alarm');
  await assertMuteClearOfHeader(page, 'mobile stage1 alarm');
  expect(await page.locator('#stage-mount .stage-card').evaluate((el) => el.getBoundingClientRect().width)).toBeLessThanOrEqual(480);
  expect(await page.locator('.alarm-list').evaluate((el) => getComputedStyle(el).overflowY)).toBe('auto');
  await assertTouchTargetMinSize(
    page.locator('#stage-mount [data-alarm-id], #stage-mount [data-action="decoy-first-alarm"], #stage-mount [data-action="verify"], #stage-mount [data-action="give-up"], #stage-mount [data-action="open-skip-modal"]'),
    'mobile stage1 alarm controls'
  );

  // Stage 2 mobile checks (Reverse IQ)
  await openPresenter(page);
  await page.locator('#presenter-overlay [data-jump="stage1-reverse-iq"]').click();
  await expect.poll(async () => (await getState(page)).stageId).toBe('stage1-reverse-iq');
  await closePresenter(page);
  await assertNoHorizontalOverflow(page, 'mobile stage2 math');
  await assertMuteClearOfHeader(page, 'mobile stage2 math');
  expect(await page.locator('#stage-mount .stage-card').evaluate((el) => el.getBoundingClientRect().width)).toBeLessThanOrEqual(480);
  expect(await page.locator('.math-problem-box').evaluate((el) => getComputedStyle(el).overflowX)).toBe('auto');
  await assertTouchTargetMinSize(
    page.locator('#stage-mount [data-action="verify"], #stage-mount [data-action="give-up"], #stage-mount [data-action="open-skip-modal"]'),
    'mobile stage2 math buttons'
  );

  // Check scale 75%-150% zero overflow on Reverse IQ mobile
  for (const scale of SCALES) {
    await setScale(page, scale);
    await assertNoHorizontalOverflow(page, `mobile stage2 math scale=${scale}`);
  }
  await setScale(page, '1');

  // Stage 3 mobile checks @ 150% scale + pointer drag + touch targets @ 100%
  await openPresenter(page);
  await page.locator('#presenter-overlay [data-jump="stage3-fake-x-boss"]').click();
  await expect.poll(async () => (await getState(page)).stageId).toBe('stage3-fake-x-boss');
  await bridge(page, 'advanceTimeMs', 500);
  await page.locator('#presenter-overlay [data-scale="1.5"]').click();
  await closePresenter(page);

  await assertNoHorizontalOverflow(page, 'mobile stage3 @ 150%');
  await dragTopAd(page);
  await setScale(page, '1');
  await page.evaluate(() => window.scrollTo(0, 0));
  await assertMuteClearOfHeader(page, 'mobile stage3');
  await assertTouchTargetMinSize(
    page.locator('#stage-mount [data-ad-action="fake-x"], #stage-mount [data-ad-action="fake-cta"], #stage-mount [data-ad-action="real-close"], #stage-mount [data-action="boss-verify"], #stage-mount [data-action="give-up"]'),
    'mobile stage3 controls'
  );

  // Stage 4 mobile checks
  await openPresenter(page);
  await page.locator('#presenter-overlay [data-jump="stage4-manussosi"]').click();
  await page.waitForFunction(
    () =>
      window.__IS_THIS_CAP_TEST__?.getState().stageId === 'stage4-manussosi' &&
      window.__IS_THIS_CAP_TEST__?.getState().stageStatus === 'active'
  );
  await closePresenter(page);
  await assertNoHorizontalOverflow(page, 'mobile stage4');
  await assertMuteClearOfHeader(page, 'mobile stage4');
  await assertTouchTargetMinSize(
    page.locator('#stage-mount [data-action="replay-audio"], #stage-mount [data-action="verify-wai"], #stage-mount [data-action="give-up"], #stage-mount [data-action="open-skip-modal"]'),
    'mobile stage4 buttons'
  );

  // Audience QR mobile check
  await openPresenter(page);
  await page.locator('#presenter-overlay [data-action="show-audience-qr"]').click();
  await expect(page.locator('#audience-qr-modal')).toBeVisible();
  await assertTouchTargetMinSize(page.locator('[data-action="close-qr-modal"]'), 'mobile QR close');
  await page.locator('[data-action="close-qr-modal"]').click();
  await closePresenter(page);

  tracker.expectClean();
});
