/**
 * 色彩空间转换与基础工具。
 * 全部为纯函数，浏览器主线程、Web Worker、Node 测试与 Android WebView 共用。
 */

export const clamp = (v, lo = 0, hi = 1) => (v < lo ? lo : v > hi ? hi : v);
export const lerp = (a, b, t) => a + (b - a) * t;

export function smoothstep(edge0, edge1, x) {
  const t = clamp((x - edge0) / (edge1 - edge0));
  return t * t * (3 - 2 * t);
}

export function srgbToLinear(c) {
  return c <= 0.04045 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4);
}

export function linearToSrgb(c) {
  return c <= 0.0031308 ? c * 12.92 : 1.055 * Math.pow(c, 1 / 2.4) - 0.055;
}

/** 线性 sRGB -> CIE Lab (D65)，输入输出均为普通浮点数组 */
export function linearRgbToLab(r, g, b) {
  const x = 0.4124564 * r + 0.3575761 * g + 0.1804375 * b;
  const y = 0.2126729 * r + 0.7151522 * g + 0.072175 * b;
  const z = 0.0193339 * r + 0.119192 * g + 0.9503041 * b;

  const xn = 0.95047;
  const yn = 1.0;
  const zn = 1.08883;
  const e = 216 / 24389;
  const k = 24389 / 27;

  const f = (t) => (t > e ? Math.cbrt(t) : (k * t + 16) / 116);
  const fx = f(x / xn);
  const fy = f(y / yn);
  const fz = f(z / zn);

  return [116 * fy - 16, 500 * (fx - fy), 200 * (fy - fz)];
}

export function srgbToLab(r, g, b) {
  return linearRgbToLab(srgbToLinear(r), srgbToLinear(g), srgbToLinear(b));
}

/** CIE Lab (D65) -> 线性 sRGB，可能超出 [0,1] 色域 */
export function labToLinearRgb(L, a, b) {
  const fy = (L + 16) / 116;
  const fx = fy + a / 500;
  const fz = fy - b / 200;

  const e = 216 / 24389;
  const k = 24389 / 27;
  const inv = (t) => {
    const t3 = t * t * t;
    return t3 > e ? t3 : (116 * t - 16) / k;
  };

  const x = 0.95047 * inv(fx);
  const y = (L > k * e ? Math.pow((L + 16) / 116, 3) : L / k);
  const z = 1.08883 * inv(fz);

  return [
    3.2404542 * x - 1.5371385 * y - 0.4985314 * z,
    -0.969266 * x + 1.8760108 * y + 0.041556 * z,
    0.0556434 * x - 0.2040259 * y + 1.0572252 * z,
  ];
}

/** Lab -> sRGB，超出色域时以降低彩度的方式做 gamut mapping，尽量保留色相与明度 */
export function labToSrgb(L, a, b) {
  L = clamp(L, 0, 100);
  let lo = 0;
  let hi = 1;
  let rgb = labToLinearRgb(L, a, b);
  const inGamut = (v) => v[0] >= -1e-4 && v[0] <= 1.0001 && v[1] >= -1e-4 && v[1] <= 1.0001 && v[2] >= -1e-4 && v[2] <= 1.0001;

  if (!inGamut(rgb)) {
    // 先二分彩度比例，找到最大可显示彩度
    for (let i = 0; i < 8; i++) {
      const mid = (lo + hi) / 2;
      const test = labToLinearRgb(L, a * mid, b * mid);
      if (inGamut(test)) lo = mid;
      else hi = mid;
    }
    rgb = labToLinearRgb(L, a * lo, b * lo);
  }

  return [clamp(linearToSrgb(clamp(rgb[0])), 0, 1), clamp(linearToSrgb(clamp(rgb[1])), 0, 1), clamp(linearToSrgb(clamp(rgb[2])), 0, 1)];
}

/** RGB <-> HSL，输入 r,g,b ∈ [0,1]；返回 h∈[0,360), s,l∈[0,1] */
export function rgbToHsl(r, g, b) {
  const max = Math.max(r, g, b);
  const min = Math.min(r, g, b);
  const l = (max + min) / 2;
  const d = max - min;
  if (d < 1e-7) return [0, 0, l];
  const s = d / (1 - Math.abs(2 * l - 1));
  let h;
  if (max === r) h = (g - b) / d + (g < b ? 6 : 0);
  else if (max === g) h = (b - r) / d + 2;
  else h = (r - g) / d + 4;
  return [h * 60, clamp(s, 0, 1), l];
}

export function hslToRgb(h, s, l) {
  h = ((h % 360) + 360) % 360;
  if (s <= 1e-7) return [l, l, l];
  const c = (1 - Math.abs(2 * l - 1)) * s;
  const hp = h / 60;
  const x = c * (1 - Math.abs((hp % 2) - 1));
  let r = 0, g = 0, b = 0;
  if (hp < 1) { r = c; g = x; }
  else if (hp < 2) { r = x; g = c; }
  else if (hp < 3) { g = c; b = x; }
  else if (hp < 4) { g = x; b = c; }
  else if (hp < 5) { r = x; b = c; }
  else { r = c; b = x; }
  const m = l - c / 2;
  return [clamp(r + m), clamp(g + m), clamp(b + m)];
}

export function rgbToHex(r, g, b) {
  const to = (v) => Math.round(clamp(v) * 255).toString(16).padStart(2, '0');
  return `#${to(r)}${to(g)}${to(b)}`;
}

export function hexToRgb(hex) {
  const h = hex.replace('#', '');
  return [parseInt(h.slice(0, 2), 16) / 255, parseInt(h.slice(2, 4), 16) / 255, parseInt(h.slice(4, 6), 16) / 255];
}