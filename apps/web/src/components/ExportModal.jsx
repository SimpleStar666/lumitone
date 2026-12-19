import { useEffect, useRef } from 'react';
import { Check, Download, Image as ImageIcon, ShieldCheck, X } from 'lucide-react';
import { RangeSlider, Spinner } from './controls.jsx';

export default function ExportModal({
  open,
  busy,
  progress,
  stepText,
  photo,
  lookLabel,
  manualDirty,
  format,
  quality,
  maxSide,
  onFormatChange,
  onQualityChange,
  onClose,
  onConfirm,
}) {
  const confirmRef = useRef(null);

  useEffect(() => {
    if (!open) return undefined;
    const onKey = (e) => {
      if (e.key === 'Escape' && !busy) onClose();
      if (e.key === 'Enter' && (e.ctrlKey || e.metaKey) && !busy) onConfirm();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, busy, onClose, onConfirm]);

  useEffect(() => {
    if (open && confirmRef.current) {
      const t = setTimeout(() => confirmRef.current && confirmRef.current.focus(), 30);
      return () => clearTimeout(t);
    }
    return undefined;
  }, [open]);

  if (!open) return null;

  const scale = Math.min(1, maxSide / Math.max(photo.origW, photo.origH));
  const outW = Math.max(1, Math.round(photo.origW * scale));
  const outH = Math.max(1, Math.round(photo.origH * scale));
  const scaled = scale < 0.999;
  const ext = format === 'png' ? 'png' : 'jpg';

  return (
    <div className="modal-backdrop" role="presentation" onMouseDown={(e) => { if (e.target === e.currentTarget && !busy) onClose(); }}>
      <div className="modal export-modal" role="dialog" aria-modal="true" aria-labelledby="export-title" data-testid="export-modal">
        <div className="modal-head">
          <div>
            <span className="modal-kicker">EXPORT</span>
            <h3 id="export-title">导出调色照片</h3>
          </div>
          <button type="button" className="icon-btn" onClick={onClose} disabled={busy} aria-label="关闭导出窗口">
            <X size={18} aria-hidden="true" />
          </button>
        </div>

        <div className="export-summary">
          <div className="export-look">
            <span className="export-look-icon"><ImageIcon size={18} aria-hidden="true" /></span>
            <div>
              <strong>{photo.name}</strong>
              <span>
                当前效果：{lookLabel}
                {manualDirty ? ' · 含手动精修' : ''}
              </span>
            </div>
          </div>
          <div className="export-dims">
            <span>输出尺寸</span>
            <strong>{outW} × {outH}</strong>
            <small>
              {scaled
                ? `原图 ${photo.origW} × ${photo.origH}，长边限制为 ${maxSide}px 以保护内存`
                : '保持原始分辨率'}
            </small>
          </div>
        </div>

        <div className="export-field">
          <span className="field-label">文件格式</span>
          <div className="segmented" role="radiogroup" aria-label="文件格式">
            <button
              type="button"
              role="radio"
              aria-checked={format === 'jpg'}
              className={`segment ${format === 'jpg' ? 'is-active' : ''}`}
              onClick={() => onFormatChange('jpg')}
              disabled={busy}
              data-testid="export-format-jpg"
            >
              <strong>JPG</strong>
              <small>体积小 · 适合分享</small>
            </button>
            <button
              type="button"
              role="radio"
              aria-checked={format === 'png'}
              className={`segment ${format === 'png' ? 'is-active' : ''}`}
              onClick={() => onFormatChange('png')}
              disabled={busy}
              data-testid="export-format-png"
            >
              <strong>PNG</strong>
              <small>无损画质 · 文件较大</small>
            </button>
          </div>
        </div>

        {format === 'jpg' ? (
          <div className="export-field">
            <div className="field-row">
              <span className="field-label">JPG 画质</span>
              <span className="field-value">{quality}%</span>
            </div>
            <RangeSlider
              value={quality}
              min={80}
              max={100}
              onChange={onQualityChange}
              disabled={busy}
              ariaLabel="JPG 画质"
              testId="export-quality"
            />
            <p className="field-hint">推荐 92% 以上；质量越高，细节越完整、文件也越大。</p>
          </div>
        ) : (
          <div className="export-png-note">
            <Check size={14} aria-hidden="true" /> PNG 为无损格式，不提供画质滑块。
          </div>
        )}

        {busy ? (
          <div className="export-progress" data-testid="export-progress">
            <div className="export-progress-head">
              <span><Spinner size={14} /> {stepText || '正在导出…'}</span>
              <strong>{Math.round(progress)}%</strong>
            </div>
            <div className="progress-track">
              <div className="progress-fill" style={{ width: `${Math.max(4, Math.min(100, progress))}%` }} />
            </div>
            <p>正在用原始分辨率重新调色，请稍候，不要关闭窗口。</p>
          </div>
        ) : null}

        <div className="modal-foot">
          <span className="export-safe"><ShieldCheck size={14} aria-hidden="true" /> 本地导出，不上传照片</span>
          <div className="modal-foot-actions">
            <button type="button" className="btn btn-quiet" onClick={onClose} disabled={busy}>取消</button>
            <button
              type="button"
              ref={confirmRef}
              className="btn btn-primary"
              onClick={onConfirm}
              disabled={busy}
              data-testid="export-confirm"
            >
              {busy ? <Spinner size={16} /> : <Download size={16} aria-hidden="true" />}
              {busy ? '导出中…' : `导出并保存 .${ext}`}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}