import { useState } from 'react';
import { ImagePlus, Images, Info, RefreshCw, Sparkles, Trash2, Wand2 } from 'lucide-react';
import { REF_EXAMPLES } from '../samples.js';
import { asset } from '../lib/platform.js';
import { Spinner, StrengthSlider } from './controls.jsx';

function ExampleButtons({ onPickExample, compact = false }) {
  return (
    <div className={`ref-example-grid ${compact ? 'compact' : ''}`}>
      {REF_EXAMPLES.map((ex) => (
        <button
          type="button"
          className="ref-example"
          key={ex.id}
          onClick={() => onPickExample(ex.id)}
          data-testid={`ref-example-${ex.id}`}
        >
          <img src={asset(ex.src)} alt="" draggable="false" />
          <span>
            <strong>{ex.name}</strong>
            <small>{ex.mood}</small>
          </span>
        </button>
      ))}
    </div>
  );
}

export default function ReferencePanel({
  reference,
  lookMode,
  refStrength,
  refLoading = false,
  onUploadClick,
  onPickExample,
  onApply,
  onClear,
  onStrengthChange,
  onDropFile,
}) {
  const [dragOver, setDragOver] = useState(false);

  const handleDrop = (e) => {
    e.preventDefault();
    e.stopPropagation();
    setDragOver(false);
    const file = e.dataTransfer && e.dataTransfer.files && e.dataTransfer.files[0];
    if (file && onDropFile) onDropFile(file);
  };

  let body;
  if (!reference) {
    body = (
      <>
        <button type="button" className="upload-drop" onClick={onUploadClick} data-testid="ref-upload">
          <span className="upload-drop-icon"><ImagePlus size={24} aria-hidden="true" /></span>
          <strong>上传一张参考图</strong>
          <span>提取它的影调与色彩，迁移到当前照片</span>
        </button>

        <div className="ref-how">
          <h4><Sparkles size={14} aria-hidden="true" /> 它是怎么工作的？</h4>
          <ul>
            <li>分析参考图的明暗影调、色温冷暖与色彩分布</li>
            <li>只迁移颜色风格，不替换你的照片内容</li>
            <li>强度 0–100 可调，全部计算都在本机完成</li>
          </ul>
        </div>

        <div className="ref-examples">
          <h4>没有参考图？试试这两张</h4>
          <ExampleButtons onPickExample={onPickExample} />
        </div>
      </>
    );
  } else {
    const active = lookMode === 'reference';
    body = (
      <>
        <div className={`ref-card ${active ? 'is-active' : ''}`}>
          <div className="ref-photo">
            <img src={reference.thumbUrl} alt="参考图" draggable="false" />
            <span className="ref-photo-tag">参考图</span>
          </div>
          <div className="ref-meta">
            <span className={`ref-status ${active ? 'is-active' : ''}`}>
              <span className="status-dot" aria-hidden="true" />
              {active ? '正在迁移此参考色调' : '已保存为参考图'}
            </span>
            <strong className="ref-title">{reference.desc.title}</strong>
            <p className="ref-summary">{reference.desc.summary} · 来自「{reference.name}」</p>
            <div className="ref-palette" aria-label="参考图主色板">
              {reference.profile.palette.map((c) => (
                <span
                  key={c.hex}
                  className="swatch"
                  style={{ background: c.hex }}
                  title={`${c.hex} · 占比约 ${Math.round(c.weight * 100)}%`}
                />
              ))}
            </div>
            <div className="ref-tags">
              {reference.desc.tags.map((t) => <span className="tag" key={t}>{t}</span>)}
            </div>
          </div>
        </div>

        <StrengthSlider
          label="参考强度"
          value={refStrength}
          onChange={onStrengthChange}
          caption={active ? '左右拖动，实时改变参考色调的迁移程度' : '拖动强度会自动切换为参考图取色'}
          testId="ref-strength"
        />

        {!active ? (
          <button type="button" className="btn btn-primary btn-block" onClick={onApply} data-testid="ref-apply">
            <Wand2 size={16} aria-hidden="true" />
            应用参考图取色
          </button>
        ) : null}

        <div className="ref-actions">
          <button type="button" className="btn btn-quiet btn-sm" onClick={onUploadClick}>
            <RefreshCw size={14} aria-hidden="true" />
            更换参考图
          </button>
          <button type="button" className="btn btn-danger-ghost btn-sm" onClick={onClear} data-testid="ref-clear">
            <Trash2 size={14} aria-hidden="true" />
            清除参考图
          </button>
        </div>

        <div className="ref-examples compact">
          <h4><Images size={14} aria-hidden="true" /> 换成示例参考</h4>
          <ExampleButtons onPickExample={onPickExample} compact />
        </div>

        <div className="ref-note">
          <Info size={14} aria-hidden="true" />
          <span>参考迁移只改变影调与色彩，不会替换照片内容；建议强度保持在 50%–80%，肤色会更自然。</span>
        </div>
      </>
    );
  }

  return (
    <div
      className={`ref-panel-wrap ${dragOver ? 'is-dragover' : ''} ${refLoading ? 'is-busy' : ''}`}
      onDragEnter={(e) => {
        if (e.dataTransfer && Array.from(e.dataTransfer.types || []).includes('Files')) setDragOver(true);
      }}
      onDragOver={(e) => {
        if (e.dataTransfer && Array.from(e.dataTransfer.types || []).includes('Files')) {
          e.preventDefault();
          e.dataTransfer.dropEffect = 'copy';
        }
      }}
      onDragLeave={(e) => {
        if (!e.currentTarget.contains(e.relatedTarget)) setDragOver(false);
      }}
      onDrop={handleDrop}
    >
      <div className={`ref-panel ${reference ? 'ref-loaded' : 'ref-empty'}`}>
        {body}
      </div>
      {dragOver ? (
        <div className="ref-drop-hint">
          <ImagePlus size={24} aria-hidden="true" />
          <strong>松开鼠标，设为参考图</strong>
        </div>
      ) : null}
      {refLoading ? (
        <div className="ref-busy" role="status">
          <div className="loading-card">
            <Spinner size={18} />
            <span>正在分析参考图…</span>
          </div>
        </div>
      ) : null}
    </div>
  );
}