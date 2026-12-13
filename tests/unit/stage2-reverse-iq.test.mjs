import test from 'node:test';
import assert from 'node:assert/strict';
import {
  GIVE_UP_PHRASES,
  STAGE2_DURATION_MS,
  createStage2State,
  evaluateStage2Answer,
  normalizeAnswer,
  shouldShowEscalationHint,
  stepStage2Timer
} from '../../src/stages/stage2-reverse-iq/logic.js';

test('normalizeAnswer trims, lowercases, and collapses whitespace', () => {
  assert.equal(normalizeAnswer('  I   Don\'t  KNOW \t '), "i don't know");
  assert.equal(normalizeAnswer('  ยอมแพ้  '), 'ยอมแพ้');
  assert.equal(normalizeAnswer(null), '');
});

test('evaluateStage2Answer accepts all Thai and English give-up phrases and CAPs everything else', () => {
  for (const phrase of GIVE_UP_PHRASES) {
    const res = evaluateStage2Answer(`  ${phrase.toUpperCase()}  `);
    assert.equal(res.outcome, 'win', `phrase=${phrase}`);
    assert.equal(res.capReason, null);
  }

  const decimalCases = ['3.1415', '0.12345678901234', '-12.99999'];
  for (const val of decimalCases) {
    const res = evaluateStage2Answer(val);
    assert.equal(res.outcome, 'cap', val);
    assert.equal(res.capReason, 'high-precision-decimal', val);
    assert.ok(res.message.includes('ทศนิยม 14 ตำแหน่ง'), val);
  }

  for (const val of ['42', '3.14', 'x = 0', 'ไม่น่าใช่']) {
    const res = evaluateStage2Answer(val);
    assert.equal(res.outcome, 'cap', val);
    assert.equal(res.capReason, 'guess', val);
    assert.ok(res.message.includes('อย่ามั่ว'), val);
  }

  for (const val of ['', '   \n  ']) {
    const res = evaluateStage2Answer(val);
    assert.equal(res.outcome, 'cap');
    assert.equal(res.capReason, 'empty');
  }
});

test('stepStage2Timer counts down, respects manualPaused and modalPaused, and resets on 10s timeout', () => {
  let state = createStage2State();
  assert.equal(state.remainingMs, STAGE2_DURATION_MS);

  const step1 = stepStage2Timer(state, 4000);
  state = step1.state;
  assert.equal(step1.timedOut, false);
  assert.equal(state.remainingMs, 6000);

  // Manual pause blocks countdown
  const manualPaused = stepStage2Timer({ ...state, manualPaused: true }, 5000);
  assert.equal(manualPaused.timedOut, false);
  assert.equal(manualPaused.state.remainingMs, 6000);

  // Modal pause blocks countdown
  const modalPaused = stepStage2Timer({ ...state, modalPaused: true }, 5000);
  assert.equal(modalPaused.timedOut, false);
  assert.equal(modalPaused.state.remainingMs, 6000);

  // Timeout resets remainingMs to 10000 and increments failOrTimeoutCount
  const timedOut = stepStage2Timer(state, 6000);
  assert.equal(timedOut.timedOut, true);
  assert.equal(timedOut.state.remainingMs, STAGE2_DURATION_MS);
  assert.equal(timedOut.state.failOrTimeoutCount, 1);
  assert.equal(timedOut.state.isError, true);
  assert.ok(timedOut.timeoutMessage.includes('หมดเวลา'));
});

test('shouldShowEscalationHint activates at failOrTimeoutCount >= 3', () => {
  assert.equal(shouldShowEscalationHint({ failOrTimeoutCount: 0 }), false);
  assert.equal(shouldShowEscalationHint({ failOrTimeoutCount: 2 }), false);
  assert.equal(shouldShowEscalationHint({ failOrTimeoutCount: 3 }), true);
  assert.equal(shouldShowEscalationHint({ failOrTimeoutCount: 5 }), true);
});
