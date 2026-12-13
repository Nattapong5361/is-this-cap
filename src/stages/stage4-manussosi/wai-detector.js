const DEFAULT_THRESHOLDS = Object.freeze({
  maxPalmDist: 0.22,
  maxTipDist: 0.22,
  uprightSlack: 0.10
});

const FULL_HAND_INDICES = [0, 4, 5, 8, 9, 12, 16, 17];
const SEND_TIMEOUT_MS = 3500;
const INIT_TIMEOUT_MS = 15000;
const CAPTURE_INTERVAL_MS = 50;

export function isLikelyMobile(nav = typeof navigator !== 'undefined' ? navigator : null) {
  if (!nav) return false;
  const ua = String(nav.userAgent || '');
  return Number(nav.maxTouchPoints || 0) > 1 || /Android|iPhone|iPad|iPod|Mobile/i.test(ua);
}

export function selectModelComplexity(nav = typeof navigator !== 'undefined' ? navigator : null) {
  return isLikelyMobile(nav) ? 0 : 1;
}

let prewarmPromise = null;

export function prewarmWaiDetector({ vendorBase = './vendor/mediapipe/hands/' } = {}) {
  if (prewarmPromise || typeof window === 'undefined' || typeof fetch !== 'function') {
    return prewarmPromise ?? Promise.resolve();
  }
  if (typeof navigator !== 'undefined' && navigator.connection?.saveData) {
    return Promise.resolve();
  }

  const complexity = selectModelComplexity();
  const modelFile = complexity === 0 ? 'hand_landmark_lite.tflite' : 'hand_landmark_full.tflite';
  const assets = [
    'hands.binarypb',
    'hands_solution_packed_assets_loader.js',
    'hands_solution_simd_wasm_bin.js',
    'hands_solution_simd_wasm_bin.wasm',
    'hands_solution_packed_assets.data',
    modelFile
  ];

  prewarmPromise = Promise.all([
    loadHandsScript(vendorBase).catch(() => {}),
    ...assets.map((name) => fetch(`${vendorBase}${name}`, { cache: 'force-cache' }).catch(() => {}))
  ]).then(() => {});

  return prewarmPromise;
}

function hasValidPoint(landmark) {
  return (
    landmark &&
    typeof landmark.x === 'number' &&
    Number.isFinite(landmark.x) &&
    typeof landmark.y === 'number' &&
    Number.isFinite(landmark.y)
  );
}

function dist(a, b) {
  return Math.hypot(a.x - b.x, a.y - b.y);
}

function isFullHand(hand) {
  if (!hand) return false;
  for (const idx of FULL_HAND_INDICES) {
    if (!hasValidPoint(hand[idx])) return false;
  }
  return (
    dist(hand[5], hand[17]) > 0.005 ||
    (dist(hand[5], hand[8]) > 0.005 && dist(hand[4], hand[8]) > 0.005)
  );
}

export function evaluateWaiLandmarks(multiHandLandmarks, thresholds = null) {
  const handCount = Array.isArray(multiHandLandmarks) ? multiHandLandmarks.length : 0;
  if (handCount < 2) {
    return { isWai: false, handCount, palmDistance: null, tipDistance: null };
  }

  const handA = multiHandLandmarks[0];
  const handB = multiHandLandmarks[1];
  if (
    !handA ||
    !handB ||
    !hasValidPoint(handA[0]) ||
    !hasValidPoint(handA[9]) ||
    !hasValidPoint(handA[12]) ||
    !hasValidPoint(handB[0]) ||
    !hasValidPoint(handB[9]) ||
    !hasValidPoint(handB[12])
  ) {
    return { isWai: false, handCount, palmDistance: null, tipDistance: null };
  }

  const handScale = Math.max(dist(handA[9], handA[0]), dist(handB[9], handB[0]), 0.08);
  const mcp9Dist = dist(handA[9], handB[9]);
  const tip12Dist = dist(handA[12], handB[12]);

  const useFullGeometry = isFullHand(handA) && isFullHand(handB);
  const palmDistance = useFullGeometry
    ? Math.min(mcp9Dist, dist(handA[5], handB[5]), 0.5 * (dist(handA[0], handB[0]) + mcp9Dist))
    : mcp9Dist;
  const tipDistance = useFullGeometry
    ? Math.min(tip12Dist, dist(handA[8], handB[8]), 0.5 * (tip12Dist + dist(handA[4], handB[4])))
    : tip12Dist;

  const effectiveMaxPalmDist =
    thresholds?.maxPalmDist ??
    Math.min(0.36, Math.max(DEFAULT_THRESHOLDS.maxPalmDist, handScale * 1.6));
  const effectiveMaxTipDist =
    thresholds?.maxTipDist ??
    Math.min(0.34, Math.max(DEFAULT_THRESHOLDS.maxTipDist, handScale * 1.6));
  const uprightSlack = thresholds?.uprightSlack ?? DEFAULT_THRESHOLDS.uprightSlack;

  const bothUpright =
    handA[12].y <= handA[0].y + uprightSlack &&
    handB[12].y <= handB[0].y + uprightSlack;

  const isWai = palmDistance <= effectiveMaxPalmDist && tipDistance <= effectiveMaxTipDist && bothUpright;

  return {
    isWai,
    handCount,
    palmDistance,
    tipDistance,
    handScale,
    effectiveMaxPalmDist,
    effectiveMaxTipDist,
    bothUpright
  };
}

