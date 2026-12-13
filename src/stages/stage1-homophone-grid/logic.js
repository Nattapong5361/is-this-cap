export const STAGE1_TILE_POOL = Object.freeze([
  Object.freeze({
    id: 'rot-water-plants',
    word: 'รด',
    label: 'รดน้ำต้นไม้',
    icon: '🚿',
    isTarget: true,
    category: 'target'
  }),
  Object.freeze({
    id: 'rot-conch',
    word: 'รด',
    label: 'รดน้ำสังข์',
    icon: '🐚',
    isTarget: true,
    category: 'target'
  }),
  Object.freeze({
    id: 'rot-rain-roof',
    word: 'รด',
    label: 'ฝนรดหลังคา',
    icon: '🌧️',
    isTarget: true,
    category: 'target'
  }),
  Object.freeze({
    id: 'rot-car-sedan',
    word: 'รถ',
    label: 'รถยนต์',
    icon: '🚗',
    isTarget: false,
    category: 'rot-car'
  }),
  Object.freeze({
    id: 'rot-car-bus8',
    word: 'รถ',
    label: 'รถเมล์สาย 8',
    icon: '🚌',
    isTarget: false,
    category: 'rot-car'
  }),
  Object.freeze({
    id: 'rot-car-traffic',
    word: 'รถ',
    label: 'รถติดไฟแดง',
    icon: '🚦',
    isTarget: false,
    category: 'rot-car'
  }),
  Object.freeze({
    id: 'rot-taste-delicious',
    word: 'รส',
    label: 'รสชาติอร่อย',
    icon: '🍜',
    isTarget: false,
    category: 'rot-taste'
  }),
  Object.freeze({
    id: 'rot-taste-mom',
    word: 'รส',
    label: 'รสมือแม่',
    icon: '🍲',
    isTarget: false,
    category: 'rot-taste'
  }),
  Object.freeze({
    id: 'rot-rd-cadet',
    word: 'ร.ด.',
    label: 'รักษาดินแดน',
    icon: '🪖',
    isTarget: false,
    category: 'rot-rd'
  })
]);

export function createInitialStage1State(tiles = STAGE1_TILE_POOL) {
  return {
    tiles: tiles.map((tile) => ({ ...tile })),
    selectedIds: [],
    feedback: null,
    isError: false,
    completed: false
  };
}

export function toggleTile(state, tileId) {
  if (!state || state.completed) {
    return state;
  }
  const hasTile = state.tiles.some((tile) => tile.id === tileId);
  if (!hasTile) {
    return state;
  }
  const exists = state.selectedIds.includes(tileId);
  const selectedIds = exists
    ? state.selectedIds.filter((id) => id !== tileId)
    : [...state.selectedIds, tileId];

  return {
    ...state,
    selectedIds
  };
}

export function refreshTiles(state, rng = Math.random) {
  const sourceTiles = state?.tiles?.length ? state.tiles : STAGE1_TILE_POOL;
  const shuffled = sourceTiles.map((tile) => ({ ...tile }));

  for (let i = shuffled.length - 1; i > 0; i -= 1) {
    const raw = Number(rng());
    const clamped = Number.isFinite(raw) ? Math.min(0.999999999999, Math.max(0, raw)) : 0;
    const j = Math.floor(clamped * (i + 1));
    const tmp = shuffled[i];
    shuffled[i] = shuffled[j];
    shuffled[j] = tmp;
  }

  return {
    tiles: shuffled,
    selectedIds: [],
    feedback: null,
    isError: false,
    completed: false
  };
}

export function evaluateStage1Selection(tiles = STAGE1_TILE_POOL, selectedIds = []) {
  const tileMap = new Map(tiles.map((tile) => [tile.id, tile]));
  const uniqueSelected = new Set(selectedIds);
  const selectedTiles = [...uniqueSelected]
    .map((id) => tileMap.get(id))
    .filter(Boolean);

  if (selectedTiles.length === 0) {
    return {
      passed: false,
      cap: true,
      reason: 'empty',
      message: 'CAP! 🧢 ยังไม่ได้เลือกสักช่องเลย! อย่าเนียนกดข้าม!'
    };
  }

  const decoys = selectedTiles.filter((tile) => !tile.isTarget);
  if (decoys.some((tile) => tile.category === 'rot-rd')) {
    return {
      passed: false,
      cap: true,
      reason: 'rot-rd',
      message: "CAP! 🧢 นั่น 'ร.ด.' รักษาดินแดน! จะไปฝึกภาคสนามเขาชนไก่เหรอ?!"
    };
  }

  if (decoys.some((tile) => tile.category === 'rot-car')) {
    return {
      passed: false,
      cap: true,
      reason: 'rot-car',
      message: "CAP! 🧢 นั่น 'รถ' เอาไว้ขับ ไม่ใช่ 'รด' น้ำ! ดูตัวสะกดดีๆ!"
    };
  }

  if (decoys.some((tile) => tile.category === 'rot-taste')) {
    return {
      passed: false,
      cap: true,
      reason: 'rot-taste',
      message: "CAP! 🧢 นั่น 'รส' ชาติ เอาไว้กิน ไม่ใช่ 'รด'! หิวจนอ่านผิดแล้วมั้ง!"
    };
  }

  const totalTargets = tiles.filter((tile) => tile.isTarget).length;
  const selectedTargets = selectedTiles.filter((tile) => tile.isTarget).length;

  if (selectedTargets < totalTargets) {
    return {
      passed: false,
      cap: true,
      reason: 'incomplete',
      message: "CAP! 🧢 ยังเลือก 'รด' ไม่ครบทุกช่อง! ดูดีๆ อีกรอบ"
    };
  }

  return {
    passed: true,
    cap: false,
    reason: 'passed',
    message: 'เก่งมาก! แยก รด / รถ / รส และกับดัก ร.ด. ได้แบบนี้ ไม่ใช่บอทแปลภาษาแน่นอน'
  };
}
