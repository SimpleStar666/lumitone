import {
  analyzePixels,
  computeAutoParams,
  describeProfile,
  buildReferenceLut,
  processPixels,
} from '@lumitone/core';

// 参考图 LUT 缓存：同一张目标图 + 同一张参考图只构建一次
const lutCache = new Map();

function getReferenceLut(refSpec) {
  const key = refSpec.key;
  let entry = lutCache.get(key);
  if (!entry) {
    const built = buildReferenceLut(refSpec.targetProfile, refSpec.refProfile, 21);
    entry = { size: built.size, lut: built.lut };
    lutCache.set(key, entry);
    if (lutCache.size > 6) {
      const oldest = lutCache.keys().next().value;
      lutCache.delete(oldest);
    }
  }
  return entry;
}

self.onmessage = (event) => {
  const msg = event.data;
  const { id, type } = msg;
  try {
    if (type === 'analyze') {
      const pixels = new Uint8ClampedArray(msg.buffer);
      const profile = analyzePixels(pixels, msg.width, msg.height);
      const auto = msg.wantAuto ? computeAutoParams(profile) : null;
      const desc = describeProfile(profile);
      self.postMessage({ id, ok: true, profile, auto, desc });
      return;
    }

    if (type === 'grade') {
      const pixels = new Uint8ClampedArray(msg.buffer);
      const recipe = msg.recipe || {};
      let reference = null;
      if (recipe.reference) {
        const entry = getReferenceLut(recipe.reference);
        reference = {
          lut: entry.lut,
          size: entry.size,
          strength: recipe.reference.strength,
        };
      }
      const started = typeof performance !== 'undefined' ? performance.now() : Date.now();
      const out = processPixels(
        pixels,
        msg.width,
        msg.height,
        {
          base: recipe.base || undefined,
          strength: recipe.strength ?? 1,
          manual: recipe.manual || undefined,
          reference,
        },
        { copy: false, seed: msg.seed },
      );
      const elapsed = (typeof performance !== 'undefined' ? performance.now() : Date.now()) - started;
      self.postMessage(
        { id, ok: true, buffer: out.buffer, width: msg.width, height: msg.height, ms: elapsed },
        [out.buffer],
      );
      return;
    }

    self.postMessage({ id, ok: false, error: `未知任务类型：${type}` });
  } catch (err) {
    self.postMessage({ id, ok: false, error: err && err.message ? err.message : String(err) });
  }
};