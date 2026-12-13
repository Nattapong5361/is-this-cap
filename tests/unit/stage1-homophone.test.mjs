import test from 'node:test';
import assert from 'node:assert/strict';
import {
  STAGE1_TILE_POOL,
  createInitialStage1State,
  evaluateStage1Selection,
  refreshTiles,
  toggleTile
} from '../../src/stages/stage1-homophone-grid/logic.js';

test('STAGE1_TILE_POOL contains 9 tiles (3 รด targets + 6 decoys)', () => {
  assert.equal(STAGE1_TILE_POOL.length, 9);
  const targets = STAGE1_TILE_POOL.filter((t) => t.isTarget);
  const decoys = STAGE1_TILE_POOL.filter((t) => !t.isTarget);
  assert.equal(targets.length, 3);
  assert.equal(decoys.length, 6);
  assert.equal(decoys.filter((t) => t.category === 'rot-car').length, 3);
  assert.equal(decoys.filter((t) => t.category === 'rot-taste').length, 2);
  assert.equal(decoys.filter((t) => t.category === 'rot-rd').length, 1);
});

test('toggleTile toggles selection, ignores unknown IDs, and freezes when completed', () => {
  let state = createInitialStage1State();
  state = toggleTile(state, 'rot-water-plants');
  assert.deepEqual(state.selectedIds, ['rot-water-plants']);

  state = toggleTile(state, 'rot-conch');
  assert.deepEqual(state.selectedIds, ['rot-water-plants', 'rot-conch']);

  state = toggleTile(state, 'rot-water-plants');
  assert.deepEqual(state.selectedIds, ['rot-conch']);

  const unknownState = toggleTile(state, 'non-existent-id');
  assert.equal(unknownState, state);

  const completedState = { ...state, completed: true };
  assert.equal(toggleTile(completedState, 'rot-water-plants'), completedState);
});

test('refreshTiles deterministically shuffles tiles and clears selection and feedback', () => {
  let state = createInitialStage1State();
  state = toggleTile(state, 'rot-water-plants');
  state = { ...state, feedback: 'CAP!', isError: true };

  // Deterministic LCG RNG
  let seed = 42;
  const rng = () => {
    seed = (seed * 1664525 + 1013904223) % 4294967296;
    return seed / 4294967296;
  };

  const refreshed = refreshTiles(state, rng);
  assert.equal(refreshed.tiles.length, 9);
  assert.deepEqual(refreshed.selectedIds, []);
  assert.equal(refreshed.feedback, null);
  assert.equal(refreshed.isError, false);
  assert.equal(refreshed.completed, false);

  const origIds = STAGE1_TILE_POOL.map((t) => t.id);
  const nextIds = refreshed.tiles.map((t) => t.id);
  assert.notDeepEqual(nextIds, origIds);
  assert.deepEqual([...nextIds].sort(), [...origIds].sort());
});

test('evaluateStage1Selection enforces exact 3 targets and distinct CAP reasons for traps', () => {
  const targetIds = STAGE1_TILE_POOL.filter((t) => t.isTarget).map((t) => t.id);

  const win = evaluateStage1Selection(STAGE1_TILE_POOL, targetIds);
  assert.equal(win.passed, true);
  assert.equal(win.cap, false);
  assert.equal(win.reason, 'passed');

  const cases = [
    { name: 'empty', ids: [], reason: 'empty', snippet: 'ยังไม่ได้เลือก' },
    { name: 'rot-rd trap', ids: [...targetIds, 'rot-rd-cadet'], reason: 'rot-rd', snippet: 'รักษาดินแดน' },
    { name: 'rot-car trap', ids: ['rot-water-plants', 'rot-car-sedan'], reason: 'rot-car', snippet: "'รถ'" },
    { name: 'rot-taste trap', ids: ['rot-water-plants', 'rot-taste-delicious'], reason: 'rot-taste', snippet: "'รส'" },
    { name: 'incomplete targets', ids: ['rot-water-plants', 'rot-conch'], reason: 'incomplete', snippet: 'ไม่ครบทุกช่อง' }
  ];

  for (const tc of cases) {
    const res = evaluateStage1Selection(STAGE1_TILE_POOL, tc.ids);
    assert.equal(res.passed, false, tc.name);
    assert.equal(res.cap, true, tc.name);
    assert.equal(res.reason, tc.reason, tc.name);
    assert.ok(res.message.includes('CAP!'), tc.name);
    assert.ok(res.message.includes(tc.snippet), tc.name);
  }
});
