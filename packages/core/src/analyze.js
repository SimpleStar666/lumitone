import { clamp, smoothstep, srgbToLab, labToSrgb, rgbToHsl, rgbToHex } from './color.js';
import { zeroHsl } from './params.js';

const L_QUANTILES = [0, 0.05, 0.25, 0.5, 0.75, 0.95, 1];
const HIST_BINS = 1000;

function quantileFromHist(hist, total, q) {
  if (total <= 0) return 0;
  if (q <= 0) {
    for (let i = 0; i < hist.length; i++) if (hist[i] > 0) return (i / (hist.length - 1)) * 100;
    return 0;
  }
  if (q >= 1) {
    for (let i = hist.length - 1; i >= 0; i--) if (hist[i] > 0) return (i / (hist.length - 1)) * 100;
    return 100;
  }
  const target = q * total;
  let acc = 0;
  for (let i = 0; i < hist.length; i++) {
    const next = acc + hist[i];
    if (next >= target) {
      const frac = hist[i] > 0 ? (target - acc) / hist[i] : 0;
      return ((i + frac) / (hist.length - 1)) * 100;
    }
    acc = next;
  }
  return 100;
}

function emptyZone() {
  return { count: 0, sumA: 0, sumB: 0, sumA2: 0, sumB2: 0 };
}

function finalizeZone(zone, fallback) {
  if (zone.count < 4) {
    return {
      weight: 0,
      count: zone.count,
      meanA: fallback.meanA,
      meanB: fallback.meanB,
      stdA: fallback.stdA,
      stdB: fallback.stdB,
    };
  }
  const meanA = zone.sumA / zone.count;
  const meanB = zone.sumB / zone.count;
  const stdA = Math.sqrt(Math.max(0, zone.sumA2 / zone.count - meanA * meanA));
  const stdB = Math.sqrt(Math.max(0, zone.sumB2 / zone.count - meanB * meanB));
  return { weight: 0, count: zone.count, meanA, meanB, stdA, stdB };
}

/**
 * 分析图像色彩与明暗分布。返回的 profile 既用于"参考图迁移"的目标/参考统计，
 * 也用于驱动智能调色配方。
 *
 * @param {Uint8ClampedArray|Uint8Array} pixels RGBA 像素
 * @param {number} width
 * @param {number} height
 */
export function analyzePixels(pixels, width, height) {
  if (!pixels || pixels.length < width * height * 4) {
    throw new Error('analyzePixels: 像素数据长度不足');
  }
  const total = width * height;
  const step = Math.max(1, Math.floor(Math.sqrt(total / 55000)));
  const hist = new Float64Array(HIST_BINS);

  let n = 0;
  let sumL = 0, sumA = 0, sumB = 0;
  let sumL2 = 0, sumA2 = 0, sumB2 = 0;
  let sumChroma = 0;
  let sumSat = 0;
  let neutralCount = 0, neutralSumA = 0, neutralSumB = 0;
  const nearNeutrals = [];
  const zones = [emptyZone(), emptyZone(), emptyZone()];
  const samples = [];

  for (let y = 0; y < height; y += step) {
    for (let x = 0; x < width; x += step) {
      const idx = (y * width + x) * 4;
      const r = pixels[idx] / 255;
      const g = pixels[idx + 1] / 255;
      const b = pixels[idx + 2] / 255;
      const [L, a, bb] = srgbToLab(r, g, b);
      const chroma = Math.sqrt(a * a + bb * bb);
      const sat = rgbToHsl(r, g, b)[1];

      n++;
      sumL += L; sumA += a; sumB += bb;
      sumL2 += L * L; sumA2 += a * a; sumB2 += bb * bb;
      sumChroma += chroma;
      sumSat += sat;
      hist[Math.min(HIST_BINS - 1, Math.max(0, Math.round((L / 100) * (HIST_BINS - 1))))]++;

      if (L >= 28 && L <= 82 && chroma < 11) {
        neutralCount++;
        neutralSumA += a;
        neutralSumB += bb;
      }
      if (L >= 20 && L <= 86 && chroma < 38) {
        nearNeutrals.push([chroma, a, bb]);
      }

      const zi = L < 35 ? 0 : L < 65 ? 1 : 2;
      const z = zones[zi];
      z.count++;
      z.sumA += a; z.sumB += bb;
      z.sumA2 += a * a; z.sumB2 += bb * bb;

      samples.push([L, a, bb]);
    }
  }

  const meanL = sumL / n;
  const meanA = sumA / n;
  const meanB = sumB / n;
  const stdL = Math.sqrt(Math.max(0, sumL2 / n - meanL * meanL));
  const stdA = Math.sqrt(Math.max(0, sumA2 / n - meanA * meanA));
  const stdB = Math.sqrt(Math.max(0, sumB2 / n - meanB * meanB));
  const global = { meanA, meanB, stdA, stdB };

  const anchors = L_QUANTILES.map((q) => quantileFromHist(hist, n, q));
  // 单调性保护：极端情况下四舍五入可能造成相邻分位倒挂
  for (let i = 1; i < anchors.length; i++) {
    if (anchors[i] < anchors[i - 1]) anchors[i] = anchors[i - 1];
  }

  const zoneStats = zones.map((z) => finalizeZone(z, global));
  const zoneCount = zones.reduce((s, z) => s + z.count, 0) || 1;
  zoneStats.forEach((z, i) => { z.weight = zones[i].count / zoneCount; });

  const meanChroma = sumChroma / n;
  const meanSaturation = sumSat / n;
  // 白平衡估计：优先使用低彩度的近中性像素；若画面整体偏色严重导致这类像素太少，
  // 则退而取"彩度最低的 15%"像素的均值，保证强偏色照片也能得到合理校正方向。
  let neutral;
  if (neutralCount > 30) {
    neutral = { count: neutralCount, a: neutralSumA / neutralCount, b: neutralSumB / neutralCount, ratio: neutralCount / n, fallback: false };
  } else if (nearNeutrals.length > 24) {
    nearNeutrals.sort((p, q) => p[0] - q[0]);
    const take = Math.max(24, Math.floor(nearNeutrals.length * 0.15));
    let sa = 0, sb = 0;
    for (let i = 0; i < take; i++) { sa += nearNeutrals[i][1]; sb += nearNeutrals[i][2]; }
    neutral = { count: take, a: sa / take, b: sb / take, ratio: take / n, fallback: true };
  } else {
    neutral = { count: 0, a: 0, b: 0, ratio: 0, fallback: false };
  }

  return {
    meanL, meanA, meanB, stdL, stdA, stdB,
    anchors,
    zones: zoneStats,
    meanChroma,
    meanSaturation,
    neutral,
    palette: extractPalette(samples),
    sampleCount: n,
    width,
    height,
    pixelCount: total,
  };
}

