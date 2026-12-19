import { LoaderCircle } from 'lucide-react';

export function Spinner({ size = 18, className = '' }) {
  return <LoaderCircle size={size} className={`spin ${className}`} aria-hidden="true" />;
}

export function RangeSlider({
  value,
  min = 0,
  max = 100,
  step = 1,
  onChange,
  disabled = false,
  ariaLabel,
  testId,
  className = '',
}) {
  const safeValue = Math.min(max, Math.max(min, value));
  const pct = ((safeValue - min) / (max - min)) * 100;
  return (
    <input
      type="range"
      className={`range ${className}`}
      min={min}
      max={max}
      step={step}
      value={safeValue}
      disabled={disabled}
      aria-label={ariaLabel}
      data-testid={testId}
      onChange={(e) => onChange(Number(e.target.value))}
      style={{ '--pct': `${pct}%` }}
    />
  );
}

export function StrengthSlider({ label, value, onChange, disabled = false, caption = '', testId }) {
  return (
    <div className={`strength ${disabled ? 'is-disabled' : ''}`}>
      <div className="strength-head">
        <span className="strength-label">{label}</span>
        <span className="strength-value" data-testid={testId ? `${testId}-value` : undefined}>{disabled && value === 0 ? '—' : `${value}%`}</span>
      </div>
      <RangeSlider
        value={value}
        min={0}
        max={100}
        onChange={onChange}
        disabled={disabled}
        ariaLabel={label}
        testId={testId}
      />
      {caption ? <p className="strength-caption">{caption}</p> : null}
    </div>
  );
}