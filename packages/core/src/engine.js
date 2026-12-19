import { clamp, smoothstep, srgbToLinear, linearToSrgb } from './color.js';
import { DEFAULT_PARAMS, HSL_BANDS, HSL_CENTERS, combineParams, clampParams, makeParams, hasHslAdjustments, SCALED_KEYS } from './params.js';
import { applyReferenceLut } from './reference.js';

const TONE_SIZE = 4096;
const TONE_MAX = TONE_SIZE - 1;
const DEFAULT_SEED = 20261219;

export function isIdentityParams(p) {
  if (!p) return true;
  for (const key of SCALED_KEYS) {
    if (Math.abs(Number(p[key]) || 0) > 1e-4) return false;
  }
  return !hasHslAdjustments(p);
}

/** 色相到 RGB 分量的辅助函数（HSL -> RGB） */
function hue2rgb(p, q, t) {
  if (t < 0) t += 1;
  if (t > 1) t -= 1;
  if (t < 1 / 6) return p + (q - p) * 6 * t;
  if (t < 1 / 2) return q;
  if (t < 2 / 3) return p + (q - p) * (2 / 3 - t) * 6;
  return p;
}

/**
 * 构造白平衡 + 曝光通道查找表：输入 8bit，输出 sRGB 浮点 [0,1]。
 */
function buildWbExposureLuts(params) {
  const t = params.temp / 100;
  const m = params.tint / 100;
  const wbR = 1 + 0.28 * t + 0.08 * m;
  const wbG = 1 - 0.02 * t - 0.16 * m;
  const wbB = 1 - 0.30 * t + 0.10 * m;
  const exp = Math.pow(2, (params.exposure / 100) * 1.25);
  const luts = [new Float32Array(256), new Float32Array(256), new Float32Array(256)];
  const gains = [wbR * exp, wbG * exp, wbB * exp];
  for (let c = 0; c < 3; c++) {
    const lut = luts[c];
    const gain = gains[c];
    for (let i = 0; i < 256; i++) {
      const lin = srgbToLinear(i / 255) * gain;
      lut[i] = linearToSrgb(clamp(lin, 0, 1));
    }
  }
  return luts;
}

/**
 * 亮度映射的一维查询表：高光/阴影/黑白场/对比度/褪色。
 */
export function buildToneLut(params) {
  const lut = new Float32Array(TONE_SIZE);
  const hl = params.highlights / 100;
  const sh = params.shadows / 100;
  const wh = params.whites / 100;
  const bl = params.blacks / 100;
  const contrast = params.contrast / 100;
  const fade = clamp(params.fade / 100, 0, 1);

  const isIdentity = Math.abs(hl) < 1e-5 && Math.abs(sh) < 1e-5 && Math.abs(wh) < 1e-5 &&
    Math.abs(bl) < 1e-5 && Math.abs(contrast) < 1e-5 && fade < 1e-5;
  if (isIdentity) {
    for (let i = 0; i < TONE_SIZE; i++) lut[i] = i / TONE_MAX;
    return lut;
  }

  const pivot = 0.46;
  // 正对比度：k > 1；负对比度：k < 1（向中间调压缩）
  const k = contrast >= 0 ? 1 + contrast * 0.85 : 1 / (1 - contrast * 0.65);
  const lift = fade * 0.085;
  const top = 1 - fade * 0.055;

  for (let i = 0; i < TONE_SIZE; i++) {
    let v = i / TONE_MAX;

    // 高光：负值回收，正值轻推
    if (hl !== 0) {
      const w = smoothstep(0.32, 1.0, v);
      if (hl < 0) v -= -hl * 0.25 * w * (0.4 + 0.6 * v);
      else v += hl * 0.15 * w * (1 - v);
    }

    // 阴影：正值提亮，负值压暗
    if (sh !== 0) {
      const w = 1 - smoothstep(0.0, 0.62, v);
      if (sh > 0) v += sh * 0.22 * w * (1 - v * 0.8);
      else v += sh * 0.18 * w * v;
    }

    // 白位 / 黑位
    if (wh !== 0) v += wh * 0.10 * smoothstep(0.5, 1.0, v) * (0.35 + 0.65 * (1 - v));
    if (bl !== 0) v += bl * 0.09 * (1 - smoothstep(0.0, 0.5, v));

    v = clamp(v, 0, 1);

    // 对比度（以 0.46 为支点的幂函数 S 曲线）
    if (contrast !== 0) {
      if (v < pivot) v = pivot * Math.pow(Math.max(v, 0) / pivot, k);
      else v = 1 - (1 - pivot) * Math.pow(Math.max(1 - v, 0) / (1 - pivot), k);
    }

    // 褪色：抬黑位、压白位
    if (fade > 0) v = lift + v * (top - lift);

    lut[i] = clamp(v, 0, 1);
  }
  return lut;
}

