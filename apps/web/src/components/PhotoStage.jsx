import { useEffect, useRef, useState } from 'react';
import { ChevronsLeftRight, Columns2, RotateCcw } from 'lucide-react';
import { Spinner } from './controls.jsx';
import { formatDimensions } from '../lib/image.js';

function useContainedSize(areaRef, photo) {
  const [fit, setFit] = useState({ w: 0, h: 0 });
  useEffect(() => {
    const el = areaRef.current;
    if (!el) return undefined;
    const update = (maxW, maxH) => {
      maxW = Math.floor(maxW);
      maxH = Math.floor(maxH);
      if (maxW < 8 || maxH < 8) {
        setFit((prev) => (prev.w === 0 ? prev : { w: 0, h: 0 }));
        return;
      }
      const aspect = photo.previewW / photo.previewH;
      let w = maxW;
      let h = w / aspect;
      if (h > maxH) {
        h = maxH;
        w = h * aspect;
      }
      const next = { w: Math.max(1, Math.floor(w)), h: Math.max(1, Math.floor(h)) };
      setFit((prev) => (prev.w === next.w && prev.h === next.h ? prev : next));
    };

    const ro = new ResizeObserver((entries) => {
      const cr = entries[0].contentRect;
      update(cr.width, cr.height);
    });
    ro.observe(el);
    return () => ro.disconnect();
  }, [areaRef, photo.previewW, photo.previewH]);
  return fit;
}