export function evaluateEdgeOnPrayerHand(hand) {
  if (!isFullHand(hand)) {
    return { isEdgePrayer: false, knuckleRatio: null };
  }

  const handScale = Math.max(dist(hand[9], hand[0]), 0.06);
  const knuckleSpan = dist(hand[5], hand[17]);
  const knuckleRatio = knuckleSpan / handScale;

  const fingersExtendedUp =
    hand[12].y <= hand[9].y - 0.32 * handScale &&
    hand[8].y <= hand[5].y - 0.28 * handScale &&
    hand[9].y <= hand[0].y + 0.08;
  const fingersTogether =
    dist(hand[8], hand[12]) <= 0.36 * handScale &&
    dist(hand[12], hand[16]) <= 0.36 * handScale;
  const inCenterZone =
    hand[9].x >= 0.18 &&
    hand[9].x <= 0.82 &&
    hand[9].y >= 0.12 &&
    hand[9].y <= 0.92;

  const isEdgePrayer = fingersExtendedUp && fingersTogether && knuckleRatio <= 0.46 && inCenterZone;
  return { isEdgePrayer, knuckleRatio };
}

export function createWaiStateTracker() {
  let activeWai = false;
  let anchorPoint = null;
  let lastConvergedAtMs = Number.NEGATIVE_INFINITY;
  let edgeFrames = 0;
  let missFrames = 0;
  let detectionMode = 'none';

  return {
    update(multiHandLandmarks, nowMs = Date.now()) {
      const hands = Array.isArray(multiHandLandmarks) ? multiHandLandmarks : [];
      const handCount = hands.length;

      if (handCount >= 2) {
        const evaluated = evaluateWaiLandmarks(hands);
        const hysteresisOk =
          activeWai &&
          !evaluated.isWai &&
          evaluated.palmDistance !== null &&
          evaluated.bothUpright &&
          evaluated.palmDistance <= evaluated.effectiveMaxPalmDist * 1.15 &&
          evaluated.tipDistance <= evaluated.effectiveMaxTipDist * 1.15;
        const isTwoHandWai = evaluated.isWai || hysteresisOk;

        if (evaluated.palmDistance !== null && evaluated.bothUpright && (isTwoHandWai || evaluated.palmDistance <= 0.42)) {
          anchorPoint = {
            x: (hands[0][9].x + hands[1][9].x) * 0.5,
            y: (hands[0][9].y + hands[1][9].y) * 0.5
          };
          lastConvergedAtMs = nowMs;
        }

        if (isTwoHandWai) {
          activeWai = true;
          missFrames = 0;
          edgeFrames = 0;
          detectionMode = 'two-hands';
          return {
            isWai: true,
            handCount,
            palmDistance: evaluated.palmDistance,
            tipDistance: evaluated.tipDistance,
            detectionMode
          };
        }

        edgeFrames = 0;
        missFrames += 1;
        if (missFrames >= 2) {
          activeWai = false;
          detectionMode = 'none';
        }
        return {
          isWai: activeWai,
          handCount,
          palmDistance: evaluated.palmDistance,
          tipDistance: evaluated.tipDistance,
          detectionMode: activeWai ? detectionMode : 'none'
        };
      }

      if (handCount === 1) {
        const hand = hands[0];
        if (hand && hasValidPoint(hand[0]) && hasValidPoint(hand[9]) && hasValidPoint(hand[12])) {
          const upright = hand[12].y <= hand[0].y + DEFAULT_THRESHOLDS.uprightSlack;
          const edge = evaluateEdgeOnPrayerHand(hand);
          const nearAnchor =
            anchorPoint !== null &&
            nowMs - lastConvergedAtMs <= 1000 &&
            dist(hand[9], anchorPoint) <= 0.18;
          const notWideOpen = !isFullHand(hand) || (edge.knuckleRatio !== null && edge.knuckleRatio <= 0.65);

          if (nearAnchor && upright && notWideOpen) {
            activeWai = true;
            missFrames = 0;
            anchorPoint = { x: hand[9].x, y: hand[9].y };
            lastConvergedAtMs = nowMs;
            detectionMode = 'occlusion-hold';
            return {
              isWai: true,
              handCount,
              palmDistance: null,
              tipDistance: null,
              detectionMode
            };
          }

          if (edge.isEdgePrayer) {
            edgeFrames += 1;
            missFrames = 0;
            if (edgeFrames >= 3) {
              activeWai = true;
              anchorPoint = { x: hand[9].x, y: hand[9].y };
              lastConvergedAtMs = nowMs;
              detectionMode = 'edge-on';
            }
            return {
              isWai: activeWai,
              handCount,
              palmDistance: null,
              tipDistance: null,
              detectionMode: activeWai ? detectionMode : 'none'
            };
          }
        }
      }

      edgeFrames = 0;
      missFrames += 1;
      if (missFrames >= 4) {
        activeWai = false;
        detectionMode = 'none';
      }
      return {
        isWai: activeWai,
        handCount,
        palmDistance: null,
        tipDistance: null,
        detectionMode: activeWai ? detectionMode : 'none'
      };
    },

    reset() {
      activeWai = false;
      anchorPoint = null;
      lastConvergedAtMs = Number.NEGATIVE_INFINITY;
      edgeFrames = 0;
      missFrames = 0;
      detectionMode = 'none';
    }
  };
}

