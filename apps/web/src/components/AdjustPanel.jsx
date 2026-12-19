import { RotateCcw } from 'lucide-react';
import { MANUAL_SLIDERS, isManualNeutral } from '@lumitone/core';
import { RangeSlider } from './controls.jsx';

const LABELS = Object.fromEntries(MANUAL_SLIDERS.map((s) => [s.key, s.label]));
const NON_NEGATIVE = new Set(['sharpen', 'grain', 'fade']);

const GROUPS = [
  { id: 'light', title: '光效', subtitle: 'Light', keys: ['exposure', 'contrast', 'highlights', 'shadows'] },
  { id: 'color', title: '色彩', subtitle: 'Color', keys: ['temp', 'tint', 'saturation', 'vibrance'] },
  { id: 'texture', title: '质感', subtitle: 'Texture', keys: ['fade', 'clarity', 'sharpen', 'grain', 'vignette'] },
];

function displayValue(key, value) {
  if (NON_NEGATIVE.has(key)) return `${value > 0 ? '+' : ''}${value}`;
  if (value > 0) return `+${value}`;
  return `${value}`;
}

export default function AdjustPanel({ manual, onChange, onReset }) {
  const dirty = !isManualNeutral(manual);

  return (
    <div className="adjust-panel">
      <div className="inspector-head">
        <div>
          <h3>手动精修</h3>
          <p>叠加在当前风格或参考图之上，双击名称可单独归零</p>
        </div>
        <button
          type="button"
          className="btn btn-ghost btn-xs"
          onClick={onReset}
          disabled={!dirty}
          data-testid="reset-manual"
        >
          <RotateCcw size={13} aria-hidden="true" />
          复位
        </button>
      </div>

      {GROUPS.map((group) => (
        <section className="adjust-group" key={group.id}>
          <div className="adjust-group-head">
            <span className="adjust-group-title">{group.title}</span>
            <span className="adjust-group-sub">{group.subtitle}</span>
            <span className="adjust-group-line" aria-hidden="true" />
          </div>
          <div className="adjust-grid">
            {group.keys.map((key) => {
              const value = Number(manual[key]) || 0;
              const min = NON_NEGATIVE.has(key) ? 0 : -100;
              const label = LABELS[key] || key;
              return (
                <div className={`slider-card ${value !== 0 ? 'is-changed' : ''}`} key={key}>
                  <div className="slider-card-head">
                    <label htmlFor={`manual-${key}`} onDoubleClick={() => onChange(key, 0)} title="双击归零">
                      {label}
                    </label>
                    <span className="slider-value" data-testid={`manual-${key}-value`}>{displayValue(key, value)}</span>
                  </div>
                  <RangeSlider
                    value={value}
                    min={min}
                    max={100}
                    onChange={(v) => onChange(key, v)}
                    ariaLabel={label}
                    testId={`manual-${key}`}
                  />
                </div>
              );
            })}
          </div>
        </section>
      ))}

      <div className="adjust-tip">
        小提示：想要更有层次的明暗，可以试试「阴影 +15 / 高光 -15」；想要电影感，可以降低一点色温并提高对比度。
      </div>
    </div>
  );
}