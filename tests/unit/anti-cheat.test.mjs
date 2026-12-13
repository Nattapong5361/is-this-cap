import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import { CHANT_PARTS } from '../../src/stages/stage4-manussosi/chant-data.js';
import {
  ANTI_CHEAT_MESSAGES,
  HANDS_DOWN_COOLDOWN_MS,
  MANUAL_VERIFY_CAP_DURATION_MS,
  NO_WAI_COOLDOWN_MS,
  NO_WAI_TIMEOUT_MS,
  SILENT_WAI_THRESHOLD_MS,
  STAGE4_PASS_MESSAGE,
  TOO_QUIET_COOLDOWN_MS,
  VOICE_WITHOUT_WAI_COOLDOWN_MS,
  createInitialState,
  skipCurrentPart,
  stepAntiCheat,
  triggerManualCap,
  triggerManualVerifyNoWai
} from '../../src/stages/stage4-manussosi/anti-cheat.js';

const STEP = 100;

function runSteps(initialState, steps) {
  let state = initialState;
  const allEvents = [];
  for (const step of steps) {
    const res = stepAntiCheat(state, step, CHANT_PARTS);
    state = res.state;
    allEvents.push(...res.events);
  }
  return { state, events: allEvents };
}

function createSim(parts = CHANT_PARTS) {
  let state = createInitialState();
  let last = 0;
  const all = [];
  const sim = {
    at(nowMs, isWai, isChanting) {
      const dtMs = nowMs - last;
      last = nowMs;
      const r = stepAntiCheat(state, { dtMs, isWai, isChanting, nowMs }, parts);
      state = r.state;
      all.push(...r.events);
      return r.events;
    },
    advance(untilMs, isWai, isChanting) {
      const evs = [];
      while (last + STEP <= untilMs) evs.push(...sim.at(last + STEP, isWai, isChanting));
      if (last < untilMs) evs.push(...sim.at(untilMs, isWai, isChanting));
      return evs;
    },
    get state() { return state; },
    set state(s) { state = s; },
    get now() { return last; },
    all
  };
  return sim;
}

describe('stage4 data and constants', () => {
  test('CHANT_PARTS has 3 parts with requiredReps [1,3,1] and durations [2200,2400,2500]', () => {
    assert.equal(CHANT_PARTS.length, 3);
    assert.deepEqual(CHANT_PARTS.map((p) => p.requiredReps), [1, 3, 1]);
    assert.deepEqual(CHANT_PARTS.map((p) => p.durationMs), [2200, 2400, 2500]);
  });

  test('timing constants and distinct messages', () => {
    assert.equal(HANDS_DOWN_COOLDOWN_MS, 3000);
    assert.equal(VOICE_WITHOUT_WAI_COOLDOWN_MS, 3000);
    assert.equal(NO_WAI_TIMEOUT_MS, 10000);
    assert.equal(NO_WAI_COOLDOWN_MS, 10000);
    assert.equal(SILENT_WAI_THRESHOLD_MS, 3500);
    assert.equal(TOO_QUIET_COOLDOWN_MS, 5000);
    assert.equal(MANUAL_VERIFY_CAP_DURATION_MS, 4000);

    const keys = ['VOICE_WITHOUT_WAI', 'MANUAL_VERIFY_NO_WAI', 'HANDS_DROPPED', 'NO_WAI_TIMEOUT', 'SILENT_WAI'];
    for (const k of keys) {
      assert.equal(typeof ANTI_CHEAT_MESSAGES[k], 'string', k);
      assert.ok(ANTI_CHEAT_MESSAGES[k].length > 0);
    }
    assert.equal(ANTI_CHEAT_MESSAGES.VOICE_WITHOUT_WAI, ANTI_CHEAT_MESSAGES.MANUAL_VERIFY_NO_WAI);
    assert.notEqual(ANTI_CHEAT_MESSAGES.VOICE_WITHOUT_WAI, ANTI_CHEAT_MESSAGES.HANDS_DROPPED);
    assert.notEqual(ANTI_CHEAT_MESSAGES.HANDS_DROPPED, ANTI_CHEAT_MESSAGES.NO_WAI_TIMEOUT);
    assert.notEqual(ANTI_CHEAT_MESSAGES.NO_WAI_TIMEOUT, ANTI_CHEAT_MESSAGES.SILENT_WAI);
    assert.ok(STAGE4_PASS_MESSAGE.length > 0);
  });

  test('createInitialState has v2.1 noWaiMs, audio timestamps, and manualVerifyCapUntilMs', () => {
    const s = createInitialState();
    assert.equal(s.noWaiMs, 0);
    assert.equal(s.lastVoiceWithoutWaiAudioAtMs, -Infinity);
    assert.equal(s.lastNoWaiAudioAtMs, -Infinity);
    assert.equal(s.manualVerifyCapUntilMs, -Infinity);
    assert.equal(s.completed, false);
  });
});

