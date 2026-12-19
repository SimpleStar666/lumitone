import { PRESETS, processPixels } from '@lumitone/core';
import { pixelsToDataUrl, scalePixels } from './image.js';

/**
 * 为风格库生成缩略图（使用当前照片实时渲染，所见即所得）。
 * 返回 { [presetId]: dataUrl }。
 */
export function buildThumbnailMap(previewPixels, width, height, autoParams, maxDim = 220) {
  const thumb = scalePixels(previewPixels, width, height, maxDim);
  const { pixels, width: tw, height: th } = thumb;
  const map = {};
  const originalUrl = pixelsToDataUrl(pixels, tw, th, 'image/jpeg', 0.82);
  map.original = originalUrl;

  for (const preset of PRESETS) {
    if (preset.special === 'original') {
      map[preset.id] = originalUrl;
      continue;
    }
    const base = preset.special === 'auto' ? autoParams : preset.params;
    const out = processPixels(pixels, tw, th, { base, strength: preset.defaultStrength / 100 });
    map[preset.id] = pixelsToDataUrl(out, tw, th, 'image/jpeg', 0.82);
  }
  return map;
}