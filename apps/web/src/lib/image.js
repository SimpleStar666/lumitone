import { isAndroidShell } from './platform.js';

export const PREVIEW_MAX_SIDE = 1600;
export const EXPORT_MAX_SIDE = isAndroidShell() ? 5000 : 6000;

function loadHtmlImage(url) {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.decoding = 'async';
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error('浏览器无法解码这张图片（支持 JPG / PNG / WebP 等常见格式）'));
    img.src = url;
  });
}

/** 把任意 Blob 解码为最长边不超过 maxDim 的 RGBA 预览像素（保持 EXIF 方向） */
export async function loadPreviewPixels(blob, maxDim = PREVIEW_MAX_SIDE) {
  const url = URL.createObjectURL(blob);
  try {
    const img = await loadHtmlImage(url);
    const origW = img.naturalWidth || img.width;
    const origH = img.naturalHeight || img.height;
    if (!origW || !origH) throw new Error('图片尺寸无效');
    const scale = Math.min(1, maxDim / Math.max(origW, origH));
    const width = Math.max(1, Math.round(origW * scale));
    const height = Math.max(1, Math.round(origH * scale));
    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext('2d', { willReadFrequently: true });
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(img, 0, 0, width, height);
    const data = ctx.getImageData(0, 0, width, height);
    return { pixels: data.data, width, height, origW, origH };
  } finally {
    URL.revokeObjectURL(url);
  }
}

/** 把 RGBA 像素放进一个新的 Canvas */
export function pixelsToCanvas(pixels, width, height) {
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  const safe = pixels instanceof Uint8ClampedArray ? pixels : new Uint8ClampedArray(pixels);
  ctx.putImageData(new ImageData(safe, width, height), 0, 0);
  return canvas;
}

/** 缩放 RGBA 像素（高质量插值），返回新像素 */
export function scalePixels(pixels, width, height, maxDim) {
  const scale = Math.min(1, maxDim / Math.max(width, height));
  if (scale >= 0.999) {
    return { pixels: new Uint8ClampedArray(pixels), width, height };
  }
  const tw = Math.max(1, Math.round(width * scale));
  const th = Math.max(1, Math.round(height * scale));
  const src = pixelsToCanvas(pixels, width, height);
  const canvas = document.createElement('canvas');
  canvas.width = tw;
  canvas.height = th;
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(src, 0, 0, tw, th);
  const data = ctx.getImageData(0, 0, tw, th);
  return { pixels: data.data, width: tw, height: th };
}

export function pixelsToDataUrl(pixels, width, height, mime = 'image/jpeg', quality = 0.82) {
  const canvas = pixelsToCanvas(pixels, width, height);
  return canvas.toDataURL(mime, quality);
}

export function canvasToBlob(canvas, mime, quality) {
  return new Promise((resolve, reject) => {
    canvas.toBlob((blob) => {
      if (blob) resolve(blob);
      else reject(new Error('图片编码失败'));
    }, mime, quality);
  });
}

export async function pixelsToBlob(pixels, width, height, mime = 'image/jpeg', quality = 0.92) {
  const canvas = pixelsToCanvas(pixels, width, height);
  return canvasToBlob(canvas, mime, quality);
}

export function blobToDataUrl(blob) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result);
    reader.onerror = () => reject(new Error('读取导出数据失败'));
    reader.readAsDataURL(blob);
  });
}

/**
 * 生成导出像素：长边超过 maxLong 时等比缩小；优先使用 createImageBitmap 的原生缩放，
 * 避免为超大原图创建整张全尺寸 Canvas。
 */
export async function makeExportPixels(blob, origW, origH, maxLong) {
  const scale = Math.min(1, maxLong / Math.max(origW, origH));
  const width = Math.max(1, Math.round(origW * scale));
  const height = Math.max(1, Math.round(origH * scale));

  if (typeof createImageBitmap === 'function') {
    try {
      const bitmap = await createImageBitmap(blob, {
        imageOrientation: 'from-image',
        resizeWidth: width,
        resizeHeight: height,
        resizeQuality: 'high',
      });
      const canvas = document.createElement('canvas');
      canvas.width = width;
      canvas.height = height;
      const ctx = canvas.getContext('2d', { willReadFrequently: true });
      ctx.imageSmoothingEnabled = true;
      ctx.imageSmoothingQuality = 'high';
      ctx.drawImage(bitmap, 0, 0, width, height);
      if (typeof bitmap.close === 'function') bitmap.close();
      const data = ctx.getImageData(0, 0, width, height);
      return { pixels: data.data, width, height, scale };
    } catch (err) {
      // 某些旧版 WebView 不支持 createImageBitmap 的 resize 选项，回退到 <img> + Canvas
    }
  }

  const url = URL.createObjectURL(blob);
  try {
    const img = await loadHtmlImage(url);
    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext('2d', { willReadFrequently: true });
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(img, 0, 0, width, height);
    const data = ctx.getImageData(0, 0, width, height);
    return { pixels: data.data, width, height, scale };
  } finally {
    URL.revokeObjectURL(url);
  }
}

export function sanitizeFilename(name) {
  const base = String(name || 'photo').replace(/\.[^.]+$/, '').replace(/[\\/:*?"<>|]+/g, '_').trim() || 'photo';
  return base.slice(0, 60);
}

export function formatBytes(bytes) {
  if (!Number.isFinite(bytes) || bytes <= 0) return '';
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(0)} KB`;
  return `${(bytes / 1024 / 1024).toFixed(1)} MB`;
}

export function formatDimensions(w, h) {
  const mp = (w * h) / 1e6;
  return `${w} × ${h} · ${mp >= 10 ? mp.toFixed(0) : mp.toFixed(1)} MP`;
}