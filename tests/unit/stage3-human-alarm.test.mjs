import test from 'node:test';
import assert from 'node:assert/strict';
import {
  ALARM_ITEMS,
  MIN_REQUIRED_ALARMS,
  createStage3State,
  evaluateStage3Decoy,
  evaluateStage3Verify,
  toggleAlarm
} from '../../src/stages/stage3-human-alarm/logic.js';

test('ALARM_ITEMS defines 8 morning alarms all disabled initially', () => {
  assert.equal(ALARM_ITEMS.length, 8);
  assert.equal(MIN_REQUIRED_ALARMS, 6);
  assert.equal(ALARM_ITEMS[0].time, '06:55');
  assert.equal(ALARM_ITEMS[7].time, '07:30');
  const state = createStage3State();
  assert.equal(state.alarms.every((a) => a.enabled === false), true);
});

test('toggleAlarm flips alarm state and ignores unknown or completed state', () => {
  let state = createStage3State();
  state = toggleAlarm(state, 'alarm-0655');
  assert.equal(state.alarms[0].enabled, true);

  state = toggleAlarm(state, 'alarm-0655');
  assert.equal(state.alarms[0].enabled, false);

  assert.equal(toggleAlarm(state, 'missing-alarm'), state);

  const completedState = { ...state, completed: true };
  assert.equal(toggleAlarm(completedState, 'alarm-0655'), completedState);
});

test('evaluateStage3Verify CAPs 0, 1, and 2..5 alarms and passes >= 6 alarms', () => {
  const enableCount = (n) => {
    let s = createStage3State();
    for (let i = 0; i < n; i += 1) {
      s = toggleAlarm(s, ALARM_ITEMS[i].id);
    }
    return s;
  };

  const zero = evaluateStage3Verify(enableCount(0));
  assert.equal(zero.passed, false);
  assert.equal(zero.cap, true);
  assert.equal(zero.enabledCount, 0);
  assert.ok(zero.message.includes('ไม่ตั้งปลุกสักอัน'));

  const one = evaluateStage3Verify(enableCount(1));
  assert.equal(one.passed, false);
  assert.equal(one.cap, true);
  assert.equal(one.enabledCount, 1);
  assert.ok(one.message.includes('ตั้งปลุกแค่อันเดียว'));

  for (const count of [2, 3, 4, 5]) {
    const res = evaluateStage3Verify(enableCount(count));
    assert.equal(res.passed, false, `count=${count}`);
    assert.equal(res.cap, true, `count=${count}`);
    assert.equal(res.enabledCount, count);
    assert.ok(res.message.includes(`แค่ ${count} อัน`), `count=${count}`);
  }

  for (const count of [6, 7, 8]) {
    const res = evaluateStage3Verify(enableCount(count));
    assert.equal(res.passed, true, `count=${count}`);
    assert.equal(res.cap, false, `count=${count}`);
    assert.equal(res.enabledCount, count);
  }
});

test('evaluateStage3Decoy always triggers CAP warning', () => {
  const decoy = evaluateStage3Decoy();
  assert.equal(decoy.passed, false);
  assert.equal(decoy.cap, true);
  assert.ok(decoy.message.includes('CAP!'));
});
