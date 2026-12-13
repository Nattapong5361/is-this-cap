import test from 'node:test';
import assert from 'node:assert/strict';
import {
  INITIAL_SPAWN_COUNT,
  INITIAL_SPAWN_DELAY_MS,
  MAX_POPUPS,
  clampPopupPosition,
  clearAllAds,
  closeAdById,
  createStage4State,
  shouldShowStage4Hint,
  stepStage4Timer,
  triggerFakeCta,
  triggerFakeX
} from '../../src/stages/stage4-fake-x-boss/logic.js';

test('stepStage4Timer spawns 3 initial ads once at 500ms', () => {
  let state = createStage4State();
  assert.equal(state.spawnDelayRemainingMs, INITIAL_SPAWN_DELAY_MS);
  assert.equal(state.activeAds.length, 0);

  const partial = stepStage4Timer(state, 200);
  state = partial.state;
  assert.equal(partial.spawned, false);
  assert.equal(state.spawnDelayRemainingMs, 300);
  assert.equal(state.activeAds.length, 0);

  const spawn = stepStage4Timer(state, 300);
  state = spawn.state;
  assert.equal(spawn.spawned, true);
  assert.equal(state.hasInitialSpawned, true);
  assert.equal(state.spawnDelayRemainingMs, 0);
  assert.equal(state.activeAds.length, INITIAL_SPAWN_COUNT);

  const secondTick = stepStage4Timer(state, 1000);
  assert.equal(secondTick.spawned, false);
  assert.equal(secondTick.state.activeAds.length, INITIAL_SPAWN_COUNT);
});

test('triggerFakeX and triggerFakeCta increment scamCount, CAP, and Hydra-spawn up to MAX_POPUPS=9', () => {
  let state = stepStage4Timer(createStage4State(), 500).state;
  assert.equal(state.activeAds.length, 3);

  const xRes = triggerFakeX(state);
  state = xRes.state;
  assert.equal(xRes.cap, true);
  assert.equal(xRes.spawned, true);
  assert.equal(state.scamCount, 1);
  assert.equal(state.activeAds.length, 4);
  assert.ok(xRes.message.includes('X ปลอม'));

  const ctaRes = triggerFakeCta(state);
  state = ctaRes.state;
  assert.equal(ctaRes.cap, true);
  assert.equal(ctaRes.spawned, true);
  assert.equal(state.scamCount, 2);
  assert.equal(state.activeAds.length, 5);
  assert.ok(ctaRes.message.includes('กดรับรางวัล'));

  // Fill up to MAX_POPUPS (9)
  for (let i = 0; i < 6; i += 1) {
    state = triggerFakeX(state).state;
  }
  assert.equal(state.activeAds.length, MAX_POPUPS);
  assert.equal(MAX_POPUPS, 9);

  const capped = triggerFakeCta(state);
  assert.equal(capped.cap, true);
  assert.equal(capped.spawned, false);
  assert.equal(capped.state.activeAds.length, 9);
  assert.equal(capped.state.scamCount, 9);
});

test('closeAdById removes targeted ad and clearAllAds clears all ads', () => {
  let state = stepStage4Timer(createStage4State(), 500).state;
  const firstId = state.activeAds[0].id;

  state = closeAdById(state, firstId);
  assert.equal(state.activeAds.length, 2);
  assert.equal(state.activeAds.some((ad) => ad.id === firstId), false);

  assert.equal(closeAdById(state, 'non-existent'), state);

  state = clearAllAds(state);
  assert.equal(state.activeAds.length, 0);
  assert.equal(state.hasInitialSpawned, true);
});

test('clampPopupPosition maintains 56px minVisiblePx on desktop and mobile bounds', () => {
  const desktopFarLeft = clampPopupPosition({
    x: -500,
    y: -400,
    width: 300,
    height: 200,
    arenaWidth: 640,
    arenaHeight: 440,
    minVisiblePx: 56
  });
  assert.deepEqual(desktopFarLeft, { x: -244, y: -144 });

  const mobileFarRight = clampPopupPosition({
    x: 900,
    y: 900,
    width: 280,
    height: 190,
    arenaWidth: 320,
    arenaHeight: 440,
    minVisiblePx: 56
  });
  assert.deepEqual(mobileFarRight, { x: 264, y: 384 });
});

test('shouldShowStage4Hint turns true when scamCount > 3', () => {
  assert.equal(shouldShowStage4Hint({ scamCount: 0 }), false);
  assert.equal(shouldShowStage4Hint({ scamCount: 3 }), false);
  assert.equal(shouldShowStage4Hint({ scamCount: 4 }), true);
});
