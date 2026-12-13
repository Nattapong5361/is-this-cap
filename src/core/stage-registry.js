export function createStageManager({ mountEl, audio, onComplete } = {}) {
  const stages = new Map();
  let activeStageId = null;
  let activeHandle = null;

  function validateStageDef(stageDef) {
    if (!stageDef || typeof stageDef !== 'object') {
      throw new Error('Stage definition must be an object');
    }
    if (typeof stageDef.id !== 'string' || stageDef.id.trim() === '') {
      throw new Error('Stage definition must have a non-empty string id');
    }
    if (typeof stageDef.mount !== 'function') {
      throw new Error(`Stage "${stageDef.id}" must have a mount function`);
    }
  }

  function clearMountEl() {
    if (!mountEl) return;
    if (typeof mountEl.replaceChildren === 'function') {
      mountEl.replaceChildren();
    } else if ('innerHTML' in mountEl) {
      mountEl.innerHTML = '';
    }
  }

  return {
    register(stageDef) {
      validateStageDef(stageDef);
      if (stages.has(stageDef.id)) {
        throw new Error(`Stage "${stageDef.id}" is already registered`);
      }
      stages.set(stageDef.id, stageDef);
    },

    getStages() {
      return Object.freeze(Array.from(stages.values()));
    },

    getActiveStageId() {
      return activeStageId;
    },

    async start(stageId, extraCtx = {}) {
      const stageDef = stages.get(stageId);
      if (!stageDef) {
        throw new Error(`Stage "${stageId}" is not registered`);
      }
      await this.destroyCurrent();
      clearMountEl();

      const safeExtra = extraCtx && typeof extraCtx === 'object' ? extraCtx : {};
      const handle = await stageDef.mount(mountEl, {
        ...safeExtra,
        audio,
        onStageComplete: (result) => onComplete?.({ ...(result ?? {}), stageId })
      });
      activeStageId = stageId;
      activeHandle = handle ?? { reset: () => {}, destroy: () => {} };
      return activeHandle;
    },

    async resetCurrent() {
      await activeHandle?.reset?.();
    },

    async destroyCurrent() {
      const handle = activeHandle;
      activeHandle = null;
      activeStageId = null;
      await handle?.destroy?.();
      clearMountEl();
    },

    getDemoActions() {
      return activeHandle?.demoActions ?? null;
    }
  };
}