test('dual-signal progress advances only when isWai && isChanting across all 3 parts', () => {
  let state = createInitialState();
  let now = 0;

  ({ state } = runSteps(state, [
    { dtMs: 1100, isWai: true, isChanting: true, nowMs: (now += 1100) }
  ]));
  assert.equal(state.partIndex, 0);
  assert.equal(state.repIndex, 0);
  assert.ok(state.partProgress > 0.49 && state.partProgress < 0.51);

  const p1Done = stepAntiCheat(state, {
    dtMs: 1100,
    isWai: true,
    isChanting: true,
    nowMs: (now += 1100)
  });
  state = p1Done.state;
  assert.deepEqual(p1Done.events, ['REP_COMPLETED', 'PART_COMPLETED']);
  assert.equal(state.partIndex, 1);
  assert.equal(state.repIndex, 0);
  assert.equal(state.partProgress, 0);

  for (let rep = 0; rep < 3; rep += 1) {
    const repDone = stepAntiCheat(state, {
      dtMs: CHANT_PARTS[1].durationMs,
      isWai: true,
      isChanting: true,
      nowMs: (now += CHANT_PARTS[1].durationMs)
    });
    state = repDone.state;
    if (rep < 2) {
      assert.deepEqual(repDone.events, ['REP_COMPLETED']);
      assert.equal(state.partIndex, 1);
      assert.equal(state.repIndex, rep + 1);
    } else {
      assert.deepEqual(repDone.events, ['REP_COMPLETED', 'PART_COMPLETED']);
      assert.equal(state.partIndex, 2);
      assert.equal(state.repIndex, 0);
    }
  }

  const p3Done = stepAntiCheat(state, {
    dtMs: CHANT_PARTS[2].durationMs,
    isWai: true,
    isChanting: true,
    nowMs: (now += CHANT_PARTS[2].durationMs)
  });
  state = p3Done.state;
  assert.deepEqual(p3Done.events, ['REP_COMPLETED', 'PART_COMPLETED', 'STAGE_COMPLETED']);
  assert.equal(state.completed, true);
  assert.equal(state.partProgress, 1);

  const afterDone = stepAntiCheat(state, {
    dtMs: 1000,
    isWai: false,
    isChanting: false,
    nowMs: (now += 1000)
  });
  assert.deepEqual(afterDone.events, []);
  assert.equal(afterDone.state.completed, true);
});

test('voice-only without wai stalls progress, emits PLAY_VOICE_WITHOUT_WAI with 3000ms cooldown, and clears on idle before 10s', () => {
  let state = createInitialState();

  const voice1 = stepAntiCheat(state, {
    dtMs: 500,
    isWai: false,
    isChanting: true,
    nowMs: 500
  });
  state = voice1.state;
  assert.equal(state.partProgress, 0);
  assert.equal(state.warningCode, 'VOICE_WITHOUT_WAI');
  assert.equal(state.warningMessage, ANTI_CHEAT_MESSAGES.VOICE_WITHOUT_WAI);
  assert.equal(state.bannerVariant, 'cap');
  assert.deepEqual(voice1.events, ['PLAY_VOICE_WITHOUT_WAI']);

  const voiceWithinCooldown = stepAntiCheat(state, {
    dtMs: 100,
    isWai: false,
    isChanting: true,
    nowMs: 500 + VOICE_WITHOUT_WAI_COOLDOWN_MS - 1
  });
  state = voiceWithinCooldown.state;
  assert.deepEqual(voiceWithinCooldown.events, []);

  const voiceAfterCooldown = stepAntiCheat(state, {
    dtMs: 1,
    isWai: false,
    isChanting: true,
    nowMs: 500 + VOICE_WITHOUT_WAI_COOLDOWN_MS
  });
  state = voiceAfterCooldown.state;
  assert.deepEqual(voiceAfterCooldown.events, ['PLAY_VOICE_WITHOUT_WAI']);

  const idle = stepAntiCheat(state, {
    dtMs: 200,
    isWai: false,
    isChanting: false,
    nowMs: 4000
  });
  assert.equal(idle.state.warningCode, 'NONE');
  assert.equal(idle.state.bannerVariant, 'none');
});