/** 盒式模糊，可分离 O(N)，边界按 clamp 处理；输入/输出为 Float32Array 长度 w*h */
function boxBlurGray(src, w, h, radius) {
  const temp = new Float32Array(w * h);
  const dst = new Float32Array(w * h);
  const win = radius * 2 + 1;
  const inv = 1 / win;

  // 横向
  for (let y = 0; y < h; y++) {
    const row = y * w;
    let sum = 0;
    for (let k = -radius; k <= radius; k++) {
      const xx = k < 0 ? 0 : k >= w ? w - 1 : k;
      sum += src[row + xx];
    }
    for (let x = 0; x < w; x++) {
      temp[row + x] = sum * inv;
      const addX = x + radius + 1;
      const subX = x - radius;
      const ax = addX >= w ? w - 1 : addX;
      const sx = subX < 0 ? 0 : subX;
      sum += src[row + ax] - src[row + sx];
    }
  }

  // 纵向
  for (let x = 0; x < w; x++) {
    let sum = 0;
    for (let k = -radius; k <= radius; k++) {
      const yy = k < 0 ? 0 : k >= h ? h - 1 : k;
      sum += temp[yy * w + x];
    }
    for (let y = 0; y < h; y++) {
      dst[y * w + x] = sum * inv;
      const addY = y + radius + 1;
      const subY = y - radius;
      const ay = addY >= h ? h - 1 : addY;
      const sy = subY < 0 ? 0 : subY;
      sum += temp[ay * w + x] - temp[sy * w + x];
    }
  }
  return dst;
}

function extractLuma(pixels, count) {
  const luma = new Float32Array(count);
  for (let p = 0, i = 0; p < count; p++, i += 4) {
    luma[p] = 0.2126 * pixels[i] + 0.7152 * pixels[i + 1] + 0.0722 * pixels[i + 2];
  }
  return luma;
}

function addLumaDelta(pixels, count, baseLuma, blur, amount) {
  for (let p = 0, i = 0; p < count; p++, i += 4) {
    const delta = (baseLuma[p] - blur[p]) * amount;
    if (delta > -0.01 && delta < 0.01) continue;
    pixels[i] = pixels[i] + delta;
    pixels[i + 1] = pixels[i + 1] + delta;
    pixels[i + 2] = pixels[i + 2] + delta;
  }
}

function hash2d(x, y, seed) {
  let h = Math.imul(x | 0, 374761393) + Math.imul(y | 0, 668265263) + Math.imul(seed | 0, 1442695041);
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  h ^= h >>> 16;
  return (h >>> 0) / 4294967295;
}

/**
 * 空间类效果：清晰度（中半径反差）、锐化（小半径）、暗角、胶片颗粒。
 */
function applySpatialEffects(pixels, width, height, params, seed = DEFAULT_SEED) {
  const count = width * height;
  const clarity = params.clarity / 100;
  const sharpen = params.sharpen / 100;
  const vig = params.vignette / 100;
  const grain = params.grain / 100;

  if (Math.abs(clarity) > 0.005) {
    const radius = clamp(Math.round(Math.min(width, height) * 0.012), 2, 48);
    const luma = extractLuma(pixels, count);
    const blur = boxBlurGray(luma, width, height, radius);
    addLumaDelta(pixels, count, luma, blur, clarity * 0.46);
  }

  if (sharpen > 0.005) {
    const luma = extractLuma(pixels, count);
    const blur = boxBlurGray(luma, width, height, 1);
    addLumaDelta(pixels, count, luma, blur, sharpen * 0.62);
  }

  if (Math.abs(vig) > 0.005) {
    const halfW = Math.max(1, (width - 1) / 2);
    const halfH = Math.max(1, (height - 1) / 2);
    const invDiag = 1 / Math.SQRT2;
    for (let y = 0; y < height; y++) {
      const dy = (y - halfH) / halfH;
      const row = y * width;
      for (let x = 0; x < width; x++) {
        const dx = (x - halfW) / halfW;
        const radial = Math.sqrt(dx * dx + dy * dy) * invDiag;
        const mask = smoothstep(0.32, 1.0, radial);
        const f = 1 + vig * 0.62 * mask;
        const idx = (row + x) * 4;
        pixels[idx] = pixels[idx] * f;
        pixels[idx + 1] = pixels[idx + 1] * f;
        pixels[idx + 2] = pixels[idx + 2] * f;
      }
    }
  }

  if (grain > 0.005) {
    const cell = Math.max(1, Math.round(Math.max(width, height) / 1400));
    const amp = grain * 26;
    for (let y = 0; y < height; y++) {
      const gy = (y / cell) | 0;
      const row = y * width;
      for (let x = 0; x < width; x++) {
        const gx = (x / cell) | 0;
        const n = hash2d(gx, gy, seed) + hash2d(gx, gy, seed ^ 0x5bd1e995) - 1; // 三角分布
        const idx = (row + x) * 4;
        const lum = (0.2126 * pixels[idx] + 0.7152 * pixels[idx + 1] + 0.0722 * pixels[idx + 2]) / 255;
        const midWeight = 0.62 + 0.38 * (1 - Math.abs(2 * lum - 1));
        const d = n * amp * midWeight;
        pixels[idx] = pixels[idx] + d;
        pixels[idx + 1] = pixels[idx + 1] + d;
        pixels[idx + 2] = pixels[idx + 2] + d;
      }
    }
  }
}

