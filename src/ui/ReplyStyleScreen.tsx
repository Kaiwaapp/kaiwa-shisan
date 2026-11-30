import { useState } from 'react';
import { loadReplyStyle, parseReplyStyle, REPLY_STYLE_KEY, STYLE_EXAMPLE_LENGTH, STYLE_EXAMPLES_LIMIT, STYLE_NOTES_LENGTH } from '../core/replyStyle';
import { t } from '../i18n';
import { Header } from './components';
import { useDiscardGuard } from './discard';
import { back } from './hooks';
import { toast, toastError } from './interact';

export function ReplyStyleScreen() {
  const [initial, setInitial] = useState(loadReplyStyle);
  const [style, setStyle] = useState(initial);
  const dirty = JSON.stringify(parseReplyStyle(style)) !== JSON.stringify(initial);
  const save = () => {
    try {
      const next = parseReplyStyle(style);
      if (!next) return false;
      localStorage.setItem(REPLY_STYLE_KEY, JSON.stringify(next));
      setInitial(next);
      setStyle(next);
      toast(t('保存しました'));
      return true;
    } catch {
      toastError(t('保存できませんでした。もう一度押してください'));
      return false;
    }
  };
  const { guard, sheet } = useDiscardGuard(dirty, save);

  return <div className="screen reply-style">
    <Header title={t('自分の文体')} left={<button className="link" onClick={() => guard(() => back('/settings'))}>{t('‹ 戻る')}</button>} />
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
          {style.examples.length < STYLE_EXAMPLES_LIMIT && <button className="btn small" type="button"
            onClick={() => setStyle({ ...style, examples: [...style.examples, ''] })}>{t('例文を追加')}</button>}
        </div>
        <label className="field">
          {t('書き方のこだわり')}
          <textarea className="textarea" rows={3} value={style.notes} maxLength={STYLE_NOTES_LENGTH}
            placeholder={t('例：短めで、絵文字は控えめに')}
            onChange={(e) => setStyle({ ...style, notes: e.target.value })} />
        </label>
        <p className="muted small">{t('例文やこだわりは端末に保存され、設定のバックアップにも含まれます。オンにして外部APIで返信を作ると、文体の見本もClaudeに送ります。')}</p>
        <button className="btn primary" type="button" disabled={!dirty} onClick={save}>{t('保存')}</button>
      </section>
    </div>
    {sheet}
  </div>;
}