test('noWaiMs accumulates, resets immediately on isWai, and emits repeating PLAY_NO_WAI_TIMEOUT above 10000ms', () => {
  const sim = createSim();
  const before = sim.advance(NO_WAI_TIMEOUT_MS, false, false);
  assert.deepEqual(before, []);
  assert.equal(sim.state.noWaiMs, NO_WAI_TIMEOUT_MS);
  assert.equal(sim.state.warningCode, 'NONE');

  const firstTimeout = sim.at(NO_WAI_TIMEOUT_MS + 1, false, false);
  assert.deepEqual(firstTimeout, ['PLAY_NO_WAI_TIMEOUT']);
  assert.equal(sim.state.warningCode, 'NO_WAI_TIMEOUT');
  assert.equal(sim.state.warningMessage, ANTI_CHEAT_MESSAGES.NO_WAI_TIMEOUT);
  assert.equal(sim.state.bannerVariant, 'cap');

  const withinCooldown = sim.advance(NO_WAI_TIMEOUT_MS + NO_WAI_COOLDOWN_MS, false, false);
  assert.deepEqual(withinCooldown, []);
  assert.equal(sim.state.warningCode, 'NO_WAI_TIMEOUT');

  const repeatTimeout = sim.at(NO_WAI_TIMEOUT_MS + NO_WAI_COOLDOWN_MS + 1, false, false);
  assert.deepEqual(repeatTimeout, ['PLAY_NO_WAI_TIMEOUT']);
  assert.equal(sim.state.warningCode, 'NO_WAI_TIMEOUT');

  sim.at(NO_WAI_TIMEOUT_MS + NO_WAI_COOLDOWN_MS + 100, true, false);
  assert.equal(sim.state.noWaiMs, 0);
  assert.equal(sim.state.warningCode, 'NONE');
});

test('triggerManualVerifyNoWai latches for MANUAL_VERIFY_CAP_DURATION_MS, clears on isWai or expiry, and respects higher warnings', () => {
  const init = createInitialState();
  const latched = triggerManualVerifyNoWai(init, 1000);
  assert.equal(latched.warningCode, 'MANUAL_VERIFY_NO_WAI');
  assert.equal(latched.warningMessage, ANTI_CHEAT_MESSAGES.MANUAL_VERIFY_NO_WAI);
  assert.equal(latched.bannerVariant, 'cap');
  assert.equal(latched.manualVerifyCapUntilMs, 1000 + MANUAL_VERIFY_CAP_DURATION_MS);

  const inside = stepAntiCheat(latched, { dtMs: 16, isWai: false, isChanting: false, nowMs: 4999 }, CHANT_PARTS);
  assert.equal(inside.state.warningCode, 'MANUAL_VERIFY_NO_WAI');

  const expired = stepAntiCheat(inside.state, { dtMs: 1, isWai: false, isChanting: false, nowMs: 5000 }, CHANT_PARTS);
  assert.equal(expired.state.warningCode, 'NONE');
  assert.equal(expired.state.manualVerifyCapUntilMs, -Infinity);

  // Clears immediately when isWai becomes true
  const latched2 = triggerManualVerifyNoWai(createInitialState(), 1000);
  const onWai = stepAntiCheat(latched2, { dtMs: 16, isWai: true, isChanting: false, nowMs: 1016 }, CHANT_PARTS);
  assert.equal(onWai.state.warningCode, 'NONE');
  assert.equal(onWai.state.manualVerifyCapUntilMs, -Infinity);

  // Does not overwrite HANDS_DROPPED or VOICE_WITHOUT_WAI
  const sim = createSim();
  sim.advance(500, true, true);
  sim.at(600, false, true);
  assert.equal(sim.state.warningCode, 'HANDS_DROPPED');
  const afterManual = triggerManualVerifyNoWai(sim.state, 700);
  assert.equal(afterManual.warningCode, 'HANDS_DROPPED');
});

