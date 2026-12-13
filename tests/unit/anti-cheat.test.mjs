import test from 'node:test';
import assert from 'node:assert/strict';
import { CHANT_PARTS } from '../../src/stages/stage5-manussosi/chant-data.js';
import {
  ANTI_CHEAT_MESSAGES,
  HANDS_DOWN_COOLDOWN_MS,
  SILENT_WAI_THRESHOLD_MS,
  TOO_QUIET_COOLDOWN_MS,
  createInitialState,
  skipCurrentPart,
  stepAntiCheat
} from '../../src/stages/stage5-manussosi/anti-cheat.js';

function runSteps(initialState, steps) {
  let state = initialState;
  const allEvents = [];
  for (const step of steps) {
    const res = stepAntiCheat(state, step);
    state = res.state;
    allEvents.push(...res.events);
  }
  return { state, events: allEvents };
}

test('dual-signal progress advances only when isWai && isChanting across all 3 parts', () => {
  let state = createInitialState();
  let now = 0;

  // Part 1: อามะ ภันเต (1 rep, 2200ms)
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
  assert.equal(CHANT_PARTS[state.partIndex].pali, 'นะโม ตัสสะ ภะคะวะโต อะระหะโต สัมมาสัมพุทธัสสะ');

  // Part 2: นะโม (3 reps, 2400ms each -> 1/3, 2/3, 3/3)
  for (let rep = 0; rep < 3; rep += 1) {
    assert.equal(state.partIndex, 1);
    assert.equal(state.repIndex, rep);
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
      assert.equal(state.partProgress, 0);
    } else {
      assert.deepEqual(repDone.events, ['REP_COMPLETED', 'PART_COMPLETED']);
      assert.equal(state.partIndex, 2);
      assert.equal(state.repIndex, 0);
      assert.equal(state.partProgress, 0);
    }
  }

  // Part 3: อะระหัง (1 rep, 2500ms) -> STAGE_COMPLETED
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

  // Completed state is a no-op on subsequent steps
  const afterDone = stepAntiCheat(state, {
    dtMs: 1000,
    isWai: false,
    isChanting: false,
    nowMs: (now += 1000)
  });
  assert.deepEqual(afterDone.events, []);
  assert.equal(afterDone.state.completed, true);
});

test('voice-only without wai stalls progress at 0 with CAP! warning and clears on idle', () => {
  let state = createInitialState();

  const voiceOnly = stepAntiCheat(state, {
    dtMs: 1500,
    isWai: false,
    isChanting: true,
    nowMs: 1500
  });
  state = voiceOnly.state;
  assert.equal(state.partIndex, 0);
  assert.equal(state.partProgress, 0);
  assert.equal(state.warningCode, 'VOICE_WITHOUT_WAI');
  assert.equal(state.warningMessage, ANTI_CHEAT_MESSAGES.VOICE_WITHOUT_WAI);
  assert.equal(state.bannerVariant, 'cap');
  assert.deepEqual(voiceOnly.events, []);

  // Returning to idle clears VOICE_WITHOUT_WAI
  const idle = stepAntiCheat(state, {
    dtMs: 200,
    isWai: false,
    isChanting: false,
    nowMs: 1700
  });
  assert.equal(idle.state.warningCode, 'NONE');
  assert.equal(idle.state.bannerVariant, 'none');
});