export default function PhotoStage({
  photo,
  result,
  compare,
  comparePos,
  onToggleCompare,
  onComparePos,
  isGrading,
  loading,
  onResetAll,
  lookSummary,
  manualDirty,
  desktop,
}) {
  const areaRef = useRef(null);
  const frameRef = useRef(null);
  const origRef = useRef(null);
  const resRef = useRef(null);
  const fit = useContainedSize(areaRef, photo);
  const ready = fit.w > 0 && fit.h > 0;

  // 新照片 / 画布首次可用时绘制原图并清空结果层
  useEffect(() => {
    if (!ready) return;
    const oc = origRef.current;
    if (!oc) return;
    oc.width = photo.previewW;
    oc.height = photo.previewH;
    oc.getContext('2d').putImageData(new ImageData(photo.previewPixels, photo.previewW, photo.previewH), 0, 0);
    const rc = resRef.current;
    if (rc) {
      rc.width = photo.previewW;
      rc.height = photo.previewH;
      rc.getContext('2d').clearRect(0, 0, rc.width, rc.height);
    }
  }, [photo, ready]);

  // 调色结果更新
  useEffect(() => {
    if (!ready || !result || result.photoId !== photo.id) return;
    const rc = resRef.current;
    if (!rc) return;
    if (rc.width !== result.width || rc.height !== result.height) {
      rc.width = result.width;
      rc.height = result.height;
    }
    rc.getContext('2d').putImageData(new ImageData(result.pixels, result.width, result.height), 0, 0);
  }, [result, photo, ready]);

  const posFromClientX = (clientX) => {
    const rect = frameRef.current ? frameRef.current.getBoundingClientRect() : null;
    if (!rect || rect.width <= 0) return;
    let pos = ((clientX - rect.left) / rect.width) * 100;
    pos = Math.max(0, Math.min(100, pos));
    onComparePos(Math.round(pos * 10) / 10);
  };

  const blocking = Boolean(loading) || !result || result.photoId !== photo.id;
  const blockingText = loading || '正在调色…';

  const onPointerDown = (e) => {
    e.preventDefault();
    try {
      e.currentTarget.setPointerCapture(e.pointerId);
    } catch (err) {
      /* 忽略指针捕获异常 */
    }
    posFromClientX(e.clientX);
  };
  const onPointerMove = (e) => {
    let captured = false;
    try {
      captured = e.currentTarget.hasPointerCapture(e.pointerId);
    } catch (err) {
      captured = false;
    }
    if (captured || e.buttons === 1) posFromClientX(e.clientX);
  };

  return (
    <section className={`stage ${desktop ? 'stage-desktop' : 'stage-mobile'}`}>
      {desktop ? (
        <div className="stage-head">
          <div className="stage-file" title={photo.name}>
            <span className="file-dot" aria-hidden="true" />
            <strong>{photo.name}</strong>
            <span className="stage-dim">{formatDimensions(photo.origW, photo.origH)}</span>
          </div>
          <div className="stage-head-actions">
            {isGrading && !blocking ? (
              <span className="render-chip"><Spinner size={12} /> 渲染中</span>
            ) : null}
            <button
              type="button"
              className={`chip-btn ${compare ? 'is-active' : ''}`}
              onClick={onToggleCompare}
              aria-pressed={compare}
              title="分屏对比原图（快捷键 C）"
              data-testid="toggle-compare"
            >
              <Columns2 size={15} aria-hidden="true" />
              {compare ? '退出对比' : '对比原图'}
            </button>
            <button type="button" className="chip-btn" onClick={onResetAll} title="回到智能调色并清空微调" data-testid="reset-all">
              <RotateCcw size={14} aria-hidden="true" />
              全部复原
            </button>
          </div>
        </div>
      ) : (
        <div className="stage-mobile-top">
          <div className="stage-file mobile" title={photo.name}>
            <span className="file-dot" aria-hidden="true" />
            <strong>{photo.name}</strong>
          </div>
          <div className="stage-mobile-actions">
            <button
              type="button"
              className={`glass-btn ${compare ? 'is-active' : ''}`}
              onClick={onToggleCompare}
              aria-pressed={compare}
              aria-label={compare ? '退出对比' : '对比原图'}
              data-testid="toggle-compare"
            >
              <Columns2 size={17} aria-hidden="true" />
              <span>{compare ? '退出' : '对比'}</span>
            </button>
            <button type="button" className="glass-btn" onClick={onResetAll} aria-label="全部复原" data-testid="reset-all">
              <RotateCcw size={16} aria-hidden="true" />
            </button>
          </div>
        </div>
      )}

      <div className="canvas-area" ref={areaRef}>
        {ready ? (
          <div className="photo-frame" ref={frameRef} style={{ width: `${fit.w}px`, height: `${fit.h}px` }}>
            <canvas ref={origRef} className="photo-canvas" aria-label="原图预览" />
            <div
              className="compare-clip"
              style={{ clipPath: compare ? `inset(0 0 0 ${comparePos}%)` : 'none' }}
            >
              <canvas ref={resRef} className="photo-canvas" aria-label="调色后预览" />
            </div>

            {compare ? (
              <div
                className="compare-overlay"
                onPointerDown={onPointerDown}
                onPointerMove={onPointerMove}
                role="slider"
                aria-label="原图与调色后对比分割线"
                aria-valuemin={0}
                aria-valuemax={100}
                aria-valuenow={Math.round(comparePos)}
                tabIndex={0}
                onKeyDown={(e) => {
                  if (e.key === 'ArrowLeft') onComparePos(Math.max(0, comparePos - 4));
                  if (e.key === 'ArrowRight') onComparePos(Math.min(100, comparePos + 4));
                }}
              >
                <div className="compare-divider" style={{ left: `${comparePos}%` }}>
                  <span className="compare-knob"><ChevronsLeftRight size={16} aria-hidden="true" /></span>
                </div>
                <span className="compare-tag left">原图</span>
                <span className="compare-tag right">调色后</span>
              </div>
            ) : null}

            {blocking ? (
              <div className="stage-loading">
                <div className="loading-card">
                  <Spinner size={22} />
                  <span>{blockingText}</span>
                </div>
              </div>
            ) : null}
          </div>
        ) : (
          <div className="stage-loading inline">
            <div className="loading-card">
              <Spinner size={22} />
              <span>{blockingText}</span>
            </div>
          </div>
        )}
      </div>

      {desktop ? (
        <div className="stage-foot">
          <div className="look-summary" data-testid="look-summary">
            <span className="look-dot" aria-hidden="true" />
            <strong>{lookSummary.title}</strong>
            {lookSummary.detail ? <span className="look-detail">{lookSummary.detail}</span> : null}
            {manualDirty ? <span className="dirty-badge">已微调</span> : null}
          </div>
          <div className="stage-hint">
            {isGrading && !blocking ? (<><Spinner size={12} /> 正在更新预览</>) : '按 C 切换对比 · Esc 关闭弹窗'}
          </div>
        </div>
      ) : null}
    </section>
  );
}