test('strict warning priority: HANDS_DROPPED > VOICE_WITHOUT_WAI > MANUAL_VERIFY_NO_WAI > NO_WAI_TIMEOUT > SILENT_WAI > NONE', () => {
  const sim = createSim();
  sim.advance(500, true, true);
  sim.at(600, false, true);
  assert.equal(sim.state.warningCode, 'HANDS_DROPPED');

  const sManual = triggerManualVerifyNoWai(createInitialState(), 0);
  const sVoice = stepAntiCheat(sManual, { dtMs: 16, isWai: false, isChanting: true, nowMs: 16 }, CHANT_PARTS);
  assert.equal(sVoice.state.warningCode, 'VOICE_WITHOUT_WAI');

  const sTimeout = createSim();
  sTimeout.advance(NO_WAI_TIMEOUT_MS + 1, false, false);
  assert.equal(sTimeout.state.warningCode, 'NO_WAI_TIMEOUT');
  const overTimeout = triggerManualVerifyNoWai(sTimeout.state, sTimeout.now);
  assert.equal(overTimeout.warningCode, 'MANUAL_VERIFY_NO_WAI');
  const nextTick = stepAntiCheat(overTimeout, { dtMs: 50, isWai: false, isChanting: false, nowMs: sTimeout.now + 50 }, CHANT_PARTS);
  assert.equal(nextTick.state.warningCode, 'MANUAL_VERIFY_NO_WAI');
});

test('hands drop mid-chant halts progress, emits PLAY_HANDS_DOWN with >=3000ms cooldown, and retains warning until wai resumes', () => {
  let state = createInitialState();

  ({ state } = runSteps(state, [
    { dtMs: 800, isWai: true, isChanting: true, nowMs: 1000 }
  ]));
  const progressBeforeDrop = state.partProgress;
  assert.ok(progressBeforeDrop > 0);
  assert.equal(state.wasDualActive, true);

  const dropped = stepAntiCheat(state, { dtMs: 200, isWai: false, isChanting: true, nowMs: 1200 }, CHANT_PARTS);
  state = dropped.state;
  assert.equal(state.partProgress, progressBeforeDrop);
  assert.equal(state.warningCode, 'HANDS_DROPPED');
  assert.equal(state.warningMessage, ANTI_CHEAT_MESSAGES.HANDS_DROPPED);
  assert.equal(state.bannerVariant, 'cap');
  assert.deepEqual(dropped.events, ['PLAY_HANDS_DOWN']);

  const idleAfterDrop = stepAntiCheat(state, { dtMs: 400, isWai: false, isChanting: false, nowMs: 1600 }, CHANT_PARTS);
  state = idleAfterDrop.state;
  assert.equal(state.warningCode, 'HANDS_DROPPED');
  assert.deepEqual(idleAfterDrop.events, []);

  ({ state } = runSteps(state, [{ dtMs: 100, isWai: true, isChanting: true, nowMs: 2500 }]));
  assert.equal(state.warningCode, 'NONE');

  const dropWithinCooldown = stepAntiCheat(state, {
    dtMs: 100,
    isWai: false,
    isChanting: true,
    nowMs: 1200 + HANDS_DOWN_COOLDOWN_MS - 1
  }, CHANT_PARTS);
  state = dropWithinCooldown.state;
  assert.deepEqual(dropWithinCooldown.events, []);

  ({ state } = runSteps(state, [
    { dtMs: 50, isWai: true, isChanting: true, nowMs: 1200 + HANDS_DOWN_COOLDOWN_MS - 1 }
  ]));
  const dropAfterCooldown = stepAntiCheat(state, {
    dtMs: 50,
    isWai: false,
    isChanting: true,
    nowMs: 1200 + HANDS_DOWN_COOLDOWN_MS
  }, CHANT_PARTS);
  assert.deepEqual(dropAfterCooldown.events, ['PLAY_HANDS_DOWN']);
});

test('dropping hands after silent wai does not fire HANDS_DROPPED; dropping at rep boundary while wasDualActive does', () => {
  let silentState = createInitialState();
  ({ state: silentState } = runSteps(silentState, [{ dtMs: 500, isWai: true, isChanting: false, nowMs: 500 }]));
  const dropAfterSilent = stepAntiCheat(silentState, { dtMs: 100, isWai: false, isChanting: false, nowMs: 600 }, CHANT_PARTS);
  assert.equal(dropAfterSilent.state.warningCode, 'NONE');
  assert.deepEqual(dropAfterSilent.events, []);

  let repState = createInitialState();
  ({ state: repState } = runSteps(repState, [
    { dtMs: CHANT_PARTS[0].durationMs, isWai: true, isChanting: true, nowMs: 2200 },
    { dtMs: CHANT_PARTS[1].durationMs, isWai: true, isChanting: true, nowMs: 4600 }
  ]));
  assert.equal(repState.partIndex, 1);
  assert.equal(repState.repIndex, 1);
  assert.equal(repState.partProgress, 0);
  assert.equal(repState.wasDualActive, true);

  const dropAtBoundary = stepAntiCheat(repState, { dtMs: 50, isWai: false, isChanting: false, nowMs: 4650 }, CHANT_PARTS);
  assert.equal(dropAtBoundary.state.warningCode, 'HANDS_DROPPED');
  assert.deepEqual(dropAtBoundary.events, ['PLAY_HANDS_DOWN']);
});

