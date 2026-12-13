import test from 'node:test';
import assert from 'node:assert/strict';
import {
  createWaiStateTracker,
  evaluateEdgeOnPrayerHand,
  evaluateWaiLandmarks,
  isLikelyMobile,
  selectModelComplexity
} from '../../src/stages/stage4-manussosi/wai-detector.js';

function makeHand({ wrist, palm, tip }) {
  const landmarks = Array.from({ length: 21 }, () => ({ x: 0.5, y: 0.5, z: 0 }));
  landmarks[0] = { x: wrist.x, y: wrist.y, z: 0 };
  landmarks[9] = { x: palm.x, y: palm.y, z: 0 };
  landmarks[12] = { x: tip.x, y: tip.y, z: 0 };
  return landmarks;
}

test('evaluateWaiLandmarks classifies hand count, proximity, and upright orientation', () => {
  const leftUpright = makeHand({
    wrist: { x: 0.46, y: 0.72 },
    palm: { x: 0.47, y: 0.56 },
    tip: { x: 0.48, y: 0.36 }
  });
  const rightUpright = makeHand({
    wrist: { x: 0.54, y: 0.72 },
    palm: { x: 0.53, y: 0.56 },
    tip: { x: 0.52, y: 0.36 }
  });

  const cases = [
    {
      name: '0 hands -> false',
      landmarks: [],
      expectedWai: false,
      expectedCount: 0
    },
    {
      name: '1 hand -> false',
      landmarks: [leftUpright],
      expectedWai: false,
      expectedCount: 1
    },
    {
      name: '2 hands far apart -> false',
      landmarks: [
        leftUpright,
        makeHand({
          wrist: { x: 0.80, y: 0.72 },
          palm: { x: 0.80, y: 0.56 },
          tip: { x: 0.80, y: 0.36 }
        })
      ],
      expectedWai: false,
      expectedCount: 2
    },
    {
      name: '2 hands palms close but fingertips splayed apart -> false',
      landmarks: [
        leftUpright,
        makeHand({
          wrist: { x: 0.54, y: 0.72 },
          palm: { x: 0.53, y: 0.56 },
          tip: { x: 0.78, y: 0.36 }
        })
      ],
      expectedWai: false,
      expectedCount: 2
    },
    {
      name: '2 hands close & upright -> true',
      landmarks: [leftUpright, rightUpright],
      expectedWai: true,
      expectedCount: 2
    },
    {
      name: '2 hands close but inverted/upside-down -> false',
      landmarks: [
        makeHand({
          wrist: { x: 0.46, y: 0.30 },
          palm: { x: 0.47, y: 0.48 },
          tip: { x: 0.48, y: 0.68 }
        }),
        makeHand({
          wrist: { x: 0.54, y: 0.30 },
          palm: { x: 0.53, y: 0.48 },
          tip: { x: 0.52, y: 0.68 }
        })
      ],
      expectedWai: false,
      expectedCount: 2
    }
  ];

  for (const tc of cases) {
    const res = evaluateWaiLandmarks(tc.landmarks);
    assert.equal(res.isWai, tc.expectedWai, tc.name);
    assert.equal(res.handCount, tc.expectedCount, tc.name);
    if (tc.expectedCount < 2) {
      assert.equal(res.palmDistance, null, tc.name);
      assert.equal(res.tipDistance, null, tc.name);
    } else {
      assert.equal(typeof res.palmDistance, 'number', tc.name);
      assert.equal(typeof res.tipDistance, 'number', tc.name);
    }
  }
});

function makeFull21Hand({
  wrist,
  thumbTip,
  indexMcp,
  indexTip,
  middleMcp,
  middleTip,
  ringTip,
  pinkyMcp
}) {
  const landmarks = Array.from({ length: 21 }, () => ({ x: middleMcp.x, y: middleMcp.y, z: 0 }));
  landmarks[0] = { x: wrist.x, y: wrist.y, z: 0 };
  landmarks[4] = { x: thumbTip.x, y: thumbTip.y, z: 0 };
  landmarks[5] = { x: indexMcp.x, y: indexMcp.y, z: 0 };
  landmarks[8] = { x: indexTip.x, y: indexTip.y, z: 0 };
  landmarks[9] = { x: middleMcp.x, y: middleMcp.y, z: 0 };
  landmarks[12] = { x: middleTip.x, y: middleTip.y, z: 0 };
  landmarks[16] = { x: ringTip.x, y: ringTip.y, z: 0 };
  landmarks[17] = { x: pinkyMcp.x, y: pinkyMcp.y, z: 0 };
  return landmarks;
}

