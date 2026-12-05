import { formatMoney } from '@lume/core';
import { Money, useQuickAdd, useSettings, type QuickAddPreview } from '@lume/ui';
import { Plus } from 'lucide-react';
import { useRef, useState, type SyntheticEvent } from 'react';
import { formatDate } from '../format';
import { Overlay } from './Overlay';
import { useToast } from './useToast';

const examples = [
  '32,90 ifood',
  'uber 18,40 ontem',
  '+250 reembolso ana',
  '89,90 farmácia #saude',
  '45 bazar da esquina',
];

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
  const [picking, setPicking] = useState(false);
  const highlightRef = useRef<HTMLDivElement>(null);
  const syncScroll = (event: SyntheticEvent<HTMLInputElement>) => {
    if (highlightRef.current) {
      highlightRef.current.scrollLeft = event.currentTarget.scrollLeft;
    }
  };
  const { preview, account } = quickAdd;
  const locale = settings.locale;
  const ready = preview.state === 'ready';

  async function save(close: boolean) {
    if (!ready || !account) {
      return;
    }
    const item = await quickAdd.submit();
    setPicking(false);
    if (close && item) {
      onClose();
      toast({
        message: t('quickAdd.added', {
          description: item.description || formatMoney(item.amountCents, { locale }),
        }),
        action: { label: t('toast.undo'), run: () => quickAdd.undo(item.id) },
      });
    }
  }

  function reasonText(state: Extract<QuickAddPreview, { state: 'ready' }>): string {
    const reason = state.reason;
    if (reason === 'yours') {
      return t('review.why.yours');
    }
    if (!reason) {
      return t('quickAdd.why.none');
    }
    return t(`review.source.${reason.source}`, { detail: reason.detail });
  }

  function cycleAccount() {
    const list = quickAdd.accounts;
    if (list.length < 2) {
      return;
    }
    const index = list.findIndex((candidate) => candidate.id === account?.id);
    quickAdd.chooseAccount(list[(index + 1) % list.length]?.id ?? null);
  }

  const addedOut = quickAdd.added
    .filter((item) => item.amountCents < 0)
    .reduce((sum, item) => sum + item.amountCents, 0);

  return (
    <div className="quick-add" data-kind={ready ? preview.kind : 'none'}>
      <form
        className="quick-panel"
        onSubmit={(event) => {
          event.preventDefault();
          void save(false);
        }}
      >
        <div className="quick-input-row">
          <Plus size={22} strokeWidth={2.2} aria-hidden="true" />
          <div className="quick-input-wrap">
            <div className="quick-highlight" aria-hidden="true" ref={highlightRef}>
              {quickAdd.tokens.map((token, index) => (
                <span key={index} data-kind={token.kind}>
                  {token.text}
                </span>
              ))}
            </div>
            <input
              id="quick-add-input"
              className="quick-input"
              autoFocus
              autoComplete="off"
              spellCheck={false}
              aria-label={t('quickAdd.label')}
              aria-describedby="quick-preview"
              placeholder={t('quickAdd.placeholder')}
              value={quickAdd.text}
              onChange={(event) => quickAdd.setText(event.target.value)}
              onScroll={syncScroll}
              onKeyUp={syncScroll}
              onSelect={syncScroll}
              onKeyDown={(event) => {
                if (event.key === 'Enter' && (event.ctrlKey || event.metaKey)) {
                  event.preventDefault();
                  void save(true);
                } else if (event.key === 'ArrowUp' && quickAdd.repeatLast()) {
                  event.preventDefault();
                }
              }}
            />
          </div>
          <span className="kbd">Esc</span>
        </div>

        <div id="quick-preview" className="quick-body" aria-live="polite">
          {preview.state === 'empty' ? (
            <div className="quick-empty">
              <p className="muted">{t('quickAdd.hint')}</p>
              <div className="quick-examples">
                {examples.map((example) => (
                  <button
                    key={example}
                    type="button"
                    className="quick-example"
                    onClick={() => quickAdd.setText(example)}
                  >
                    {example}
                  </button>
                ))}
              </div>
            </div>
          ) : (
            <>
              <div className="quick-headline">
                <div>
                  <p className="quick-kind">
                    {preview.state === 'ready'
                      ? t(
                          preview.kind === 'income'
                            ? 'quickAdd.kind.income'
                            : 'quickAdd.kind.expense',
                        )
                      : t('quickAdd.kind.missing')}
                  </p>
                  {preview.state === 'ready' ? (
                    <Money
                      className="quick-amount"
                      cents={Math.abs(preview.amountCents)}
                      signed={preview.kind === 'income'}
                    />
                  ) : (
                    <span className="quick-amount">—</span>
                  )}
                </div>
                <p className="quick-description">
                  {preview.state === 'ready'
                    ? preview.description || t('transactions.noDescription')
                    : t('quickAdd.missingAmount')}
                </p>
              </div>
              {preview.state === 'ready' && (
                <div className="quick-fields">
                  <button
                    type="button"
                    className="quick-field"
                    data-field="category"
                    aria-expanded={picking}
                    onClick={() => setPicking(!picking)}
                  >
                    <span className="quick-field-label">{t('quickAdd.field.category')}</span>
                    <span className="quick-field-value">
                      <span
                        className="category-dot"
                        style={{ background: preview.category?.color ?? 'var(--color-warning)' }}
                      />
                      {preview.category?.name ?? t('category.none')}
                    </span>
                    <span className="quick-field-why" data-missing={!preview.category || undefined}>
                      {reasonText(preview)}
                    </span>
                  </button>
                  <button
                    type="button"
                    className="quick-field"
                    data-field="account"
                    disabled={quickAdd.accounts.length < 2}
                    onClick={cycleAccount}
                  >
                    <span className="quick-field-label">{t('quickAdd.field.account')}</span>
                    <span className="quick-field-value">{account?.name ?? '—'}</span>
                    <span className="quick-field-why">
                      {t(`quickAdd.why.${quickAdd.accountSource}`)}
                    </span>
                  </button>
                  <div className="quick-field" data-field="date">
                    <span className="quick-field-label">{t('quickAdd.field.date')}</span>
                    <span className="quick-field-value">
                      {formatDate(preview.occurredOn, locale)}
                    </span>
                    <span className="quick-field-why">
                      {t(preview.dateWritten ? 'quickAdd.why.written' : 'quickAdd.why.today')}
                    </span>
                  </div>
                  <div className="quick-field" data-field="tags">
                    <span className="quick-field-label">{t('quickAdd.field.tags')}</span>
                    <span className="quick-field-value">
                      {preview.tags.length > 0
                        ? preview.tags.map((tag) => `#${tag}`).join(' ')
                        : t('quickAdd.noTags')}
                    </span>
                    <span className="quick-field-why">
                      {t(preview.tags.length > 0 ? 'quickAdd.why.written' : 'quickAdd.why.tagHint')}
                    </span>
                  </div>
                </div>
              )}
              {preview.state === 'ready' && picking && (
                <div
                  className="chips quick-categories"
                  role="group"
                  aria-label={t('transactions.category')}
                >
                  {quickAdd.categories.map((category) => (
                    <button
                      key={category.id}
                      type="button"
                      className="chip"
                      aria-pressed={preview.category?.id === category.id}
                      onClick={() => {
                        quickAdd.chooseCategory(
                          preview.category?.id === category.id ? null : category.id,
                        );
                        setPicking(false);
                        document.getElementById('quick-add-input')?.focus();
                      }}
                    >
                      <span className="category-dot" style={{ background: category.color }} />
                      {category.name}
                    </button>
                  ))}
                </div>
              )}
              {quickAdd.learn && (
                <div className="quick-learn">
                  <span>
                    {quickAdd.learn.replaced
                      ? t('quickAdd.learn.replaced', {
                          description: quickAdd.learn.description,
                          from: quickAdd.learn.replaced.name,
                          category: quickAdd.learn.category.name,
                        })
                      : t('quickAdd.learn.fresh', {
                          description: quickAdd.learn.description,
                          category: quickAdd.learn.category.name,
                        })}
                  </span>
                  <button
                    className="button"
                    data-variant="primary"
                    type="button"
                    onClick={() => void quickAdd.remember()}
                  >
                    {t('quickAdd.learn.yes')}
                  </button>
                  <button className="button" type="button" onClick={quickAdd.skipLearn}>
                    {t('quickAdd.learn.once')}
                  </button>
                </div>
              )}
            </>
          )}
          {!account && <p className="error-text">{t('quickAdd.noAccount')}</p>}
        </div>

        <div className="quick-keys muted">
          <span>
            <span className="kbd">Enter</span> {t('quickAdd.keys.save')}
          </span>
          <span>
            <span className="kbd">Ctrl+Enter</span> {t('quickAdd.keys.close')}
          </span>
          <span>
            <span className="kbd">↑</span> {t('quickAdd.keys.repeat')}
          </span>
          <span>{t('quickAdd.keys.click')}</span>
        </div>
      </form>

      {quickAdd.added.length > 0 && (
        <section className="quick-added" aria-label={t('quickAdd.addedTitle')}>
          <p className="quick-added-head">
            <span>{t('quickAdd.addedTitle')}</span>
            <span className="money">
              {quickAdd.added.length === 1
                ? t('quickAdd.addedOne')
                : t('quickAdd.addedCount', { count: quickAdd.added.length })}{' '}
              · {formatMoney(addedOut, { locale })}
            </span>
          </p>
          {quickAdd.added.map((item) => (
            <div key={item.id} className="quick-added-item">
              <span
                className="category-dot"
                style={{ background: item.category?.color ?? 'var(--color-text-muted)' }}
              />
              <span className="quick-added-text">
                <span>{item.description || t('transactions.noDescription')}</span>
                <span className="muted">
                  {[
                    item.category?.name ?? t('category.none'),
                    item.accountName,
                    formatDate(item.occurredOn, locale),
                  ].join(' · ')}
                </span>
              </span>
              <Money cents={item.amountCents} signed />
              <button
                className="link-button"
                type="button"
                onClick={() => void quickAdd.undo(item.id)}
              >
                {t('toast.undo')}
              </button>
            </div>
          ))}
        </section>
      )}
    </div>
  );
}