const scriptLoadPromises = new Map();

function loadHandsScript(vendorBase) {
  if (typeof window === 'undefined' || typeof document === 'undefined') {
    return Promise.reject(new Error('DOM unavailable'));
  }
  if (typeof window.Hands === 'function') {
    return Promise.resolve(window.Hands);
  }
  const src = `${vendorBase}hands.js`;
  if (scriptLoadPromises.has(src)) {
    return scriptLoadPromises.get(src);
  }

  const promise = new Promise((resolve, reject) => {
    const existing = document.querySelector(`script[data-mediapipe-hands="${src}"]`);
    if (existing) {
      if (typeof window.Hands === 'function') {
        resolve(window.Hands);
        return;
      }
      existing.addEventListener('load', () => resolve(window.Hands), { once: true });
      existing.addEventListener('error', () => reject(new Error('Failed to load MediaPipe Hands')), { once: true });
      return;
    }

    const script = document.createElement('script');
    script.src = src;
    script.async = true;
    script.dataset.mediapipeHands = src;
    script.addEventListener('load', () => {
      if (typeof window.Hands === 'function') {
        resolve(window.Hands);
      } else {
        reject(new Error('MediaPipe Hands constructor missing'));
      }
    }, { once: true });
    script.addEventListener('error', () => {
      scriptLoadPromises.delete(src);
      reject(new Error('Failed to load MediaPipe Hands script'));
    }, { once: true });
    document.head.appendChild(script);
  });

  scriptLoadPromises.set(src, promise);
  return promise;
}