/** 确定性的 Lab 空间 K-Means 调色板提取（5 色） */
function extractPalette(samples) {
  if (!samples.length) return [];
  const sorted = samples.slice().sort((p, q) => p[0] - q[0]);
  const K = Math.min(5, sorted.length);
  const centers = [];
  for (let k = 0; k < K; k++) {
    const pos = Math.min(sorted.length - 1, Math.floor(((k + 0.5) / K) * sorted.length));
    centers.push([...sorted[pos]]);
  }

  const assign = new Int32Array(sorted.length);
  const counts = new Float64Array(K);
  for (let iter = 0; iter < 8; iter++) {
    counts.fill(0);
    const sums = Array.from({ length: K }, () => [0, 0, 0]);
    let moved = false;
    for (let i = 0; i < sorted.length; i++) {
      const [L, a, b] = sorted[i];
      let best = 0, bestD = Infinity;
      for (let k = 0; k < K; k++) {
        const c = centers[k];
        const dl = L - c[0];
        const da = a - c[1];
        const db = b - c[2];
        // 稍微更重视色相与彩度差异，避免暗部颜色被明度吞掉
        const d = dl * dl * 0.75 + da * da + db * db;
        if (d < bestD) { bestD = d; best = k; }
      }
      if (assign[i] !== best) { assign[i] = best; moved = true; }
      counts[best]++;
      sums[best][0] += L; sums[best][1] += a; sums[best][2] += b;
    }
    for (let k = 0; k < K; k++) {
      if (counts[k] > 0) {
        centers[k][0] = sums[k][0] / counts[k];
        centers[k][1] = sums[k][1] / counts[k];
        centers[k][2] = sums[k][2] / counts[k];
      }
    }
    if (!moved && iter > 0) break;
  }

  const totalCount = sorted.length;
  const palette = centers
    .map((c, k) => {
      const [r, g, b] = labToSrgb(c[0], c[1], c[2]);
      return { hex: rgbToHex(r, g, b), weight: counts[k] / totalCount, lab: [c[0], c[1], c[2]] };
    })
    .filter((p) => p.weight > 0.005)
    .sort((p, q) => q.weight - p.weight);

  // 合并视觉上几乎相同的颜色
  const merged = [];
  for (const p of palette) {
    const near = merged.find((m) => {
      const dl = m.lab[0] - p.lab[0], da = m.lab[1] - p.lab[1], db = m.lab[2] - p.lab[2];
      return dl * dl + da * da + db * db < 64;
    });
    if (near) near.weight += p.weight;
    else merged.push({ ...p, lab: [...p.lab] });
  }
  return merged.slice(0, 5).map((p) => ({ hex: p.hex, weight: Math.round(p.weight * 1000) / 1000 }));
}

