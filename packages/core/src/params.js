import { clamp } from './color.js';

/** 8 个色相区间，对应红/橙/黄/绿/青/蓝/紫/品红 */
export const HSL_BANDS = ['red', 'orange', 'yellow', 'green', 'aqua', 'blue', 'purple', 'magenta'];
export const HSL_CENTERS = [0, 30, 60, 120, 180, 240, 285, 330];
export const HSL_LABELS = {
  red: '红',
  orange: '橙',
  yellow: '黄',
  green: '绿',
  aqua: '青',
  blue: '蓝',
  purple: '紫',
  magenta: '品红',
};

export function zeroHsl() {
  const hsl = {};
  for (const band of HSL_BANDS) hsl[band] = [0, 0, 0];
  return hsl;
}

export const DEFAULT_PARAMS = Object.freeze({
  temp: 0,
  tint: 0,
  exposure: 0,
  contrast: 0,
  highlights: 0,
  shadows: 0,
  whites: 0,
  blacks: 0,
  saturation: 0,
  vibrance: 0,
  clarity: 0,
  sharpen: 0,
  grain: 0,
  vignette: 0,
  fade: 0,
  splitShadowHue: 210,
  splitShadowSat: 0,
  splitHighlightHue: 42,
  splitHighlightSat: 0,
  splitBalance: 0,
});

/** 参与叠加与强度缩放的数值字段及取值范围（UI 口径，滑块为 -100..100） */
export const PARAM_RANGES = Object.freeze({
  temp: [-100, 100],
  tint: [-100, 100],
  exposure: [-100, 100],
  contrast: [-100, 100],
  highlights: [-100, 100],
  shadows: [-100, 100],
  whites: [-100, 100],
  blacks: [-100, 100],
  saturation: [-100, 100],
  vibrance: [-100, 100],
  clarity: [-100, 100],
  sharpen: [0, 100],
  grain: [0, 100],
  vignette: [-100, 100],
  fade: [0, 100],
  splitShadowSat: [0, 100],
  splitHighlightSat: [0, 100],
  splitBalance: [-100, 100],
});

export const SCALED_KEYS = Object.keys(PARAM_RANGES);
const HUE_KEYS = ['splitShadowHue', 'splitHighlightHue'];

/** 手动调整面板展示的滑块（与参数一一对应） */
export const MANUAL_SLIDERS = [
  { key: 'exposure', label: '曝光', icon: 'sun' },
  { key: 'contrast', label: '对比度', icon: 'contrast' },
  { key: 'highlights', label: '高光', icon: 'sparkle' },
  { key: 'shadows', label: '阴影', icon: 'moon' },
  { key: 'saturation', label: '饱和度', icon: 'droplet' },
  { key: 'vibrance', label: '自然饱和', icon: 'palette' },
  { key: 'temp', label: '色温', icon: 'thermometer' },
  { key: 'tint', label: '色调', icon: 'blend' },
  { key: 'fade', label: '褪色', icon: 'layers' },
  { key: 'clarity', label: '清晰度', icon: 'focus' },
  { key: 'sharpen', label: '锐化', icon: 'wand' },
  { key: 'grain', label: '颗粒', icon: 'grain' },
  { key: 'vignette', label: '暗角', icon: 'aperture' },
];

/** 把部分参数补全为完整参数对象，不做范围裁剪 */
export function makeParams(partial = {}) {
  const out = { ...DEFAULT_PARAMS, ...partial };
  const hsl = zeroHsl();
  if (partial.hsl) {
    for (const band of HSL_BANDS) {
      if (Array.isArray(partial.hsl[band])) hsl[band] = [...partial.hsl[band]];
    }
  }
  out.hsl = hsl;
  return out;
}

/** 生成一份全零的手动调整层 */
export function zeroManual() {
  return makeParams();
}

export function zeroHslManual() {
  return zeroHsl();
}

function clampParam(key, value) {
  const range = PARAM_RANGES[key];
  if (!range) return value;
  return clamp(value, range[0], range[1]);
}

/** 规范化（裁剪）完整参数对象，不修改入参 */
export function clampParams(params) {
  const out = makeParams(params);
  for (const key of SCALED_KEYS) out[key] = clampParam(key, Number(out[key]) || 0);
  for (const key of HUE_KEYS) {
    const v = Number(out[key]) || 0;
    out[key] = ((v % 360) + 360) % 360;
  }
  for (const band of HSL_BANDS) {
    const v = out.hsl[band] || [0, 0, 0];
    out.hsl[band] = [clamp(Number(v[0]) || 0, -100, 100), clamp(Number(v[1]) || 0, -100, 100), clamp(Number(v[2]) || 0, -100, 100)];
  }
  return out;
}

/**
 * 合成最终参数：base（风格/智能配方）按 strength(0..1) 缩放后，再叠加 manual 手动微调层。
 * base 与 manual 都使用完整参数对象。
 */
export function combineParams(base, strength = 1, manual = null) {
  const b = base || DEFAULT_PARAMS;
  const m = manual || DEFAULT_PARAMS;
  const s = clamp(strength, 0, 1);
  const out = makeParams({});

  for (const key of SCALED_KEYS) {
    const bv = Number(b[key]) || 0;
    const mv = Number(m[key]) || 0;
    out[key] = clampParam(key, bv * s + mv);
  }

  for (const key of HUE_KEYS) {
    const v = Number(b[key]);
    out[key] = ((Number.isFinite(v) ? v : DEFAULT_PARAMS[key]) % 360 + 360) % 360;
  }

  for (const band of HSL_BANDS) {
    const bv = (b.hsl && b.hsl[band]) || [0, 0, 0];
    const mv = (m.hsl && m.hsl[band]) || [0, 0, 0];
    out.hsl[band] = [
      clamp((Number(bv[0]) || 0) * s + (Number(mv[0]) || 0), -100, 100),
      clamp((Number(bv[1]) || 0) * s + (Number(mv[1]) || 0), -100, 100),
      clamp((Number(bv[2]) || 0) * s + (Number(mv[2]) || 0), -100, 100),
    ];
  }
  return out;
}

/** 手动层是否完全为零（用于 UI 的"已调整"标记） */
export function isManualNeutral(manual) {
  if (!manual) return true;
  const m = makeParams(manual);
  for (const key of SCALED_KEYS) {
    if (Math.abs(m[key]) > 1e-6) return false;
  }
  return true;
}

/** 计算一组参数中非零的 HSL 调整数量（引擎判断是否可以跳过 HSL 计算） */
export function hasHslAdjustments(params) {
  for (const band of HSL_BANDS) {
    const v = params.hsl[band];
    if (v && (Math.abs(v[0]) > 1e-4 || Math.abs(v[1]) > 1e-4 || Math.abs(v[2]) > 1e-4)) return true;
  }
  return false;
}