export function createWaiDetector({ videoEl, vendorBase = './vendor/mediapipe/hands/' } = {}) {
  let running = false;
  let timerId = null;
  let inFlight = false;
  let hands = null;
  const tracker = createWaiStateTracker();
  const captureCanvas = typeof document !== 'undefined' ? document.createElement('canvas') : null;
  const captureCtx = captureCanvas ? captureCanvas.getContext('2d', { willReadFrequently: false }) : null;

  function makeEmptySample(status = 'loading', error = null) {
    return {
      isWai: false,
      handCount: 0,
      palmDistance: null,
      tipDistance: null,
      ready: status === 'ready',
      status,
      error,
      detectionMode: 'none',
      landmarks: []
    };
  }

  let sample = makeEmptySample('loading');

  function handleResults(results) {
    const landmarks = Array.isArray(results?.multiHandLandmarks) ? results.multiHandLandmarks : [];
    const tracked = tracker.update(landmarks, Date.now());
    sample = {
      ...tracked,
      ready: true,
      status: 'ready',
      error: null,
      landmarks
    };
  }

  function scheduleNext() {
    if (!running) return;
    timerId = setTimeout(tick, CAPTURE_INTERVAL_MS);
  }

  const complexity = selectModelComplexity();
  const maxCaptureDim = complexity === 0 ? 384 : 640;

  function captureFrameSource() {
    if (!captureCanvas || !captureCtx || !videoEl.videoWidth || !videoEl.videoHeight) {
      return videoEl;
    }
    const longestSide = Math.max(videoEl.videoWidth, videoEl.videoHeight);
    const scale = Math.min(1, maxCaptureDim / longestSide);
    const width = Math.max(1, Math.round(videoEl.videoWidth * scale));
    const height = Math.max(1, Math.round(videoEl.videoHeight * scale));
    if (captureCanvas.width !== width || captureCanvas.height !== height) {
      captureCanvas.width = width;
      captureCanvas.height = height;
    }
    captureCtx.drawImage(videoEl, 0, 0, width, height);
    return captureCanvas;
  }

  async function sendWithTimeout(image) {
    let timeoutId = null;
    try {
      await Promise.race([
        hands.send({ image }),
        new Promise((_, reject) => {
          timeoutId = setTimeout(() => reject(new Error('MediaPipe Hands send timed out')), SEND_TIMEOUT_MS);
        })
      ]);
    } finally {
      if (timeoutId !== null) {
        clearTimeout(timeoutId);
      }
    }
  }

  async function tick() {
    timerId = null;
    if (!running) return;

    if (!inFlight && hands && videoEl && videoEl.readyState >= 2 && videoEl.videoWidth > 0) {
      inFlight = true;
      try {
        await sendWithTimeout(captureFrameSource());
      } catch (err) {
        console.warn('[wai-detector] Frame inference error:', err);
        const tracked = tracker.update([], Date.now());
        sample = {
          ...tracked,
          ready: sample.ready,
          status: sample.status,
          error: sample.error,
          landmarks: []
        };
      } finally {
        inFlight = false;
      }
    }

    scheduleNext();
  }

  return {
    async start() {
      if (running) return;
      running = true;
      tracker.reset();
      sample = makeEmptySample('loading');

      try {
        const HandsCtor = await loadHandsScript(vendorBase);
        if (!running) return;

        hands = new HandsCtor({
          locateFile: (file) => `${vendorBase}${file}`
        });
        hands.setOptions({
          maxNumHands: 2,
          modelComplexity: complexity,
          minDetectionConfidence: 0.35,
          minTrackingConfidence: 0.35
        });
        hands.onResults(handleResults);
        if (typeof hands.initialize === 'function') {
          let initTimerId = null;
          try {
            await Promise.race([
              hands.initialize(),
              new Promise((_, reject) => {
                initTimerId = setTimeout(
                  () => reject(new Error('MediaPipe Hands initialization timed out')),
                  INIT_TIMEOUT_MS
                );
              })
            ]);
          } finally {
            if (initTimerId !== null) clearTimeout(initTimerId);
          }
        }
        if (!running) return;
        sample = { ...sample, ready: true, status: 'ready', error: null };
        scheduleNext();
      } catch (err) {
        const message = String(err?.message || err || 'Unknown MediaPipe error');
        console.warn('[wai-detector] Initialization failed:', err);
        sample = makeEmptySample('error', message);
      }
    },

    getSample() {
      return { ...sample };
    },

    getStatus() {
      return { ...sample };
    },

    stop() {
      running = false;
      if (timerId !== null) {
        clearTimeout(timerId);
        timerId = null;
      }
      tracker.reset();
      sample = makeEmptySample('loading');
      if (hands) {
        try {
          hands.close?.();
        } catch {
          // Ignore MediaPipe teardown errors.
        }
        hands = null;
      }
    }
  };
}
