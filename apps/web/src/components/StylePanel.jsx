import { useMemo } from 'react';
import { Check, ChevronRight, LoaderCircle, Sparkles } from 'lucide-react';
import { CATEGORIES, PRESETS, getPreset, listPresets } from '@lumitone/core';
import { RangeSlider, StrengthSlider } from './controls.jsx';

const UI_CATEGORIES = [
  { id: 'featured', name: '推荐' },
  { id: 'all', name: '全部' },
  ...CATEGORIES.filter((c) => c.id !== 'featured'),
];

export function CategoryBar({ category, onCategoryChange }) {
  return (
    <div className="category-bar" role="tablist" aria-label="风格分类">
      {UI_CATEGORIES.map((c) => (
        <button
          key={c.id}
          type="button"
          role="tab"
          aria-selected={category === c.id}
          className={`category-chip ${category === c.id ? 'is-active' : ''}`}
          onClick={() => onCategoryChange(c.id)}
          data-testid={`cat-${c.id}`}
        >
          {c.name}
        </button>
      ))}
    </div>
  );
}

export function StyleGrid({ items, presetId, lookMode, thumbnails, onSelectPreset }) {
  return (
    <div className="style-grid" data-testid="style-grid">
      {items.map((p) => {
        const selected = lookMode === 'style' && presetId === p.id;
        const thumb = thumbnails ? thumbnails[p.id] : null;
        return (
          <button
            key={p.id}
            type="button"
            className={`style-card ${selected ? 'is-selected' : ''}`}
            onClick={() => onSelectPreset(p.id)}
            aria-pressed={selected}
            title={p.desc}
            data-testid={`preset-${p.id}`}
          >
            <div className="style-thumb">
              {thumb ? (
                <img src={thumb} alt="" draggable="false" />
              ) : (
                <div className="thumb-skeleton"><LoaderCircle size={16} className="spin" aria-hidden="true" /></div>
              )}
              {p.special === 'auto' ? (
                <span className="style-badge"><Sparkles size={10} aria-hidden="true" /> 智能</span>
              ) : null}
              {selected ? (
                <span className="style-check"><Check size={12} strokeWidth={3} aria-hidden="true" /></span>
              ) : null}
            </div>
            <div className="style-meta">
              <span className="style-name">{p.name}</span>
              <span className="style-en">{p.en}</span>
            </div>
          </button>
        );
      })}
    </div>
  );
}

export function StyleDescription({ lookMode, presetId, reference }) {
  if (lookMode === 'reference' && reference) {
    return (
      <div className="desc-card is-reference">
        <span className="desc-kicker">参考图取色中</span>
        <p><strong>{reference.name}</strong> · {reference.desc.summary}</p>
      </div>
    );
  }
  const preset = getPreset(presetId);
  return (
    <div className="desc-card">
      <span className="desc-kicker">当前风格</span>
      <p><strong>{preset.name}</strong><span className="desc-en">{preset.en}</span>{preset.desc}</p>
    </div>
  );
}

export function StyleStrengthBlock({ lookMode, presetId, styleStrength, onStyleStrengthChange, reference }) {
  const disabled = lookMode === 'reference' || (lookMode === 'style' && presetId === 'original');
  let caption = '';
  if (lookMode === 'reference') caption = '参考图取色中：请在上方/右侧「参考图」调节参考强度，或点击风格切回。';
  else if (presetId === 'original') caption = '原图为未调色状态，选择一个风格后即可调节强度。';
  return (
    <StrengthSlider
      label="风格强度"
      value={styleStrength}
      onChange={onStyleStrengthChange}
      disabled={disabled}
      caption={caption}
      testId="style-strength"
    />
  );
}

export default function StylePanel({
  category,
  onCategoryChange,
  presetId,
  lookMode,
  styleStrength,
  onSelectPreset,
  onStyleStrengthChange,
  thumbnails,
  reference,
  onUseStyle,
}) {
  const items = useMemo(() => listPresets(category), [category]);
  return (
    <div className="style-panel-inner">
      <div className="panel-head">
        <div>
          <h2>风格库</h2>
          <p>{PRESETS.length} 款本地风格 · 实时预览</p>
        </div>
        <span className="count-pill">{items.length}</span>
      </div>

      {lookMode === 'reference' && reference ? (
        <button type="button" className="mode-banner" onClick={onUseStyle} title="切回上一个风格">
          <span><Sparkles size={13} aria-hidden="true" /> 正在使用「{reference.name}」参考取色</span>
          <span className="mode-banner-action">切回风格 <ChevronRight size={13} aria-hidden="true" /></span>
        </button>
      ) : null}

      <StyleDescription lookMode={lookMode} presetId={presetId} reference={reference} />
      <CategoryBar category={category} onCategoryChange={onCategoryChange} />
      <div className="style-grid-wrap">
        <StyleGrid
          items={items}
          presetId={presetId}
          lookMode={lookMode}
          thumbnails={thumbnails}
          onSelectPreset={onSelectPreset}
        />
      </div>
      <div className="style-panel-foot">
        <StyleStrengthBlock
          lookMode={lookMode}
          presetId={presetId}
          styleStrength={styleStrength}
          onStyleStrengthChange={onStyleStrengthChange}
          reference={reference}
        />
      </div>
    </div>
  );
}