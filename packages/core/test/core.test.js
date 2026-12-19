import test from 'node:test';
import assert from 'node:assert/strict';
import {
  clamp, srgbToLab, labToSrgb, rgbToHsl, hslToRgb, rgbToHex, hexToRgb,
  makeParams, combineParams, clampParams, isManualNeutral, zeroManual,
  PRESETS, getPreset, listPresets, CATEGORIES, FEATURED_IDS, MANUAL_SLIDERS, HSL_BANDS,
  analyzePixels, computeAutoParams, describeProfile,
  buildReferenceLut, applyReferenceLut, processPixels, applyParamsInPlace,
  DEFAULT_PARAMS,
} from '../src/index.js';

function makeImage(w, h, fn) {
  const data = new Uint8ClampedArray(w * h * 4);
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const [r, g, b] = fn(x / (w - 1 || 1), y / (h - 1 || 1), x, y);
      const i = (y * w + x) * 4;
      data[i] = Math.round(clamp(r) * 255);
      data[i + 1] = Math.round(clamp(g) * 255);
      data[i + 2] = Math.round(clamp(b) * 255);
      data[i + 3] = 255;
    }
  }
  return data;
}

function solid(w, h, r, g, b) {
  return makeImage(w, h, () => [r, g, b]);
}

function meanRgb(data) {
  let r = 0, g = 0, b = 0;
  const n = data.length / 4;
  for (let i = 0; i < data.length; i += 4) { r += data[i]; g += data[i + 1]; b += data[i + 2]; }
  return [r / n, g / n, b / n];
}

function maxAbsDiff(a, b) {
  let m = 0;
  for (let i = 0; i < a.length; i++) m = Math.max(m, Math.abs(a[i] - b[i]));
  return m;
}

const PHOTO = () => makeImage(96, 72, (u, v) => {
  const r = 0.15 + 0.7 * u;
  const g = 0.2 + 0.55 * v;
  const b = 0.35 + 0.4 * (1 - u) * (1 - v);
  return [r, g, b];
});

test('色彩空间往返转换误差足够小', () => {
  const colors = [[0, 0, 0], [1, 1, 1], [0.5, 0.5, 0.5], [0.9, 0.2, 0.1], [0.1, 0.7, 0.3], [0.2, 0.4, 0.9], [0.95, 0.8, 0.3], [0.8, 0.3, 0.7]];
  for (const [r, g, b] of colors) {
    const [L, a, bb] = srgbToLab(r, g, b);
    const [r2, g2, b2] = labToSrgb(L, a, bb);
    assert.ok(Math.abs(r - r2) < 0.015, `r ${r} -> ${r2}`);
    assert.ok(Math.abs(g - g2) < 0.015, `g ${g} -> ${g2}`);
    assert.ok(Math.abs(b - b2) < 0.015, `b ${b} -> ${b2}`);
    const [h, s, l] = rgbToHsl(r, g, b);
    const [r3, g3, b3] = hslToRgb(h, s, l);
    assert.ok(Math.abs(r - r3) < 1e-6 && Math.abs(g - g3) < 1e-6 && Math.abs(b - b3) < 1e-6);
  }
  assert.deepEqual(hexToRgb(rgbToHex(0.2, 0.4, 0.6)).map((v) => Math.round(v * 255)), [51, 102, 153]);
});

test('空配方/原图不改变像素，且默认不修改输入', () => {
  const img = PHOTO();
  const original = new Uint8ClampedArray(img);
  const out = processPixels(img, 96, 72, {});
  assert.deepEqual([...img], [...original]);
  assert.equal(maxAbsDiff(out, img), 0);

  const out2 = processPixels(img, 96, 72, { base: getPreset('original').params, strength: 1 });
  assert.equal(maxAbsDiff(out2, img), 0);
});

test('曝光、白平衡、饱和度与去色方向正确', () => {
  const mid = solid(16, 16, 0.5, 0.5, 0.5);
  const bright = processPixels(mid, 16, 16, { base: makeParams({ exposure: 50 }) });
  assert.ok(meanRgb(bright)[1] > 150);

  const warm = processPixels(mid, 16, 16, { base: makeParams({ temp: 60 }) });
  const [wr, wg, wb] = meanRgb(warm);
  assert.ok(wr > wg && wg > wb, '暖色温应使 R > G > B');

  const cool = processPixels(mid, 16, 16, { base: makeParams({ temp: -60 }) });
  const [cr, cg, cb] = meanRgb(cool);
  assert.ok(cb > cr, '冷色温应使 B 提升');

  const colorful = makeImage(32, 32, (u, v) => [0.9, 0.3 + 0.4 * v, 0.15 + 0.4 * u]);
  const gray = processPixels(colorful, 32, 32, { base: makeParams({ saturation: -100 }) });
  for (let i = 0; i < gray.length; i += 4) {
    assert.ok(Math.abs(gray[i] - gray[i + 1]) <= 1 && Math.abs(gray[i + 1] - gray[i + 2]) <= 1, '饱和度 -100 应为灰阶');
  }
});

