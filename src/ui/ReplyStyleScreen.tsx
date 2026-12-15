import { useDeferredValue, useMemo, useState } from 'react';
import { loadReplyStyle, parseReplyStyle, REPLY_STYLE_KEY, STYLE_EXAMPLE_LENGTH, STYLE_EXAMPLES_LIMIT, STYLE_NOTES_LENGTH } from '../core/replyStyle';
import { searchEntries } from '../core/search';
import { t } from '../i18n';
import { Header, SearchBox } from './components';
import { useDiscardGuard } from './discard';
import { back, useData } from './hooks';
import { toast, toastError } from './interact';

export function ReplyStyleScreen({ onClose }: { onClose?: () => void } = {}) {
  const [initial, setInitial] = useState(loadReplyStyle);
  const [style, setStyle] = useState(initial);
  const data = useData();
  const [picking, setPicking] = useState(false);
  const [q, setQ] = useState('');
  const query = useDeferredValue(q);
  const entries = useMemo(() => picking ? searchEntries(data, query).filter((entry) => entry.text.trim()) : [], [data, picking, query]);
  const [limit, setLimit] = useState(6);
  const hasSpace = style.examples.length < STYLE_EXAMPLES_LIMIT || style.examples.some((text) => !text.trim());
  const addFromTopic = (example: string) => {
    setStyle((draft) => {
      if (!example || draft.examples.some((value) => value.trim() === example)) return draft;
      const blank = draft.examples.findIndex((value) => !value.trim());
      if (blank >= 0) return { ...draft, examples: draft.examples.map((value, i) => i === blank ? example : value) };
      return draft.examples.length < STYLE_EXAMPLES_LIMIT ? { ...draft, examples: [...draft.examples, example] } : draft;
    });
  };
  const dirty = JSON.stringify(parseReplyStyle(style)) !== JSON.stringify(initial);
  const save = () => {
    try {
      const next = parseReplyStyle(style);
      if (!next) return false;
      localStorage.setItem(REPLY_STYLE_KEY, JSON.stringify(next));
      setInitial(next);
      setStyle(next);
      setPicking(false);
      toast(t('保存しました'));
      return true;
    } catch {
      toastError(t('保存できませんでした。もう一度押してください'));
      return false;
    }
  };
  const { guard, sheet } = useDiscardGuard(dirty, save);

  return <div className={onClose ? 'reply-style' : 'screen reply-style'}>
    {onClose
      ? <div className="inline-style-heading">
        <strong>{t('自分の文体')}</strong>
        <button className="link small-link" type="button" onClick={() => guard(onClose)}>{t('閉じる')}</button>
      </div>
      : <Header title={t('自分の文体')} left={<button className="link" onClick={() => guard(() => back('/settings'))}>{t('‹ 戻る')}</button>} />}
    <div className="form">
      <section className="panel form">
        <label className="toggle">
          <input type="checkbox" checked={style.enabled} onChange={(e) => setStyle({ ...style, enabled: e.target.checked })} />
          <span>{t('返信案に自分の文体を反映する')}</span>
        </label>
        <div className="form">
          {style.examples.map((text, i) => <div className="form" key={i}>
            <label className="field">
              {t('普段の返事の例 {n}', { n: i + 1 })}
              <textarea className="textarea" rows={2} value={text} maxLength={STYLE_EXAMPLE_LENGTH}
                onChange={(e) => setStyle({ ...style, examples: style.examples.map((example, j) => j === i ? e.target.value : example) })} />
            </label>
            <button className="link small-link" type="button" onClick={() => setStyle({ ...style, examples: style.examples.filter((_, j) => j !== i) })}>
              {t('この例文を外す')}
            </button>
          </div>)}
          <div className="reply-style-actions">
            {style.examples.length < STYLE_EXAMPLES_LIMIT && <button className="btn small" type="button"
              onClick={() => setStyle({ ...style, examples: [...style.examples, ''] })}>{t('例文を追加')}</button>}
            <button className="btn small" type="button" aria-expanded={picking} onClick={() => setPicking(!picking)}>
              {picking ? t('話題一覧を閉じる') : t('話題から取り込む')}
            </button>
          </div>
          {picking && <div className="form">
            <SearchBox value={q} onChange={(text) => { setQ(text); setLimit(6); }} placeholder={t('保存済みの話題を検索')} />
            <p className="muted small">
              {hasSpace ? t('本文の先頭{n}文字を例文に追加します。追加後に編集できます。', { n: STYLE_EXAMPLE_LENGTH })
                : t('例文は{n}件までです。追加するには、今ある例文を外してください。', { n: STYLE_EXAMPLES_LIMIT })}
            </p>
            {entries.length ? <ul className="rows reply-style-topics">
              {entries.slice(0, limit).map((entry) => {
                const text = entry.text.trim().slice(0, STYLE_EXAMPLE_LENGTH).trim();
                const added = style.examples.some((example) => example.trim() === text);
                return <li key={entry.id}>
                  <div><strong>{entry.title?.trim() || t('本文')}</strong><span className="muted small">{text}</span></div>
                  <button className="btn small" type="button" disabled={added || !hasSpace}
                    onClick={() => addFromTopic(text)}>{added ? t('追加済み') : t('例文に追加')}</button>
                </li>;
              })}
            </ul> : <p className="muted small">{t('該当する話題がありません。')}</p>}
            {limit < entries.length && <button className="link small-link" type="button" onClick={() => setLimit(limit + 6)}>
              {t('さらに表示（残り{n}件）', { n: entries.length - limit })}
            </button>}
          </div>}
        </div>
        <label className="field">
          {t('書き方のこだわり')}
          <textarea className="textarea" rows={3} value={style.notes} maxLength={STYLE_NOTES_LENGTH}
            placeholder={t('例：短めで、絵文字は控えめに')}
            onChange={(e) => setStyle({ ...style, notes: e.target.value })} />
        </label>
        <p className="muted small">{t('例文やこだわりは端末に保存され、設定のバックアップにも含まれます。オンにして外部APIで返信を作ると、文体の見本も選択した提供元に送ります。')}</p>
        <button className="btn primary" type="button" disabled={!dirty} onClick={save}>{t('保存')}</button>
      </section>
    </div>
    {sheet}
  </div>;
}
