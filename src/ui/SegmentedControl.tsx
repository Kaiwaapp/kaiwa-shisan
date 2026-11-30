import type { ReactNode } from 'react';

export function SegmentedControl<T extends string>({ label, value, items, onChange, wide = false, disabled = false }: {
  label: string;
  value: T;
  items: { value: T; label: ReactNode }[];
  onChange: (value: T) => void;
  wide?: boolean;
  disabled?: boolean;
}) {
  return (
    <div className={wide ? 'seg seg-wide' : 'seg'} role="group" aria-label={label}>
      {items.map((item) => (
        <button key={item.value} type="button" disabled={disabled} aria-pressed={item.value === value} onClick={() => onChange(item.value)}>
          {item.label}
        </button>
      ))}
    </div>
  );
}
