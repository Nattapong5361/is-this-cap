import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import {
  MAX_POPUPS,
  INITIAL_SPAWN_DELAY_MS,
  INITIAL_SPAWN_COUNT,
  STAGE3_HINT_MESSAGE,
  FAKE_AD_POOL,
  clampPopupPosition,
  createStage3State,
  stepStage3Timer,
  triggerFakeX,
  triggerFakeCta,
  closeAdById,
  clearAllAds,
  triggerGiveUpCap,
  shouldShowStage3Hint
} from '../../src/stages/stage3-fake-x-boss/logic.js';

function spawnInitial() {
  return stepStage3Timer(createStage3State(), INITIAL_SPAWN_DELAY_MS).state;
}

describe('stage3 constants', () => {
  test('documented values', () => {
    assert.equal(MAX_POPUPS, 9);
    assert.equal(INITIAL_SPAWN_DELAY_MS, 500);
    assert.equal(INITIAL_SPAWN_COUNT, 3);
    assert.ok(STAGE3_HINT_MESSAGE.length > 0);
    assert.ok(Array.isArray(FAKE_AD_POOL) && FAKE_AD_POOL.length > 0);
  });
});

describe('clampPopupPosition', () => {
  const arena = { width: 200, height: 150, arenaWidth: 800, arenaHeight: 600 };

  test('leaves an in-bounds popup alone', () => {
    const r = clampPopupPosition({ ...arena, x: 100, y: 100 });
    assert.equal(r.x, 100);
    assert.equal(r.y, 100);
  });

  test('keeps at least minVisiblePx visible off desktop and mobile bounds', () => {
    const rMax = clampPopupPosition({ ...arena, x: 5_000, y: 5_000 });
    assert.ok(rMax.x <= arena.arenaWidth - 56);
    assert.ok(rMax.y <= arena.arenaHeight - 56);

    const rMin = clampPopupPosition({ ...arena, x: -5_000, y: -5_000 });
    assert.ok(rMin.x + arena.width >= 56);
    assert.ok(rMin.y + arena.height >= 56);

    const mobile = clampPopupPosition({
      x: 900,
      y: 900,
      width: 280,
      height: 190,
      arenaWidth: 320,
      arenaHeight: 440,
      minVisiblePx: 56
    });
    assert.deepEqual(mobile, { x: 264, y: 384 });
  });

  test('honours a custom minVisiblePx', () => {
    const r = clampPopupPosition({ ...arena, x: 5_000, y: 0, minVisiblePx: 120 });
    assert.ok(r.x <= arena.arenaWidth - 120);
  });
});

describe('createStage3State', () => {
  test('starts empty with zero counters', () => {
    const s = createStage3State();
    assert.equal(s.activeAds.length, 0);
    assert.equal(s.scamCount, 0);
    assert.equal(s.consecutiveCaps, 0);
  });
});

describe('stepStage3Timer', () => {
  test('does not spawn before initial delay, spawns 3 ads once at 500ms', () => {
    const r1 = stepStage3Timer(createStage3State(), INITIAL_SPAWN_DELAY_MS - 1);
    assert.equal(r1.spawned, false);
    assert.equal(r1.state.activeAds.length, 0);

    const r2 = stepStage3Timer(r1.state, 1);
    assert.equal(r2.spawned, true);
    assert.equal(r2.state.activeAds.length, INITIAL_SPAWN_COUNT);

    const r3 = stepStage3Timer(r2.state, 1_000);
    assert.equal(r3.spawned, false);
    assert.equal(r3.state.activeAds.length, INITIAL_SPAWN_COUNT);
  });

  test('spawned ads have unique ids', () => {
    const ids = spawnInitial().activeAds.map((a) => a.id);
    assert.equal(new Set(ids).size, ids.length);
  });
});

for (const [name, trigger] of [['triggerFakeX', triggerFakeX], ['triggerFakeCta', triggerFakeCta]]) {
  describe(name, () => {
    test('caps, increments counters and spawns more ads', () => {
      const before = spawnInitial();
      const r = trigger(before);
      assert.equal(r.cap, true);
      assert.ok(r.message.startsWith('CAP!'));
      assert.equal(r.state.scamCount, before.scamCount + 1);
      assert.equal(r.state.consecutiveCaps, before.consecutiveCaps + 1);
      assert.equal(r.state.activeAds.length, before.activeAds.length + 1);
      assert.equal(r.spawned, true);
    });

    test('Hydra growth is capped at MAX_POPUPS (9)', () => {
      let s = spawnInitial();
      for (let i = 0; i < 20; i += 1) {
        s = trigger(s).state;
        assert.ok(s.activeAds.length <= MAX_POPUPS);
      }
      assert.equal(s.activeAds.length, MAX_POPUPS);
      assert.equal(s.scamCount, 20);
      assert.equal(s.consecutiveCaps, 20);
      const atCap = trigger(s);
      assert.equal(atCap.spawned, false);
      assert.equal(atCap.state.activeAds.length, MAX_POPUPS);
    });
  });
}

test('triggerFakeX and triggerFakeCta emit distinct roast messages', () => {
  const s = spawnInitial();
  assert.notEqual(triggerFakeX(s).message, triggerFakeCta(s).message);
});

describe('closeAdById / clearAllAds', () => {
  test('closeAdById removes only that ad and clearAllAds empties arena', () => {
    const s = spawnInitial();
    const target = s.activeAds[0].id;
    const next = closeAdById(s, target);
    assert.equal(next.activeAds.length, s.activeAds.length - 1);
    assert.equal(next.activeAds.some((a) => a.id === target), false);

    assert.equal(closeAdById(next, '__nope__'), next);

    const cleared = clearAllAds(triggerFakeX(next).state);
    assert.equal(cleared.activeAds.length, 0);
    assert.equal(cleared.hasInitialSpawned, true);
  });
});

describe('shouldShowStage3Hint', () => {
  test('threshold is strictly greater than 5', () => {
    assert.equal(shouldShowStage3Hint({ ...createStage3State(), consecutiveCaps: 0 }), false);
    assert.equal(shouldShowStage3Hint({ ...createStage3State(), consecutiveCaps: 5 }), false);
    assert.equal(shouldShowStage3Hint({ ...createStage3State(), consecutiveCaps: 6 }), true);
  });
});

describe('triggerGiveUpCap', () => {
  test('increments consecutiveCaps and returns CAP! roast without touching scamCount', () => {
    const s0 = { ...createStage3State(), scamCount: 2, consecutiveCaps: 4 };
    const res = triggerGiveUpCap(s0);
    assert.equal(res.cap, true);
    assert.ok(res.message.startsWith('CAP!'));
    assert.equal(res.state.consecutiveCaps, 5);
    assert.equal(res.state.scamCount, 2);
  });
});