/**
 * 基于分析结果生成智能调色配方（UI 口径参数，完整对象）。
 * 目标是"自然、克制、可解释"：曝光归中、白平衡轻修、找回高光、提亮暗部、改善通透度。
 */
export function computeAutoParams(profile) {
  const a = profile.anchors;
  const p05 = a[1], p25 = a[2], p50 = a[3], p75 = a[4], p95 = a[5];
  const meanChroma = profile.meanChroma;

  // 曝光：按感知亮度换算到线性光，把中位数亮度拉向 56.5 左右（±0.75~0.95 EV）
  const labToY = (L) => (L > 8 ? Math.pow((L + 16) / 116, 3) : L / 903.3);
  const ev = clamp(Math.log2(labToY(56.5) / Math.max(labToY(p50), 0.004)), -0.75, 0.95);
  let exposure = clamp(ev * 80, -58, 72);

  // 白平衡：只根据低彩度"近中性"像素判断偏色，并保留一部分现场氛围
  let temp = 0, tint = 0;
  if (profile.neutral.count > 16 && profile.neutral.b !== 0) {
    // 回退估计（整幅画面都偏色）通常偏保守，系数略小一点
    const k = profile.neutral.fallback ? 0.75 : 1.0;
    temp = clamp(-profile.neutral.b * 4.0 * k, -26, 26);
    tint = clamp(-profile.neutral.a * 3.4 * k, -18, 18);
  }
  // 画面本身已很亮时，进一步压低曝光避免叠加过曝
  if (p95 > 93) exposure -= 8;
  if (p75 > 86) exposure -= 6;

  // 反差：偏灰的画面补对比，过硬则收一点
  const contrast = clamp((21 - profile.stdL) * 2.1, -16, 30);

  // 暗部与高光
  let shadows = 0;
  if (p25 < 36) shadows = clamp((36 - p25) * 1.5, 0, 40);
  else if (p25 > 50) shadows = -clamp((p25 - 50) * 0.6, 0, 8);
  if (Math.abs(profile.meanL - 50) < 12 && p50 < 40) shadows = Math.max(0, shadows - 6);

  let highlights = 0;
  if (p95 > 82) highlights = -clamp((p95 - 82) * 2.2, 0, 42);
  if (p75 > 88 && highlights === 0) highlights = -6;

  const whites = clamp((89 - p95) * 1.1, -16, 10);
  let blacks = 0;
  if (p05 > 9) blacks = -clamp((p05 - 9) * 2.6, 0, 22);
  else if (p05 < 1.5) blacks = 4;

  // 色彩：偏灰加自然饱和，过艳则收一点；不强行改变原本的色彩倾向
  const vibrance = clamp((22 - meanChroma) * 0.95, -10, 18);
  const saturation = clamp((18 - meanChroma) * 0.28, -6, 6);

  const detail = clamp(4 + profile.stdL * 0.18, 4, 12);
  const clarity = clamp((18 - profile.stdL) * 0.5, 2, 10);

  const params = {
    temp: Math.round(temp),
    tint: Math.round(tint),
    exposure: Math.round(exposure),
    contrast: Math.round(contrast),
    highlights: Math.round(highlights),
    shadows: Math.round(shadows),
    whites: Math.round(whites),
    blacks: Math.round(blacks),
    saturation: Math.round(saturation),
    vibrance: Math.round(vibrance),
    clarity: Math.round(clarity),
    sharpen: Math.round(detail),
    grain: 0,
    vignette: 0,
    fade: 0,
    hsl: zeroHsl(),
  };
  return params;
}

/** 生成参考图的一句话风格描述与标签 */
export function describeProfile(profile) {
  const tags = [];
  const b = profile.meanB;
  if (b > 6) tags.push('暖调');
  else if (b < -5) tags.push('冷调');
  else tags.push('中性色温');

  const m = profile.meanL;
  if (m > 62) tags.push('明亮');
  else if (m < 40) tags.push('暗调');
  else tags.push('明暗均衡');

  if (profile.stdL > 25) tags.push('高对比');
  else if (profile.stdL < 15) tags.push('柔和低对比');
  else tags.push('中等反差');

  const c = profile.meanChroma;
  if (c > 34) tags.push('浓郁');
  else if (c < 16) tags.push('低饱和');
  else tags.push('自然饱和');

  const title = `${tags[0]} · ${tags[2]}${tags[3]}`;
  return { title, tags, summary: `${tags[1]}画面，${tags[3]}，${tags[2]}影调` };
}