test('参数合成、强度与手动微调层', () => {
  assert.ok(isManualNeutral(zeroManual()));
  const base = makeParams({ exposure: 20, saturation: -10, grain: 20, hsl: { orange: [0, -10, 8] } });
  const manual = makeParams({ exposure: 10, contrast: 5, hsl: { orange: [0, -2, 2] } });
  const c = combineParams(base, 0.5, manual);
  assert.equal(c.exposure, 20);
  assert.equal(c.contrast, 5);
  assert.ok(Math.abs(c.saturation - -5) < 1e-9);
  assert.ok(Math.abs(c.grain - 10) < 1e-9);
  assert.deepEqual(c.hsl.orange, [0, -7, 6]);
  assert.equal(c.hsl.orange[1], -7);
  assert.equal(isManualNeutral(manual), false);

  // 强度 0 时风格完全无效，仅手动层生效
  const img = PHOTO();
  const zeroStrength = processPixels(img, 96, 72, { base: makeParams({ exposure: 60, saturation: 60 }), strength: 0, manual: zeroManual() });
  assert.equal(maxAbsDiff(zeroStrength, img), 0);
});

test('所有风格配方合法、互有差异且不产生非法像素', () => {
  assert.equal(PRESETS.length, 60);
  assert.equal(new Set(PRESETS.map((p) => p.id)).size, PRESETS.length);
  assert.ok(PRESETS.length - 2 >= 58, '应包含 58 款风格配方与 2 个特殊项');
  for (const id of FEATURED_IDS) assert.ok(getPreset(id), `推荐风格 ${id} 不存在`);
  for (const c of CATEGORIES) {
    const items = listPresets(c.id);
    assert.ok(items.length > 0, `分类 ${c.id} 为空`);
    for (const p of items) assert.equal(p.category, c.id === 'featured' ? p.category : c.id);
  }
  const img = makeImage(72, 54, (u, v) => {
    const dx = u - 0.5, dy = v - 0.5;
    const sky = v < 0.45;
    if (sky) return [0.35 + 0.3 * u, 0.55 + 0.25 * (1 - v), 0.85];
    return [0.25 + 0.35 * Math.abs(dx) * 4, 0.45 + 0.25 * Math.sin(u * 9), 0.18 + 0.1 * Math.abs(dy)];
  });
  const outputs = new Map();
  for (const preset of PRESETS) {
    assert.ok(Array.isArray(preset.tags) && preset.tags.length >= 1, `${preset.id} 缺少标签`);
    assert.ok(preset.defaultStrength >= 50 && preset.defaultStrength <= 100);
    const clamped = clampParams(preset.params);
    for (const [k, v] of Object.entries(clamped)) {
      if (k === 'hsl') {
        for (const band of HSL_BANDS) assert.equal(clamped.hsl[band].length, 3);
      } else if (typeof v === 'number') {
        assert.ok(Number.isFinite(v), `${preset.id}.${k} 非有限数`);
      }
    }
    const out = processPixels(img, 72, 54, { base: preset.params, strength: preset.defaultStrength / 100 });
    assert.equal(out.length, img.length);
    for (let i = 0; i < out.length; i++) {
      assert.ok(out[i] >= 0 && out[i] <= 255);
    }
    outputs.set(preset.id, out);
    if (preset.special === 'original') {
      assert.equal(maxAbsDiff(out, img), 0, '原图风格不应改变像素');
    } else if (preset.special !== 'auto') {
      assert.ok(maxAbsDiff(out, img) > 2, `${preset.id} 对图像没有任何效果`);
    }
  }
  // 智能调色是动态配方：用分析结果驱动
  const autoParams = computeAutoParams(analyzePixels(img, 72, 54));
  const autoOut = processPixels(img, 72, 54, { base: autoParams, strength: 0.86 });
  assert.ok(maxAbsDiff(autoOut, img) > 2, '智能调色对测试图应产生效果');
  // 几个代表性风格两两之间应有可见差异
  const ids = ['cream', 'tealorange', 'glacier', 'silver', 'neon', 'faded'];
  for (let i = 0; i < ids.length; i++) {
    for (let j = i + 1; j < ids.length; j++) {
      assert.ok(maxAbsDiff(outputs.get(ids[i]), outputs.get(ids[j])) > 8, `${ids[i]} 与 ${ids[j]} 过于相似`);
    }
  }
  for (const s of MANUAL_SLIDERS) {
    assert.ok(Object.prototype.hasOwnProperty.call(DEFAULT_PARAMS, s.key), `手动滑块 ${s.key} 未对应参数字段`);
  }
});

