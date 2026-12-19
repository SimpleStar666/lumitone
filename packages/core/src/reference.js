import { clamp, smoothstep, srgbToLab, labToSrgb, lerp } from './color.js';

/** 在分段锚点上做线性插值 */
function piecewiseMap(x, xs, ys) {
  const n = xs.length;
  if (x <= xs[0]) return ys[0];
  if (x >= xs[n - 1]) return ys[n - 1];
  for (let i = 1; i < n; i++) {
    const x0 = xs[i - 1], x1 = xs[i];
    if (x <= x1) {
      const span = x1 - x0;
      if (span < 1e-6) return ys[i];
      const t = (x - x0) / span;
      return ys[i - 1] + (ys[i] - ys[i - 1]) * t;
    }
  }
  return ys[n - 1];
}

function makeZoneMappings(target, ref) {
  const mapZone = (tz, rz, fallbackT, fallbackR) => {
    const useFallback = !rz || !tz || rz.count < 20 || tz.count < 20 || rz.weight < 0.015 || tz.weight < 0.015;
    const T = useFallback ? fallbackT : tz;
    const R = useFallback ? fallbackR : rz;
    const ratioA = clamp(R.stdA / Math.max(T.stdA, 2.2), 0.55, 1.7);
    const ratioB = clamp(R.stdB / Math.max(T.stdB, 2.2), 0.55, 1.7);
    return { meanA: R.meanA, meanB: R.meanB, srcMeanA: T.meanA, srcMeanB: T.meanB, ratioA, ratioB };
  };
  const globalT = target;
  const globalR = ref;
  return [0, 1, 2].map((z) => mapZone(target.zones[z], ref.zones[z], globalT, globalR));
}

/**
 * 根据目标照片与参考照片的 Lab 统计，构建一张 3D LUT（sRGB -> sRGB）。
 * 迁移内容：
 *  - 明度：分位数影调曲线 + 均值/标准差匹配（混合，兼顾影调结构与整体亮度）
 *  - 色彩：按暗部/中间调/高光三区的色偏与彩度分布分别映射，再与全局仿射混合
 * 该 LUT 只包含满强度色彩迁移，实际强度由 applyReferenceLut 做线性混合。
 */
export function buildReferenceLut(targetProfile, refProfile, size = 21) {
  const N = size;
  const lut = new Float32Array(N * N * N * 3);
  const zoneMaps = makeZoneMappings(targetProfile, refProfile);

  const lRatio = clamp(refProfile.stdL / Math.max(targetProfile.stdL, 3.0), 0.7, 1.45);
  const gRatioA = clamp(refProfile.stdA / Math.max(targetProfile.stdA, 2.2), 0.55, 1.7);
  const gRatioB = clamp(refProfile.stdB / Math.max(targetProfile.stdB, 2.2), 0.55, 1.7);

  let ptr = 0;
  for (let ri = 0; ri < N; ri++) {
    const r = ri / (N - 1);
    for (let gi = 0; gi < N; gi++) {
      const g = gi / (N - 1);
      for (let bi = 0; bi < N; bi++) {
        const b = bi / (N - 1);
        const [L, a, bLab] = srgbToLab(r, g, b);

        // —— 1. 明度映射 ——
        const lQuant = piecewiseMap(L, targetProfile.anchors, refProfile.anchors);
        const lAffine = refProfile.meanL + (L - targetProfile.meanL) * lRatio;
        const lTarget = 0.55 * lQuant + 0.45 * lAffine;
        // 限制单次亮度迁移幅度，避免极端参考图把画面拉得过曝或死黑
        let Lm = L + clamp(lTarget - L, -32, 28);
        Lm = clamp(Lm, 2, 98);

        // —— 2. 色彩分区权重（按原始明度平滑过渡） ——
        const ws = 1 - smoothstep(26, 44, L);
        const wh = smoothstep(56, 74, L);
        const wm = Math.max(0, 1 - ws - wh);

        const cm = zoneMaps;
        const aZone =
          ws * (cm[0].meanA + (a - cm[0].srcMeanA) * cm[0].ratioA) +
          wm * (cm[1].meanA + (a - cm[1].srcMeanA) * cm[1].ratioA) +
          wh * (cm[2].meanA + (a - cm[2].srcMeanA) * cm[2].ratioA);
        const bZone =
          ws * (cm[0].meanB + (bLab - cm[0].srcMeanB) * cm[0].ratioB) +
          wm * (cm[1].meanB + (bLab - cm[1].srcMeanB) * cm[1].ratioB) +
          wh * (cm[2].meanB + (bLab - cm[2].srcMeanB) * cm[2].ratioB);

        const aAffine = refProfile.meanA + (a - targetProfile.meanA) * gRatioA;
        const bAffine = refProfile.meanB + (bLab - targetProfile.meanB) * gRatioB;

        let am = 0.62 * aZone + 0.38 * aAffine;
        let bm = 0.62 * bZone + 0.38 * bAffine;

        // 极暗部与极亮部适当收敛染色，保留自然的黑位与白位
        const darkDamp = 0.58 + 0.42 * smoothstep(0, 26, Lm);
        const lightDamp = 1 - 0.32 * smoothstep(88, 100, Lm);
        const chromaScale = darkDamp * lightDamp;
        am *= chromaScale;
        bm *= chromaScale;

        am = clamp(am, -95, 95);
        bm = clamp(bm, -95, 95);

        const [ro, go, bo] = labToSrgb(Lm, am, bm);
        lut[ptr++] = ro;
        lut[ptr++] = go;
        lut[ptr++] = bo;
      }
    }
  }

  return { size: N, lut };
}