test('hands drop mid-chant halts progress, emits PLAY_HANDS_DOWN with >=3000ms cooldown, and retains warning until wai resumes', () => {
  let state = createInitialState();

  // Start dual active
  ({ state } = runSteps(state, [
    { dtMs: 800, isWai: true, isChanting: true, nowMs: 1000 }
  ]));
  const progressBeforeDrop = state.partProgress;
  assert.ok(progressBeforeDrop > 0);
  assert.equal(state.wasDualActive, true);

  // Drop hands while still chanting
  const dropped = stepAntiCheat(state, {
    dtMs: 200,
    isWai: false,
    isChanting: true,
    nowMs: 1200
  });
  state = dropped.state;
  assert.equal(state.partProgress, progressBeforeDrop);
  assert.equal(state.warningCode, 'HANDS_DROPPED');
  assert.equal(state.warningMessage, ANTI_CHEAT_MESSAGES.HANDS_DROPPED);
  assert.equal(state.bannerVariant, 'cap');
  assert.deepEqual(dropped.events, ['PLAY_HANDS_DOWN']);

  // Retains HANDS_DROPPED during subsequent !isWai && !isChanting and !isWai && isChanting
  const idleAfterDrop = stepAntiCheat(state, {
    dtMs: 400,
    isWai: false,
    isChanting: false,
    nowMs: 1600
  });
  state = idleAfterDrop.state;
  assert.equal(state.warningCode, 'HANDS_DROPPED');
  assert.equal(state.partProgress, progressBeforeDrop);
  assert.deepEqual(idleAfterDrop.events, []);

  const voiceAfterDrop = stepAntiCheat(state, {
    dtMs: 300,
    isWai: false,
    isChanting: true,
    nowMs: 1900
  });
  state = voiceAfterDrop.state;
  assert.equal(state.warningCode, 'HANDS_DROPPED');
  assert.deepEqual(voiceAfterDrop.events, []);

  // Resume wai + chant clears warning, then drop within < 3000ms cooldown
  ({ state } = runSteps(state, [
    { dtMs: 100, isWai: true, isChanting: true, nowMs: 2500 }
  ]));
  assert.equal(state.warningCode, 'NONE');

  const dropWithinCooldown = stepAntiCheat(state, {
    dtMs: 100,
    isWai: false,
    isChanting: true,
    nowMs: 1200 + HANDS_DOWN_COOLDOWN_MS - 1
  });
  state = dropWithinCooldown.state;
  assert.equal(state.warningCode, 'HANDS_DROPPED');
  assert.deepEqual(dropWithinCooldown.events, []);

  // Resume wai + chant, then drop at >= 3000ms since first PLAY_HANDS_DOWN (1200 + 3000 = 4200)
  ({ state } = runSteps(state, [
    { dtMs: 50, isWai: true, isChanting: true, nowMs: 4199 }
  ]));
  const dropAfterCooldown = stepAntiCheat(state, {
    dtMs: 50,
    isWai: false,
    isChanting: true,
    nowMs: 1200 + HANDS_DOWN_COOLDOWN_MS
  });
  assert.equal(dropAfterCooldown.state.warningCode, 'HANDS_DROPPED');
  assert.deepEqual(dropAfterCooldown.events, ['PLAY_HANDS_DOWN']);
});

test('dropping hands after silent wai does not falsely fire HANDS_DROPPED, whereas dropping at repIndex > 0 with partProgress === 0 while wasDualActive does', () => {
  // Case A: silent wai without prior dual active -> drop hands
  let silentState = createInitialState();
  ({ state: silentState } = runSteps(silentState, [
    { dtMs: 500, isWai: true, isChanting: false, nowMs: 500 }
  ]));
  const dropAfterSilent = stepAntiCheat(silentState, {
    dtMs: 100,
    isWai: false,
    isChanting: false,
    nowMs: 600
  });
  assert.equal(dropAfterSilent.state.warningCode, 'NONE');
  assert.deepEqual(dropAfterSilent.events, []);

  // Case B: complete Part 1 and rep 1 of Part 2 -> repIndex === 1, partProgress === 0, wasDualActive === true -> drop hands
  let repState = createInitialState();
  ({ state: repState } = runSteps(repState, [
    { dtMs: CHANT_PARTS[0].durationMs, isWai: true, isChanting: true, nowMs: 2200 },
    { dtMs: CHANT_PARTS[1].durationMs, isWai: true, isChanting: true, nowMs: 4600 }
  ]));
  assert.equal(repState.partIndex, 1);
  assert.equal(repState.repIndex, 1);
  assert.equal(repState.partProgress, 0);
  assert.equal(repState.wasDualActive, true);

  const dropAtBoundary = stepAntiCheat(repState, {
    dtMs: 50,
    isWai: false,
    isChanting: false,
    nowMs: 4650
  });
  assert.equal(dropAtBoundary.state.warningCode, 'HANDS_DROPPED');
  assert.deepEqual(dropAtBoundary.events, ['PLAY_HANDS_DOWN']);
});