test('evaluateWaiLandmarks adapts to close-up 21-point webcam hands and V-angled wai', () => {
  // Close-up hands (handScale ~ 0.22, mcp9 dist = 0.26 > old 0.18 threshold)
  const leftClose = makeFull21Hand({
    wrist: { x: 0.36, y: 0.80 },
    thumbTip: { x: 0.44, y: 0.56 },
    indexMcp: { x: 0.41, y: 0.58 },
    indexTip: { x: 0.45, y: 0.36 },
    middleMcp: { x: 0.37, y: 0.58 },
    middleTip: { x: 0.42, y: 0.34 },
    ringTip: { x: 0.38, y: 0.36 },
    pinkyMcp: { x: 0.33, y: 0.60 }
  });
  const rightClose = makeFull21Hand({
    wrist: { x: 0.64, y: 0.80 },
    thumbTip: { x: 0.56, y: 0.56 },
    indexMcp: { x: 0.59, y: 0.58 },
    indexTip: { x: 0.55, y: 0.36 },
    middleMcp: { x: 0.63, y: 0.58 },
    middleTip: { x: 0.58, y: 0.34 },
    ringTip: { x: 0.62, y: 0.36 },
    pinkyMcp: { x: 0.67, y: 0.60 }
  });
  const closeRes = evaluateWaiLandmarks([leftClose, rightClose]);
  assert.equal(closeRes.isWai, true);

  // V-angled wai: outer middle MCPs apart (0.38) while index knuckles & fingertips touch (~0.04)
  const leftAngled = makeFull21Hand({
    wrist: { x: 0.30, y: 0.78 },
    thumbTip: { x: 0.47, y: 0.52 },
    indexMcp: { x: 0.48, y: 0.58 },
    indexTip: { x: 0.49, y: 0.35 },
    middleMcp: { x: 0.31, y: 0.58 },
    middleTip: { x: 0.36, y: 0.35 },
    ringTip: { x: 0.32, y: 0.38 },
    pinkyMcp: { x: 0.25, y: 0.60 }
  });
  const rightAngled = makeFull21Hand({
    wrist: { x: 0.70, y: 0.78 },
    thumbTip: { x: 0.53, y: 0.52 },
    indexMcp: { x: 0.52, y: 0.58 },
    indexTip: { x: 0.51, y: 0.35 },
    middleMcp: { x: 0.69, y: 0.58 },
    middleTip: { x: 0.64, y: 0.35 },
    ringTip: { x: 0.68, y: 0.38 },
    pinkyMcp: { x: 0.75, y: 0.60 }
  });
  const angledRes = evaluateWaiLandmarks([leftAngled, rightAngled]);
  assert.equal(angledRes.isWai, true);
});

test('evaluateEdgeOnPrayerHand distinguishes narrow edge-on prayer hand from flat open hand or fist', () => {
  const edgePrayer = makeFull21Hand({
    wrist: { x: 0.50, y: 0.78 },
    thumbTip: { x: 0.51, y: 0.56 },
    indexMcp: { x: 0.49, y: 0.58 },
    indexTip: { x: 0.495, y: 0.36 },
    middleMcp: { x: 0.50, y: 0.58 },
    middleTip: { x: 0.50, y: 0.34 },
    ringTip: { x: 0.505, y: 0.37 },
    pinkyMcp: { x: 0.52, y: 0.59 }
  });
  assert.equal(evaluateEdgeOnPrayerHand(edgePrayer).isEdgePrayer, true);

  const flatOpenHand = makeFull21Hand({
    wrist: { x: 0.50, y: 0.78 },
    thumbTip: { x: 0.35, y: 0.56 },
    indexMcp: { x: 0.42, y: 0.58 },
    indexTip: { x: 0.41, y: 0.36 },
    middleMcp: { x: 0.50, y: 0.58 },
    middleTip: { x: 0.50, y: 0.34 },
    ringTip: { x: 0.56, y: 0.37 },
    pinkyMcp: { x: 0.58, y: 0.59 }
  });
  assert.equal(evaluateEdgeOnPrayerHand(flatOpenHand).isEdgePrayer, false);

  const curledFist = makeFull21Hand({
    wrist: { x: 0.50, y: 0.78 },
    thumbTip: { x: 0.50, y: 0.60 },
    indexMcp: { x: 0.49, y: 0.58 },
    indexTip: { x: 0.49, y: 0.63 },
    middleMcp: { x: 0.50, y: 0.58 },
    middleTip: { x: 0.50, y: 0.64 },
    ringTip: { x: 0.51, y: 0.64 },
    pinkyMcp: { x: 0.52, y: 0.59 }
  });
  assert.equal(evaluateEdgeOnPrayerHand(curledFist).isEdgePrayer, false);
});

