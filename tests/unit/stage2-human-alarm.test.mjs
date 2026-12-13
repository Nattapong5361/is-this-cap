import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import {
  MIN_REQUIRED_ALARMS,
  STAGE2_HINT_MESSAGE,
  ALARM_ITEMS,
  createStage2State,
  toggleAlarm,
  evaluateStage2Verify,
  evaluateStage2Decoy,
  evaluateStage2GiveUp,
  shouldShowStage2Hint
} from '../../src/stages/stage2-human-alarm/logic.js';

const timeOf = (item) =>
  Object.values(item).find((v) => typeof v === 'string' && /^\d{2}:\d{2}$/.test(v));

function stateWithEnabled(n) {
  let s = createStage2State();
  for (const alarm of s.alarms.slice(0, n)) s = toggleAlarm(s, alarm.id);
  return s;
}

describe('stage2 constants', () => {
  test('requires 6 alarms', () => {
    assert.equal(MIN_REQUIRED_ALARMS, 6);
  });

  test('hint message is a non-empty string', () => {
    assert.equal(typeof STAGE2_HINT_MESSAGE, 'string');
    assert.ok(STAGE2_HINT_MESSAGE.length > 0);
  });

  test('ALARM_ITEMS has 8 items from 06:55 to 07:30, ascending, unique ids', () => {
    assert.equal(ALARM_ITEMS.length, 8);
    const times = ALARM_ITEMS.map(timeOf);
    assert.ok(times.every(Boolean), 'every item needs an HH:MM time');
    assert.equal(times[0], '06:55');
    assert.equal(times.at(-1), '07:30');
    for (let i = 1; i < times.length; i += 1) assert.ok(times[i] > times[i - 1]);
    assert.equal(new Set(ALARM_ITEMS.map((a) => a.id)).size, 8);
  });
});

describe('createStage2State', () => {
  test('initial state shape with zero enabled alarms', () => {
    const s = createStage2State();
    assert.equal(s.alarms.length, ALARM_ITEMS.length);
    assert.equal(s.alarms.every((a) => a.enabled === false), true);
    assert.equal(s.consecutiveCaps, 0);
    assert.equal(s.completed, false);
    assert.equal(s.feedback, null);
    assert.equal(s.isError, false);
    assert.equal(evaluateStage2Verify(s).enabledCount, 0);
  });

  test('fresh state does not share alarm objects between instances', () => {
    const a = createStage2State();
    const b = createStage2State();
    toggleAlarm(a, a.alarms[0].id);
    assert.equal(evaluateStage2Verify(b).enabledCount, 0);
  });
});

describe('toggleAlarm', () => {
  test('flips alarm state and ignores unknown or completed state', () => {
    let s = createStage2State();
    const id = s.alarms[2].id;
    s = toggleAlarm(s, id);
    assert.equal(evaluateStage2Verify(s).enabledCount, 1);
    s = toggleAlarm(s, id);
    assert.equal(evaluateStage2Verify(s).enabledCount, 0);

    assert.equal(toggleAlarm(s, 'missing-alarm'), s);

    const completedState = { ...s, completed: true };
    assert.equal(toggleAlarm(completedState, id), completedState);
  });
});

describe('evaluateStage2Verify', () => {
  for (const n of [0, 1, 2, 3, 4, 5]) {
    test(`${n} enabled alarm(s) is a cap`, () => {
      const r = evaluateStage2Verify(stateWithEnabled(n));
      assert.equal(r.passed, false);
      assert.equal(r.cap, true);
      assert.equal(r.enabledCount, n);
      assert.ok(r.message.startsWith('CAP!'));
    });
  }

  for (const n of [6, 7, 8]) {
    test(`${n} enabled alarms pass`, () => {
      const r = evaluateStage2Verify(stateWithEnabled(n));
      assert.equal(r.passed, true);
      assert.equal(r.cap, false);
      assert.equal(r.enabledCount, n);
    });
  }

  test('distinct roasts for 0, 1 and 2..5', () => {
    const m0 = evaluateStage2Verify(stateWithEnabled(0)).message;
    const m1 = evaluateStage2Verify(stateWithEnabled(1)).message;
    const m2 = evaluateStage2Verify(stateWithEnabled(2)).message;
    const m5 = evaluateStage2Verify(stateWithEnabled(5)).message;
    assert.notEqual(m0, m1);
    assert.notEqual(m1, m2);
    assert.notEqual(m0, m2);
    assert.equal(m2, m5);
  });
});

describe('evaluateStage2Decoy', () => {
  test('always caps with distinct CAP! roast', () => {
    const r = evaluateStage2Decoy();
    assert.equal(r.passed, false);
    assert.equal(r.cap, true);
    assert.ok(r.message.startsWith('CAP!'));
  });
});

describe('evaluateStage2GiveUp', () => {
  test('always triggers CAP! roast trap when user tries to give up on alarm stage', () => {
    const r = evaluateStage2GiveUp();
    assert.equal(r.passed, false);
    assert.equal(r.cap, true);
    assert.ok(r.message.startsWith('CAP!'));
  });
});

describe('shouldShowStage2Hint', () => {
  test('threshold is strictly greater than 5', () => {
    assert.equal(shouldShowStage2Hint({ ...createStage2State(), consecutiveCaps: 0 }), false);
    assert.equal(shouldShowStage2Hint({ ...createStage2State(), consecutiveCaps: 5 }), false);
    assert.equal(shouldShowStage2Hint({ ...createStage2State(), consecutiveCaps: 6 }), true);
  });
});
