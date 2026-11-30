import { useId, useState } from 'react';
import { normalize } from '../core/search';
import { t } from '../i18n';

export function ChoiceField<T extends string>({ label, value, options, onChange, disabled }: {
  label: string;
  value: T;
  options: { value: T; label: string }[];
  onChange: (value: T) => void;
  disabled?: boolean;
}) {
  const id = useId();
  const [query, setQuery] = useState('');
  if (options.length <= 5) {
    return (
      <fieldset className="choice-field" disabled={disabled}>
        <legend>{label}</legend>
        <div className="choice-options">
          {options.map((option) => (
            <label key={option.value} className="choice-option">
              <input type="radio" name={id} value={option.value} checked={option.value === value} onChange={() => onChange(option.value)} />
              <span>{option.label}</span>
            </label>
          ))}
        </div>
      </fieldset>
    );
  }
  const searchable = options.length >= 20;
  const term = searchable ? normalize(query.trim()) : '';
  const matches = options.filter((option) => !term || normalize(option.label).includes(term));
  // 絞り込んでも、選択中の項目はリストに残す。
  const selected = options.find((option) => option.value === value);
  const visible = selected && !matches.includes(selected) ? [selected, ...matches] : matches;

  return (
    <div className="choice-field">
      <label htmlFor={id}>{label}</label>
      {searchable && <input type="search" className="choice-search" value={query} disabled={disabled}
        onChange={(event) => setQuery(event.target.value)} aria-label={t('選択肢を検索')} placeholder={t('選択肢を検索')} />}
      <select id={id} className="select block" value={value} disabled={disabled} onChange={(event) => onChange(event.target.value as T)}>
        {visible.map((option) => <option key={option.value} value={option.value}>{option.label}</option>)}
      </select>
      {term && matches.length === 0 && <p className="muted small" role="status">{t('該当なし')}</p>}
    </div>
  );
}