test('silent wai warns only above 3500ms and gates PLAY_TOO_QUIET with >=5000ms cooldown', () => {
  let state = createInitialState();

  // Exactly at threshold (3500ms): no warning
  const atThreshold = stepAntiCheat(state, {
    dtMs: SILENT_WAI_THRESHOLD_MS,
    isWai: true,
    isChanting: false,
    nowMs: 3500
  });
  state = atThreshold.state;
  assert.equal(state.warningCode, 'NONE');
  assert.deepEqual(atThreshold.events, []);

  // Exceeds threshold (3501ms): triggers SILENT_WAI + PLAY_TOO_QUIET
  const overThreshold = stepAntiCheat(state, {
    dtMs: 1,
    isWai: true,
    isChanting: false,
    nowMs: 3501
  });
  state = overThreshold.state;
  assert.equal(state.warningCode, 'SILENT_WAI');
  assert.equal(state.warningMessage, ANTI_CHEAT_MESSAGES.SILENT_WAI);
  assert.equal(state.bannerVariant, 'nudge');
  assert.deepEqual(overThreshold.events, ['PLAY_TOO_QUIET']);

  // Within cooldown (< 5000ms)
  const withinCooldown = stepAntiCheat(state, {
    dtMs: 1000,
    isWai: true,
    isChanting: false,
    nowMs: 3501 + TOO_QUIET_COOLDOWN_MS - 1
  });
  state = withinCooldown.state;
  assert.equal(state.warningCode, 'SILENT_WAI');
  assert.deepEqual(withinCooldown.events, []);

  // At/after cooldown (>= 5000ms)
  const afterCooldown = stepAntiCheat(state, {
    dtMs: 1,
    isWai: true,
    isChanting: false,
    nowMs: 3501 + TOO_QUIET_COOLDOWN_MS
  });
  assert.equal(afterCooldown.state.warningCode, 'SILENT_WAI');
  assert.deepEqual(afterCooldown.events, ['PLAY_TOO_QUIET']);
});

test('skipCurrentPart advances parts cleanly and completes Stage 1 on final skip', () => {
  let state = createInitialState();
  // Seed warning state to verify skip clears it
  ({ state } = runSteps(state, [
    { dtMs: 500, isWai: false, isChanting: true, nowMs: 500 }
  ]));
  assert.equal(state.warningCode, 'VOICE_WITHOUT_WAI');

  const skip1 = skipCurrentPart(state);
  assert.equal(skip1.state.partIndex, 1);
  assert.equal(skip1.state.repIndex, 0);
  assert.equal(skip1.state.partProgress, 0);
  assert.equal(skip1.state.warningCode, 'NONE');
  assert.equal(skip1.state.completed, false);
  assert.deepEqual(skip1.events, []);

  const skip2 = skipCurrentPart(skip1.state);
  assert.equal(skip2.state.partIndex, 2);
  assert.equal(skip2.state.completed, false);
  assert.deepEqual(skip2.events, []);

  const skip3 = skipCurrentPart(skip2.state);
  assert.equal(skip3.state.completed, true);
  assert.equal(skip3.state.partProgress, 1);
  assert.deepEqual(skip3.events, ['STAGE_COMPLETED']);

  // Skipping again after completion is a no-op
  const skip4 = skipCurrentPart(skip3.state);
  assert.equal(skip4.state.completed, true);
  assert.deepEqual(skip4.events, []);
});