/**
 * 原地对像素应用一套完整参数（白平衡/曝光 -> 影调 -> HSL 色彩 -> 分离色调 -> 空间效果）。
 * @param {Uint8ClampedArray|Uint8Array} pixels RGBA
 * @param {number} width
 * @param {number} height
 * @param {object} params 完整参数对象（UI 口径）
 * @param {{seed?: number}} [options]
 */
export function applyParamsInPlace(pixels, width, height, params, options = {}) {
  const p = clampParams(params);
  const count = width * height;
  if (pixels.length < count * 4) throw new Error('applyParamsInPlace: 像素数据长度不足');

  const [lutR, lutG, lutB] = buildWbExposureLuts(p);
  const toneLut = buildToneLut(p);

  const validBands = [];
  for (let i = 0; i < HSL_BANDS.length; i++) {
    const adj = p.hsl[HSL_BANDS[i]];
    if (adj && (Math.abs(adj[0]) > 1e-4 || Math.abs(adj[1]) > 1e-4 || Math.abs(adj[2]) > 1e-4)) {
      validBands.push({ center: HSL_CENTERS[i], h: adj[0], s: adj[1], l: adj[2] });
    }
  }

  const satN = p.saturation / 100;
  const vibN = p.vibrance / 100;
  const needColor = Math.abs(satN) > 0.0005 || Math.abs(vibN) > 0.0005 || validBands.length > 0;

  const shadowSat = p.splitShadowSat / 100;
  const highlightSat = p.splitHighlightSat / 100;
  const hasSplit = shadowSat > 0.0005 || highlightSat > 0.0005;
  const balanceShift = (p.splitBalance / 100) * 0.14;
  let shR = 0, shG = 0, shB = 0, hiR = 0, hiG = 0, hiB = 0;
  if (hasSplit) {
    if (shadowSat > 0.0005) {
      const [r, g, b] = hslToRgbLocal(p.splitShadowHue, 1, 0.5);
      shR = (r - 0.5) * 2 * shadowSat * 0.25; // *0.5 已在调用处乘入
      shG = (g - 0.5) * 2 * shadowSat * 0.25;
      shB = (b - 0.5) * 2 * shadowSat * 0.25;
    }
    if (highlightSat > 0.0005) {
      const [r, g, b] = hslToRgbLocal(p.splitHighlightHue, 1, 0.5);
      hiR = (r - 0.5) * 2 * highlightSat * 0.25;
      hiG = (g - 0.5) * 2 * highlightSat * 0.25;
      hiB = (b - 0.5) * 2 * highlightSat * 0.25;
    }
  }

  const bandCount = validBands.length;

  for (let px = 0, idx = 0; px < count; px++, idx += 4) {
    // —— 1. 白平衡 + 曝光 ——
    let r = lutR[pixels[idx]];
    let g = lutG[pixels[idx + 1]];
    let b = lutB[pixels[idx + 2]];

    // —— 2. 影调曲线（一维 LUT） ——
    r = toneLut[(r * TONE_MAX + 0.5) | 0];
    g = toneLut[(g * TONE_MAX + 0.5) | 0];
    b = toneLut[(b * TONE_MAX + 0.5) | 0];

    // —— 3. HSL 色彩调整 ——
    if (needColor) {
      const max = r > g ? (r > b ? r : b) : (g > b ? g : b);
      const min = r < g ? (r < b ? r : b) : (g < b ? g : b);
      const l0 = (max + min) * 0.5;
      const d = max - min;

      if (d > 1e-5) {
        let s = d / (1 - Math.abs(2 * l0 - 1));
        if (s > 1) s = 1;
        let h;
        if (max === r) h = (g - b) / d + (g < b ? 6 : 0);
        else if (max === g) h = (b - r) / d + 2;
        else h = (r - g) / d + 4;
        h *= 60;
        let l = l0;

        // 分区色相调整
        if (bandCount > 0) {
          let dh = 0, ds = 0, dl = 0;
          for (let k = 0; k < bandCount; k++) {
            const band = validBands[k];
            let dist = Math.abs(h - band.center);
            if (dist > 180) dist = 360 - dist;
            const w = 1 - dist / 50;
            if (w > 0) {
              dh += band.h * w;
              ds += band.s * w;
              dl += band.l * w;
            }
          }
          if (dh !== 0) {
            h += dh * 0.5; // UI 100 => 50°
            if (h < 0) h += 360;
            else if (h >= 360) h -= 360;
          }
          if (ds !== 0) s = clamp(s * (1 + ds * 0.006), 0, 1);
          if (dl !== 0) l = clamp(l + dl * 0.0011 * (1 - Math.abs(2 * l - 1) * 0.35), 0, 1);
        }

        // 全局饱和度
        if (satN !== 0) s = clamp(s * (1 + satN), 0, 1);

        // 自然饱和度：低饱和区域提升更明显，并对橙黄肤色做保护
        if (vibN !== 0) {
          let skinDist = Math.abs(h - 28);
          if (skinDist > 180) skinDist = 360 - skinDist;
          const skin = skinDist < 30 ? 1 - skinDist / 30 : 0;
          const vf = 1 + vibN * 0.55 * (1 - s) * (1 - 0.4 * skin);
          s = clamp(s * vf, 0, 1);
        }

        if (s <= 1e-6) {
          r = l; g = l; b = l;
        } else {
          const q = l < 0.5 ? l * (1 + s) : l + s - l * s;
          const pp = 2 * l - q;
          const hk = h / 360;
          r = hue2rgb(pp, q, hk + 1 / 3);
          g = hue2rgb(pp, q, hk);
          b = hue2rgb(pp, q, hk - 1 / 3);
        }
      } else if (satN !== 0 || vibN !== 0) {
        // 无彩色像素保持灰阶
        r = l0; g = l0; b = l0;
      }
    }

    // —— 4. 分离色调（阴影 / 高光） ——
    if (hasSplit) {
      let lum = 0.2126 * r + 0.7152 * g + 0.0722 * b;
      lum = clamp(lum + balanceShift, 0, 1);
      const inv = 1 - lum;
      const sw = inv * inv;
      const hw = lum * lum;
      r += shR * sw + hiR * hw;
      g += shG * sw + hiG * hw;
      b += shB * sw + hiB * hw;
    }

    pixels[idx] = (clamp(r, 0, 1) * 255 + 0.5) | 0;
    pixels[idx + 1] = (clamp(g, 0, 1) * 255 + 0.5) | 0;
    pixels[idx + 2] = (clamp(b, 0, 1) * 255 + 0.5) | 0;
  }

  // —— 5. 空间效果 ——
  applySpatialEffects(pixels, width, height, p, options.seed ?? DEFAULT_SEED);
  return pixels;
}