test('HSL 分区调整能定向改变指定颜色', () => {
  const img = makeImage(40, 40, (u, v) => (u < 0.5 ? [0.9, 0.25, 0.2] : [0.2, 0.7, 0.25]));
  const out = processPixels(img, 40, 40, { base: makeParams({ hsl: { red: [0, -100, 0] } }) });
  const left = out[(10 * 40 + 5) * 4];
  const leftG = out[(10 * 40 + 5) * 4 + 1];
  const rightB = out[(10 * 40 + 35) * 4 + 2];
  assert.ok(left - leftG < 150, '降低红色带饱和度后红色应不再那么鲜艳');
  assert.ok(rightB > 45, '绿色区域应基本不受红色带影响');
});

test('图像分析：分位数单调、调色板合法、描述可用', () => {
  const img = makeImage(160, 120, (u, v) => [0.2 + 0.6 * u, 0.3 + 0.4 * v, 0.5 + 0.3 * Math.sin(u * 6)]);
  const profile = analyzePixels(img, 160, 120);
  assert.equal(profile.anchors.length, 7);
  for (let i = 1; i < profile.anchors.length; i++) assert.ok(profile.anchors[i] >= profile.anchors[i - 1]);
  assert.equal(profile.palette.length, 5);
  let weightSum = 0;
  for (const c of profile.palette) {
    assert.match(c.hex, /^#[0-9a-f]{6}$/);
    assert.ok(c.weight > 0);
    weightSum += c.weight;
  }
  assert.ok(Math.abs(weightSum - 1) < 0.02);
  const desc = describeProfile(profile);
  assert.ok(desc.title.length > 0 && desc.tags.length === 4);
  assert.throws(() => analyzePixels(new Uint8ClampedArray(4), 10, 10));
});

test('智能调色：暗图提亮、偏色校正、正常图保持克制', () => {
  // 暗且偏黄的低对比图
  const darkWarm = makeImage(120, 90, (u, v) => {
    const base = 0.18 + 0.28 * u + 0.12 * v;
    return [base * 1.12, base * 1.0, base * 0.72];
  });
  const stats = analyzePixels(darkWarm, 120, 90);
  const auto = computeAutoParams(stats);
  assert.ok(auto.exposure > 15, `暗图应提高曝光，得到 ${auto.exposure}`);
  assert.ok(auto.temp < 0, `偏黄应往冷调修正，得到 ${auto.temp}`);
  const out = processPixels(darkWarm, 120, 90, { base: auto, strength: 0.9 });
  const before = meanRgb(darkWarm), after = meanRgb(out);
  assert.ok(after[0] + after[1] + after[2] > before[0] + before[1] + before[2] + 30, '输出应明显变亮');
  // R/B 比例向中性靠拢
  const rbBefore = before[0] / before[2];
  const rbAfter = after[0] / after[2];
  assert.ok(rbAfter < rbBefore, `R/B 应降低：${rbBefore.toFixed(3)} -> ${rbAfter.toFixed(3)}`);

  // 已经均衡的画面：自动参数应克制
  const balanced = makeImage(80, 60, (u, v) => {
    const g = 0.15 + 0.7 * u;
    return [g * (0.9 + 0.2 * v), g, g * (0.95 + 0.1 * (1 - v))];
  });
  const auto2 = computeAutoParams(analyzePixels(balanced, 80, 60));
  assert.ok(Math.abs(auto2.temp) <= 14, `均衡图不应大幅改色温：${auto2.temp}`);
  assert.ok(auto2.exposure >= -40 && auto2.exposure <= 40);
});

test('参考图迁移：向参考色调靠拢、强度可控、同图近似恒等', () => {
  const target = makeImage(100, 80, (u, v) => {
    const g = 0.3 + 0.45 * u;
    return [g * 1.08, g * 0.92, g * 0.82]; // 温暖偏灰
  });
  const reference = makeImage(100, 80, (u, v) => {
    const g = 0.25 + 0.35 * u + 0.1 * v;
    return [g * 0.55, g * 0.95, g * 1.25]; // 冷青
  });
  const tp = analyzePixels(target, 100, 80);
  const rp = analyzePixels(reference, 100, 80);
  const { size, lut } = buildReferenceLut(tp, rp, 17);

  const full = new Uint8ClampedArray(target);
  applyReferenceLut(full, 100, 80, lut, size, 1);
  const tp2 = analyzePixels(full, 100, 80);
  const distBefore = Math.hypot(tp.meanL - rp.meanL, tp.meanA - rp.meanA, tp.meanB - rp.meanB);
  const distAfter = Math.hypot(tp2.meanL - rp.meanL, tp2.meanA - rp.meanA, tp2.meanB - rp.meanB);
  assert.ok(distAfter < distBefore, `迁移后应更接近参考图：${distBefore.toFixed(2)} -> ${distAfter.toFixed(2)}`);
  assert.ok(tp2.meanB > tp.meanB + 2 || tp2.meanB < tp.meanB - 2, '冷暖倾向应发生可见变化');
  assert.ok(Math.abs(tp2.meanL - tp.meanL) > 1, '明暗影调应随参考图变化');

  // 强度控制
  const zero = new Uint8ClampedArray(target);
  applyReferenceLut(zero, 100, 80, lut, size, 0);
  assert.equal(maxAbsDiff(zero, target), 0);
  const half = new Uint8ClampedArray(target);
  applyReferenceLut(half, 100, 80, lut, size, 0.5);
  const halfMean = meanRgb(half), targetMean = meanRgb(target), fullMean = meanRgb(full);
  for (let c = 0; c < 3; c++) {
    const expected = targetMean[c] + (fullMean[c] - targetMean[c]) * 0.5;
    assert.ok(Math.abs(halfMean[c] - expected) < 0.8, `强度 0.5 应近似线性混合（通道 ${c}）`);
  }

  // 同图参考应接近恒等
  const selfLut = buildReferenceLut(tp, tp, 17);
  const selfOut = new Uint8ClampedArray(target);
  applyReferenceLut(selfOut, 100, 80, selfLut.lut, selfLut.size, 1);
  const selfMeanDiff = Math.max(...meanRgb(selfOut).map((v, i) => Math.abs(v - targetMean[i])));
  assert.ok(selfMeanDiff < 2.5, `同图迁移平均偏差应很小，得到 ${selfMeanDiff}`);

  // 极端参考不应产生非法值
  for (let i = 0; i < full.length; i++) assert.ok(full[i] >= 0 && full[i] <= 255);

  // processPixels 中参考图 + 手动层
  const rec = processPixels(target, 100, 80, {
    reference: { lut, size, strength: 1 },
    manual: makeParams({ exposure: 20, grain: 20 }),
  });
  assert.ok(meanRgb(rec)[1] > meanRgb(full)[1], '参考迁移后手动曝光仍应生效');
});

test('颗粒确定性、暗角方向与边界保护', () => {
  const img = solid(64, 64, 0.5, 0.5, 0.5);
  const g1 = processPixels(img, 64, 64, { base: makeParams({ grain: 60 }) }, { seed: 7 });
  const g2 = processPixels(img, 64, 64, { base: makeParams({ grain: 60 }) }, { seed: 7 });
  assert.equal(maxAbsDiff(g1, g2), 0);
  const g3 = processPixels(img, 64, 64, { base: makeParams({ grain: 60 }) }, { seed: 8 });
  assert.ok(maxAbsDiff(g1, g3) > 2);

  const vin = processPixels(img, 64, 64, { base: makeParams({ vignette: -80 }) });
  assert.ok(vin[0] < vin[(32 * 64 + 32) * 4], '负暗角应压暗四角');
  const vinPos = processPixels(img, 64, 64, { base: makeParams({ vignette: 60 }) });
  assert.ok(vinPos[0] > vinPos[(32 * 64 + 32) * 4], '正暗角应提亮四角');

  // 极小图像与非常规尺寸不报错
  for (const [w, h] of [[1, 1], [1, 7], [7, 1], [3, 5]]) {
    const tiny = solid(w, h, 0.4, 0.6, 0.2);
    const out = processPixels(tiny, w, h, { base: getPreset('tealorange').params, strength: 1 });
    assert.equal(out.length, w * h * 4);
  }
});

test('输入校验与 copy:false 原地处理', () => {
  assert.throws(() => processPixels(new Uint8ClampedArray(4), 10, 10, {}));
  const img = PHOTO();
  const original = new Uint8ClampedArray(img);
  const out = processPixels(img, 96, 72, { base: makeParams({ contrast: 30 }) }, { copy: false });
  assert.equal(out, img);
  assert.ok(maxAbsDiff(out, original) > 2);
  // 处理后的像素保持 alpha
  for (let i = 3; i < out.length; i += 4) assert.equal(out[i], 255);
});