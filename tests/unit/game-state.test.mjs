import test from 'node:test';
import assert from 'node:assert/strict';
import {
  STAGE_ORDER,
  createGameState,
  formatDurationMmSs
} from '../../src/core/game-state.js';

test('STAGE_ORDER lists all 4 stages in canonical v2.1 order', () => {
  assert.deepEqual(STAGE_ORDER, [
    'stage2-human-alarm',
    'stage1-reverse-iq',
    'stage3-fake-x-boss',
    'stage4-manussosi'
  ]);
  assert.equal(new Set(STAGE_ORDER).size, STAGE_ORDER.length);
});

test('formatDurationMmSs handles edge cases (negative, NaN, 0, >60m)', () => {
  const cases = [
    [-5000, '00:00'],
    [Number.NaN, '00:00'],
    [Number.POSITIVE_INFINITY, '00:00'],
    [undefined, '00:00'],
    [0, '00:00'],
    [999, '00:00'],
    [9000, '00:09'],
    [59_999, '00:59'],
    [60_000, '01:00'],
    [65_000, '01:05'],
    [3_661_000, '61:01']
  ];
  for (const [ms, expected] of cases) {
    assert.equal(formatDurationMmSs(ms), expected, `ms=${String(ms)}`);
  }
});

test('createGameState tracks startRun, recordCap, recordSkipAttempt, finishRun, and reset', () => {
  const gs = createGameState();

  const initial = gs.getSnapshot(1000);
  assert.equal(initial.totalCaps, 0);
  assert.equal(initial.skipAttempts, 0);
  assert.equal(initial.startedAtMs, null);
  assert.equal(initial.completedAtMs, null);
  assert.equal(initial.totalTimeMs, 0);
  assert.equal(initial.formattedTime, '00:00');
  assert.equal(initial.isRunning, false);
  assert.equal(initial.isCompleted, false);
  assert.equal(gs.getElapsedMs(12_345), 0);

  const started = gs.startRun(10_000);
  assert.equal(started.startedAtMs, 10_000);
  assert.equal(started.isRunning, true);
  assert.equal(gs.getElapsedMs(14_500), 4500);

  const afterCap = gs.recordCap('numeric-answer');
  assert.equal(afterCap.totalCaps, 1);
  assert.equal(afterCap.skipAttempts, 0);
  assert.equal(afterCap.lastCapReason, 'numeric-answer');

  const afterSkip1 = gs.recordSkipAttempt(15_000);
  assert.equal(afterSkip1.skipAttempts, 1);
  assert.equal(afterSkip1.totalCaps, 2);
  assert.equal(afterSkip1.lastCapReason, 'roblox-skip');

  const afterSkip2 = gs.recordSkipAttempt(16_000);
  assert.equal(afterSkip2.skipAttempts, 2);
  assert.equal(afterSkip2.totalCaps, 3);

  const finished = gs.finishRun(75_000);
  assert.equal(finished.totalTimeMs, 65_000);
  assert.equal(finished.formattedTime, '01:05');
  assert.equal(finished.isRunning, false);
  assert.equal(finished.isCompleted, true);
  assert.equal(gs.getElapsedMs(999_999), 65_000);
  assert.equal(gs.getSnapshot(999_999).totalTimeMs, 65_000);

  const resetSnap = gs.reset();
  assert.equal(resetSnap.totalCaps, 0);
  assert.equal(resetSnap.skipAttempts, 0);
  assert.equal(resetSnap.startedAtMs, null);
  assert.equal(resetSnap.completedAtMs, null);
  assert.equal(resetSnap.totalTimeMs, 0);
  assert.equal(resetSnap.formattedTime, '00:00');
});

test('finishRun when startedAtMs is null initializes startedAtMs so totalTimeMs is 0 and MM:SS is 00:00', () => {
  const gs = createGameState();
  const snap = gs.finishRun(50_000);
  assert.equal(snap.startedAtMs, 50_000);
  assert.equal(snap.completedAtMs, 50_000);
  assert.equal(snap.totalTimeMs, 0);
  assert.equal(snap.formattedTime, '00:00');
  assert.equal(snap.isCompleted, true);
});