test('createWaiStateTracker holds across 2-to-1 occlusion, activates 3-frame edge-on prayer, and releases cleanly', () => {
  const tracker = createWaiStateTracker();
  const left = makeFull21Hand({
    wrist: { x: 0.46, y: 0.76 },
    thumbTip: { x: 0.48, y: 0.55 },
    indexMcp: { x: 0.47, y: 0.56 },
    indexTip: { x: 0.48, y: 0.36 },
    middleMcp: { x: 0.46, y: 0.56 },
    middleTip: { x: 0.47, y: 0.34 },
    ringTip: { x: 0.45, y: 0.37 },
    pinkyMcp: { x: 0.44, y: 0.58 }
  });
  const right = makeFull21Hand({
    wrist: { x: 0.54, y: 0.76 },
    thumbTip: { x: 0.52, y: 0.55 },
    indexMcp: { x: 0.53, y: 0.56 },
    indexTip: { x: 0.52, y: 0.36 },
    middleMcp: { x: 0.54, y: 0.56 },
    middleTip: { x: 0.53, y: 0.34 },
    ringTip: { x: 0.55, y: 0.37 },
    pinkyMcp: { x: 0.56, y: 0.58 }
  });
  const merged = makeFull21Hand({
    wrist: { x: 0.50, y: 0.76 },
    thumbTip: { x: 0.51, y: 0.55 },
    indexMcp: { x: 0.49, y: 0.56 },
    indexTip: { x: 0.495, y: 0.36 },
    middleMcp: { x: 0.50, y: 0.56 },
    middleTip: { x: 0.50, y: 0.34 },
    ringTip: { x: 0.505, y: 0.37 },
    pinkyMcp: { x: 0.52, y: 0.58 }
  });
  const farRight = makeFull21Hand({
    wrist: { x: 0.85, y: 0.76 },
    thumbTip: { x: 0.83, y: 0.55 },
    indexMcp: { x: 0.84, y: 0.56 },
    indexTip: { x: 0.84, y: 0.36 },
    middleMcp: { x: 0.85, y: 0.56 },
    middleTip: { x: 0.85, y: 0.34 },
    ringTip: { x: 0.86, y: 0.37 },
    pinkyMcp: { x: 0.88, y: 0.58 }
  });

  // 2-hand wai -> 1-hand occlusion hold
  assert.equal(tracker.update([left, right], 1000).isWai, true);
  const held = tracker.update([merged], 1100);
  assert.equal(held.isWai, true);
  assert.equal(held.detectionMode, 'occlusion-hold');

  // Separating 2 hands releases after 2 miss frames
  tracker.update([left, farRight], 1200);
  assert.equal(tracker.update([left, farRight], 1250).isWai, false);

  // Starting directly in 1-hand knife-edge prayer requires 3 consecutive frames
  tracker.reset();
  assert.equal(tracker.update([merged], 2000).isWai, false);
  assert.equal(tracker.update([merged], 2050).isWai, false);
  const edgeActive = tracker.update([merged], 2100);
  assert.equal(edgeActive.isWai, true);
  assert.equal(edgeActive.detectionMode, 'edge-on');

  // Dropping hands completely (0 hands) releases after 4 miss frames
  for (let i = 0; i < 3; i += 1) {
    assert.equal(tracker.update([], 2200 + i * 50).isWai, true);
  }
  assert.equal(tracker.update([], 2400).isWai, false);
});

test('selectModelComplexity uses Lite (0) on mobile and Full (1) on desktop', () => {
  assert.equal(isLikelyMobile({ userAgent: 'Mozilla/5.0 (Linux; Android 14)', maxTouchPoints: 5 }), true);
  assert.equal(isLikelyMobile({ userAgent: 'Mozilla/5.0 (Windows NT 10.0; Win64; x64)', maxTouchPoints: 0 }), false);
  assert.equal(selectModelComplexity({ userAgent: 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0)', maxTouchPoints: 5 }), 0);
  assert.equal(selectModelComplexity({ userAgent: 'Mozilla/5.0 (Windows NT 10.0; Win64; x64)', maxTouchPoints: 0 }), 1);
});
