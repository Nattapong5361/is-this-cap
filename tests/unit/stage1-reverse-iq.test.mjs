import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import {
  STAGE1_DURATION_MS,
  STAGE1_ESCALATION_HINT,
  GIVE_UP_PHRASES,
  normalizeAnswer,
  evaluateStage1Answer,
  createStage1State,
  stepStage1Timer,
  formatRemainingSeconds,
  shouldShowEscalationHint
} from '../../src/stages/stage1-reverse-iq/logic.js';

const phrases = [...GIVE_UP_PHRASES];

describe('stage1 constants', () => {
  test('duration is 10 seconds', () => {
    assert.equal(STAGE1_DURATION_MS, 10_000);
  });

  test('escalation hint is a non-empty string', () => {
    assert.equal(typeof STAGE1_ESCALATION_HINT, 'string');
    assert.ok(STAGE1_ESCALATION_HINT.trim().length > 0);
  });

  test('GIVE_UP_PHRASES is a non-empty list of strings', () => {
    assert.ok(phrases.length > 0);
    for (const p of phrases) assert.equal(typeof p, 'string');
  });
});

describe('normalizeAnswer', () => {
  test('trims, lowercases, and collapses whitespace', () => {
    assert.equal(normalizeAnswer('  I   Don\'t  KNOW \t '), "i don't know");
    assert.equal(normalizeAnswer('  ยอมแพ้  '), 'ยอมแพ้');
    assert.equal(normalizeAnswer(null), '');
  });

  test('is idempotent', () => {
    for (const s of ['  Hello  World ', ...phrases]) {
      assert.equal(normalizeAnswer(normalizeAnswer(s)), normalizeAnswer(s));
    }
  });
});

describe('evaluateStage1Answer', () => {
  test('every give-up phrase wins (case-insensitive, padded)', () => {
    for (const phrase of phrases) {
      const r = evaluateStage1Answer(`   ${phrase.toUpperCase()}  `);
      assert.equal(r.outcome, 'win', `phrase should win: ${phrase}`);
      assert.equal(r.capReason, null);
      assert.equal(typeof r.message, 'string');
      assert.ok(r.message.length > 0);
    }
  });

  for (const input of ['', '   ', '\t\n']) {
    test(`empty input ${JSON.stringify(input)} caps with "empty"`, () => {
      const r = evaluateStage1Answer(input);
      assert.equal(r.outcome, 'cap');
      assert.equal(r.capReason, 'empty');
      assert.ok(r.message.startsWith('CAP!'));
    });
  }

  for (const input of ['42', '-3.5', '+7', '.5', '1e10', '2.5E-3', '3.14159', '0.12345678901234', '  100  ']) {
    test(`numeric input "${input}" caps with "numeric-answer"`, () => {
      const r = evaluateStage1Answer(input);
      assert.equal(r.outcome, 'cap');
      assert.equal(r.capReason, 'numeric-answer');
      assert.ok(r.message.startsWith('CAP!'));
    });
  }

  for (const input of ['about 3.14159 maybe', 'pi=3.1415', 'x 0.00001 y']) {
    test(`embedded long decimal "${input}" caps with "numeric-answer"`, () => {
      assert.equal(evaluateStage1Answer(input).capReason, 'numeric-answer');
    });
  }

  for (const input of ['banana', '12abc', 'idk maybe 3.1', 'x = 0', 'ไม่น่าใช่']) {
    test(`other guess "${input}" caps with "guess"`, () => {
      const r = evaluateStage1Answer(input);
      assert.equal(r.outcome, 'cap');
      assert.equal(r.capReason, 'guess');
      assert.ok(r.message.startsWith('CAP!'));
    });
  }

  test('empty shares the guess message; numeric has its own distinct message', () => {
    const empty = evaluateStage1Answer('').message;
    const guess = evaluateStage1Answer('banana').message;
    const numeric = evaluateStage1Answer('42').message;
    assert.equal(empty, guess);
    assert.notEqual(numeric, guess);
    assert.ok(numeric.length > 0 && guess.length > 0);
  });
});

describe('createStage1State', () => {
  test('returns the documented initial state', () => {
    assert.deepEqual(createStage1State(), {
      remainingMs: 10_000,
      consecutiveCaps: 0,
      manualPaused: false,
      modalPaused: false,
      completed: false,
      lastMessage: '',
      isError: false
    });
  });

  test('returns a fresh object each call', () => {
    assert.notEqual(createStage1State(), createStage1State());
  });
});

describe('stepStage1Timer', () => {
  test('decrements remainingMs without timing out', () => {
    const r = stepStage1Timer(createStage1State(), 3_000);
    assert.equal(r.state.remainingMs, 7_000);
    assert.equal(r.timedOut, false);
  });

  test('1ms before deadline does not time out', () => {
    const r = stepStage1Timer(createStage1State(), 9_999);
    assert.equal(r.state.remainingMs, 1);
    assert.equal(r.timedOut, false);
  });

  test('timeout resets the timer, flags error, and keeps consecutiveCaps unchanged', () => {
    const start = { ...createStage1State(), consecutiveCaps: 4 };
    const r = stepStage1Timer(start, STAGE1_DURATION_MS);
    assert.equal(r.timedOut, true);
    assert.equal(r.state.remainingMs, STAGE1_DURATION_MS);
    assert.equal(r.state.isError, true);
    assert.equal(r.state.consecutiveCaps, 4);
    assert.equal(typeof r.timeoutMessage, 'string');
    assert.ok(r.timeoutMessage.length > 0);
  });

  test('manual pause freezes the timer', () => {
    const r = stepStage1Timer({ ...createStage1State(), manualPaused: true }, 5_000);
    assert.equal(r.state.remainingMs, 10_000);
    assert.equal(r.timedOut, false);
  });

  test('modal pause freezes the timer', () => {
    const r = stepStage1Timer({ ...createStage1State(), modalPaused: true }, 50_000);
    assert.equal(r.state.remainingMs, 10_000);
    assert.equal(r.timedOut, false);
  });
});

describe('formatRemainingSeconds', () => {
  for (const ms of [10_000, 5_500, 1_000, 0]) {
    test(`formats ${ms}ms close to ${ms / 1000}s`, () => {
      const out = formatRemainingSeconds(ms);
      assert.equal(typeof out, 'string');
      const n = Number.parseFloat(out);
      assert.ok(Number.isFinite(n), `not numeric: ${out}`);
      assert.ok(Math.abs(n - ms / 1000) <= 1, `${out} too far from ${ms / 1000}`);
    });
  }
});

describe('shouldShowEscalationHint', () => {
  test('false at 0..5 consecutive caps, true at 6+', () => {
    assert.equal(shouldShowEscalationHint({ ...createStage1State(), consecutiveCaps: 0 }), false);
    assert.equal(shouldShowEscalationHint({ ...createStage1State(), consecutiveCaps: 5 }), false);
    assert.equal(shouldShowEscalationHint({ ...createStage1State(), consecutiveCaps: 6 }), true);
  });
});
