import { formatMoney } from '@lume/core';
import { Icon, Money, useQuickAdd, useSettings } from '@lume/ui';
import { useState } from 'react';
import { formatDate } from '../format';
import { Overlay } from './Overlay';
import { useToast } from './useToast';

export function QuickAdd({ open, onClose }: { open: boolean; onClose: () => void }) {
  const { t } = useSettings();
  return (
    <Overlay open={open} onClose={onClose} label={t('quickAdd.title')}>
      <QuickAddForm onClose={onClose} />
    </Overlay>
  );
}

function QuickAddForm({ onClose }: { onClose: () => void }) {
  const { t, settings } = useSettings();
  const quickAdd = useQuickAdd();
  const toast = useToast();
  const [showError, setShowError] = useState(false);
  const { preview } = quickAdd;

  async function save() {
    if (preview.state !== 'ready' || !quickAdd.account) {
      setShowError(true);
      return;
    }
    const amount = formatMoney(preview.amountCents, { locale: settings.locale });
    onClose();
    const description = await quickAdd.submit();
    toast({ message: t('quickAdd.added', { description: description || amount }) });
  }

  return (
    <form
      onSubmit={(event) => {
        event.preventDefault();
        void save();
      }}
    >
      <label className="visually-hidden" htmlFor="quick-add-input">
        {t('quickAdd.title')}
      </label>
      <input
        id="quick-add-input"
        className="overlay-input"
        autoFocus
        autoComplete="off"
        placeholder={t('quickAdd.placeholder')}
        value={quickAdd.text}
        onChange={(event) => {
          setShowError(false);
          quickAdd.setText(event.target.value);
        }}
      />
      <div className="overlay-body">
        {preview.state === 'ready' ? (
          <>
            <div className="quick-preview">
              <Money cents={preview.amountCents} signed />
              <strong>{preview.description || t('transactions.noDescription')}</strong>
            </div>
            <div className="quick-meta">
              <span>{t(preview.kind === 'income' ? 'kind.income' : 'kind.expense')}</span>
              <span>{formatDate(preview.occurredOn, settings.locale)}</span>
              <span>
                {preview.category?.name ?? t('category.none')}
                {preview.suggestedBy &&
                  ` (${t('quickAdd.suggested', { keyword: preview.suggestedBy })})`}
              </span>
              {quickAdd.account && <span>{quickAdd.account.name}</span>}
            </div>
            <div className="chips" role="group" aria-label={t('transactions.category')}>
              {quickAdd.categories.map((category) => (
                <button
                  key={category.id}
                  type="button"
                  className="chip"
                  aria-pressed={preview.category?.id === category.id}
                  onClick={() =>
                    quickAdd.chooseCategory(
                      preview.category?.id === category.id ? null : category.id,
                    )
                  }
                >
                  <span className="category-dot" style={{ background: category.color }} />
                  {category.name}
                </button>
              ))}
            </div>
            {quickAdd.accounts.length > 1 && (
              <div className="chips" role="group" aria-label={t('transactions.account')}>
                {quickAdd.accounts.map((account) => (
                  <button
                    key={account.id}
                    type="button"
                    className="chip"
                    aria-pressed={quickAdd.account?.id === account.id}
                    onClick={() => quickAdd.chooseAccount(account.id)}
                  >
                    <Icon name={account.kind} size={14} />
                    {account.name}
                  </button>
                ))}
              </div>
            )}
          </>
        ) : (
          <p className={showError || preview.state === 'invalid' ? 'error-text' : 'muted'}>
            {preview.state === 'invalid' || showError
              ? t('quickAdd.missingAmount')
              : t('quickAdd.hint')}
          </p>
        )}
        {!quickAdd.account && <p className="error-text">{t('quickAdd.noAccount')}</p>}
        <div className="overlay-footer">
          <span className="muted">
            <span className="kbd">Enter</span> {t('quickAdd.save')} <span className="kbd">Esc</span>{' '}
            {t('editor.close')}
          </span>
          <button
            className="button push"
            data-variant="primary"
            type="submit"
            disabled={preview.state !== 'ready' || !quickAdd.account}
          >
            {t('quickAdd.save')}
          </button>
        </div>
      </div>
    </form>
  );
}