test('silent wai warns only above 3500ms and gates PLAY_TOO_QUIET with >=5000ms cooldown', () => {
  let state = createInitialState();

  const atThreshold = stepAntiCheat(state, { dtMs: SILENT_WAI_THRESHOLD_MS, isWai: true, isChanting: false, nowMs: 3500 }, CHANT_PARTS);
  state = atThreshold.state;
  assert.equal(state.warningCode, 'NONE');
  assert.deepEqual(atThreshold.events, []);

  const overThreshold = stepAntiCheat(state, { dtMs: 1, isWai: true, isChanting: false, nowMs: 3501 }, CHANT_PARTS);
  state = overThreshold.state;
  assert.equal(state.warningCode, 'SILENT_WAI');
  assert.equal(state.warningMessage, ANTI_CHEAT_MESSAGES.SILENT_WAI);
  assert.equal(state.bannerVariant, 'nudge');
  assert.deepEqual(overThreshold.events, ['PLAY_TOO_QUIET']);

  const withinCooldown = stepAntiCheat(state, {
    dtMs: 1000,
    isWai: true,
    isChanting: false,
    nowMs: 3501 + TOO_QUIET_COOLDOWN_MS - 1
  }, CHANT_PARTS);
  state = withinCooldown.state;
  assert.deepEqual(withinCooldown.events, []);

  const afterCooldown = stepAntiCheat(state, {
    dtMs: 1,
    isWai: true,
    isChanting: false,
    nowMs: 3501 + TOO_QUIET_COOLDOWN_MS
  }, CHANT_PARTS);
  assert.deepEqual(afterCooldown.events, ['PLAY_TOO_QUIET']);
});

test('skipCurrentPart clears warnings, noWaiMs, and manualVerifyCapUntilMs and completes on final skip', () => {
  let state = createInitialState();
  ({ state } = runSteps(state, [{ dtMs: 500, isWai: false, isChanting: true, nowMs: 500 }]));
  state = triggerManualVerifyNoWai(state, 500);
  assert.equal(state.warningCode, 'VOICE_WITHOUT_WAI');
  assert.equal(state.noWaiMs, 500);

  const skip1 = skipCurrentPart(state, CHANT_PARTS);
  assert.equal(skip1.state.partIndex, 1);
  assert.equal(skip1.state.warningCode, 'NONE');
  assert.equal(skip1.state.noWaiMs, 0);
  assert.equal(skip1.state.manualVerifyCapUntilMs, -Infinity);
  assert.equal(skip1.state.completed, false);

  const skip2 = skipCurrentPart(skip1.state, CHANT_PARTS);
  const skip3 = skipCurrentPart(skip2.state, CHANT_PARTS);
  assert.equal(skip3.state.completed, true);
  assert.deepEqual(skip3.events, ['STAGE_COMPLETED']);
  assert.deepEqual(skipCurrentPart(skip3.state, CHANT_PARTS).events, []);
});

test('triggerManualCap with MANUAL_GIVE_UP shows monk give-up roast without marking completed', () => {
  const initial = createInitialState();
  const flagged = triggerManualCap(initial, 1000, 'MANUAL_GIVE_UP');
  assert.equal(flagged.manualCapCode, 'MANUAL_GIVE_UP');
  assert.equal(flagged.manualVerifyCapUntilMs, 1000 + MANUAL_VERIFY_CAP_DURATION_MS);

  const stepped = stepAntiCheat(
    flagged,
    { dtMs: STEP, isWai: false, isChanting: false, nowMs: 1100 },
    CHANT_PARTS
  );
  assert.equal(stepped.state.warningCode, 'MANUAL_GIVE_UP');
  assert.equal(stepped.state.warningMessage, ANTI_CHEAT_MESSAGES.MANUAL_GIVE_UP);
  assert.equal(stepped.state.bannerVariant, 'cap');
  assert.equal(stepped.state.completed, false);
});