/**
 * 对 RGBA 像素原地应用参考图 3D LUT，强度 strength ∈ [0,1]。
 * 返回传入的 pixels（原地修改），便于 Worker 零拷贝回传。
 */
export function applyReferenceLut(pixels, width, height, lut, size, strength = 1) {
  const s = clamp(Number(strength) || 0, 0, 1);
  if (s <= 0.0005) return pixels;

  const N = size;
  const strideR = N * N * 3;
  const strideG = N * 3;
  const maxIdx = N - 1;

  // 预计算 8bit -> 网格索引、基址与小数权重
  const r0 = new Int32Array(256), r1 = new Int32Array(256), rf = new Float32Array(256);
  const g0 = new Int32Array(256), g1 = new Int32Array(256), gf = new Float32Array(256);
  const b0 = new Int32Array(256), b1 = new Int32Array(256), bf = new Float32Array(256);
  for (let i = 0; i < 256; i++) {
    const p = (i / 255) * maxIdx;
    const i0 = Math.floor(p);
    const i1 = Math.min(maxIdx, i0 + 1);
    const f = p - i0;
    r0[i] = i0 * strideR; r1[i] = i1 * strideR; rf[i] = f;
    g0[i] = i0 * strideG; g1[i] = i1 * strideG; gf[i] = f;
    b0[i] = i0 * 3; b1[i] = i1 * 3; bf[i] = f;
  }

  const count = width * height;
  for (let p = 0; p < count; p++) {
    const idx = p * 4;
    const R = pixels[idx], G = pixels[idx + 1], B = pixels[idx + 2];
    const ra = r0[R], rb = r1[R], fr = rf[R];
    const ga = g0[G], gb = g1[G], fg = gf[G];
    const ba = b0[B], bb = b1[B], fb = bf[B];

    // 8 个角点组成 4 组 (r,g,b) 三通道插值
    const i000 = ra + ga + ba, i001 = ra + ga + bb;
    const i010 = ra + gb + ba, i011 = ra + gb + bb;
    const i100 = rb + ga + ba, i101 = rb + ga + bb;
    const i110 = rb + gb + ba, i111 = rb + gb + bb;

    for (let c = 0; c < 3; c++) {
      const c00 = lerp(lut[i000 + c], lut[i001 + c], fb);
      const c01 = lerp(lut[i010 + c], lut[i011 + c], fb);
      const c10 = lerp(lut[i100 + c], lut[i101 + c], fb);
      const c11 = lerp(lut[i110 + c], lut[i111 + c], fb);
      const c0 = lerp(c00, c01, fg);
      const c1 = lerp(c10, c11, fg);
      const mapped = lerp(c0, c1, fr) * 255;
      const orig = pixels[idx + c];
      pixels[idx + c] = Math.round(orig + (mapped - orig) * s);
    }
  }
  return pixels;
}