function hslToRgbLocal(h, s, l) {
  const hh = ((h % 360) + 360) % 360;
  if (s <= 1e-7) return [l, l, l];
  const q = l < 0.5 ? l * (1 + s) : l + s - l * s;
  const p = 2 * l - q;
  const hk = hh / 360;
  return [hue2rgb(p, q, hk + 1 / 3), hue2rgb(p, q, hk), hue2rgb(p, q, hk - 1 / 3)];
}

/**
 * 统一调色入口。
 *
 * recipe:
 *   base       风格/智能配方完整参数对象（可选）
 *   strength   风格强度 0..1（默认 1）
 *   manual     手动微调层完整参数对象（可选）
 *   reference  参考图迁移 { lut, size, strength }（存在时：先做参考图迁移，再叠加 manual）
 *
 * options:
 *   copy  是否复制输入像素（默认 true；Worker 可传 false 零拷贝）
 *   seed  颗粒随机种子
 *
 * 返回处理后的 RGBA 像素（默认是新数组）。
 */
export function processPixels(inputPixels, width, height, recipe = {}, options = {}) {
  const count = width * height;
  if (!inputPixels || inputPixels.length < count * 4) {
    throw new Error('processPixels: 像素数据长度不足');
  }
  const copy = options.copy !== false;
  const pixels = copy ? new Uint8ClampedArray(inputPixels) : inputPixels;
  const seed = options.seed ?? DEFAULT_SEED;

  const reference = recipe.reference;
  if (reference && reference.lut && reference.size) {
    applyReferenceLut(pixels, width, height, reference.lut, reference.size, reference.strength ?? 1);
    const manual = recipe.manual ? clampParams(recipe.manual) : makeParams({});
    if (!isIdentityParams(manual)) applyParamsInPlace(pixels, width, height, manual, { seed });
    return pixels;
  }

  const manual = recipe.manual || makeParams({});
  const base = recipe.base || makeParams({});
  const strength = recipe.strength ?? 1;
  const combined = combineParams(base, strength, manual);
  if (isIdentityParams(combined)) return pixels;
  applyParamsInPlace(pixels, width, height, combined, { seed });
  return pixels;
}

export { DEFAULT_PARAMS };