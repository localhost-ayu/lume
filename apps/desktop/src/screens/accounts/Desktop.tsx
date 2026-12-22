import { addDays, formatMoney, institutions, type DateRange } from '@lume/core';
import type { AccountKind } from '@lume/db';
import {
  Icon,
  Money,
  useAccountsOverview,
  useSettings,
  useStatementCoverage,
  type AccountView,
} from '@lume/ui';
import { History, Plus, Upload } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { formatDate, formatMonthName } from '../../format';
import { useToast } from '../../shell/useToast';
import { CardDetailsFields } from '../settings/CardDetailsFields';
import { BalanceTodayField } from '../settings/BalanceTodayField';
import { CardFaces } from './CardFaces';
import { CardInstallments } from './CardInstallments';
import { BalanceHistory } from './BalanceHistory';
import { YieldField } from './YieldField';
import { AccountCheck } from './AccountCheck';
import { AccountPillars } from './AccountPillars';

const kinds: AccountKind[] = ['checking', 'savings', 'credit_card', 'cash'];
const icons = ['checking', 'trending-up', 'credit_card', 'cash', 'bank', 'savings'] as const;

type Props = {
  onBack: () => void;
  onImport: (accountId: string) => void;
};

function Coverage({ accountId, onImport }: { accountId: string; onImport: () => void }) {
  const { t, settings } = useSettings();
  const locale = settings.locale;
  const coverage = useStatementCoverage(accountId);
  const range = ({ start, end }: DateRange) =>
    t('accounts.coverageRange', {
      start: formatDate(start, locale),
      end: formatDate(addDays(end, -1), locale),
    });

  return (
    <div className="account-coverage">
      <dl className="account-facts">
        <div>
          <dt className="muted">{t('accounts.coverage')}</dt>
          <dd>{coverage ? range(coverage) : t('accounts.coverageNone')}</dd>
        </div>
      </dl>
      {coverage && coverage.gaps.length > 0 && (
        <p className="account-coverage-gaps">
          {t('accounts.coverageGaps', { ranges: coverage.gaps.map(range).join(', ') })}
        </p>
      )}
      {coverage && (
        <>
          <button type="button" className="link-button" onClick={onImport}>
            <History size={14} aria-hidden="true" />
            {t('accounts.importEarlier')}
          </button>
          <p className="muted account-coverage-hint">{t('accounts.importEarlierHint')}</p>
        </>
      )}
    </div>
  );
}

function NameField({ view, onRename }: { view: AccountView; onRename: (name: string) => void }) {
  const { t } = useSettings();
  const [name, setName] = useState(view.account.name);
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (view.account.name === t('accounts.newName')) {
      inputRef.current?.select();
    }
  }, [t, view.account.name]);

  const save = () => {
    if (name.trim() && name.trim() !== view.account.name) {
      onRename(name);
    } else {
      setName(view.account.name);
    }
  };

  return (
    <input
      ref={inputRef}
      className="account-name-input"
      aria-label={t('accounts.name')}
      value={name}
      onChange={(event) => setName(event.target.value)}
      onBlur={save}
      onKeyDown={(event) => {
        if (event.key === 'Enter') {
          event.currentTarget.blur();
        }
      }}
    />
  );
}

function BankField({
  view,
  onChange,
}: {
  view: AccountView;
  onChange: (bank: string | null) => void;
}) {
  const { t } = useSettings();
  const [bank, setBank] = useState(view.account.institution ?? '');

  return (
    <label className="account-field">
      <span className="muted">{t('account.institution')}</span>
      <input
        className="input"
        list="account-banks"
        placeholder={t('account.institutionPlaceholder')}
        value={bank}
        onChange={(event) => setBank(event.target.value)}
        onBlur={() => {
          if (bank.trim() !== (view.account.institution ?? '')) {
            onChange(bank.trim() || null);
          }
        }}
      />
      <datalist id="account-banks">
        {institutions.map((name) => (
          <option key={name} value={name} />
        ))}
      </datalist>
    </label>
  );
}

export function AccountsDesktop({ onBack, onImport }: Props) {
  const { t, settings } = useSettings();
  const toast = useToast();
  const overview = useAccountsOverview();
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const locale = settings.locale;
  const selected =
    overview.active.find((view) => view.account.id === selectedId) ?? overview.active[0] ?? null;
  const included = overview.active.filter((view) => view.account.includeInTotal);
  const outside = overview.active.filter((view) => !view.account.includeInTotal);
  const monthName = formatMonthName(overview.range.start, locale);

  async function addAccount() {
    const id = await overview.create(t('accounts.newName'));
    setSelectedId(id);
  }

  async function archive(view: AccountView) {
    await overview.setArchived(view.account.id, true);
    setSelectedId(overview.active.find((other) => other !== view)?.account.id ?? null);
    toast({
      message: t('accounts.archivedToast', { name: view.account.name }),
      action: {
        label: t('toast.undo'),
        run: async () => {
          await overview.setArchived(view.account.id, false);
          setSelectedId(view.account.id);
        },
      },
    });
  }

  function lastImport(view: AccountView): string {
    if (view.activity.lastImportFile && view.activity.lastImportAt) {
      return `${view.activity.lastImportFile} · ${formatDate(view.activity.lastImportAt.slice(0, 10), locale)}`;
    }
    return view.activity.monthCount > 0 ? t('accounts.manualOnly') : t('accounts.noImport');
  }

  const totalNote = [
    t('accounts.summed', { count: included.length }),
    outside.length > 0
      ? t('accounts.outside', { names: outside.map((view) => view.account.name).join(', ') })
      : null,
    overview.active.some((view) => view.statement) ? t('accounts.cardNegative') : null,
  ]
    .filter(Boolean)
    .join(' · ');

  return (
    <div className="page accounts-screen">
      <header className="screen-hero accounts-hero">
        <div>
          <p className="crumbs muted">
            <button className="link-button" type="button" onClick={onBack}>
              {t('nav.settings')}
            </button>{' '}
            / {t('settings.accounts')}
          </p>
          <h1 className="screen-heading">{t('accounts.heading')}</h1>
        </div>
        <button className="button" data-variant="primary" type="button" onClick={addAccount}>
          <Plus size={16} aria-hidden="true" />
          {t('accounts.add')}
        </button>
      </header>

      {overview.error ? (
        <p className="muted">{t('accounts.error')}</p>
      ) : (
        <div className="accounts-layout">
          <section className="accounts-balances" aria-label={t('accounts.balances')}>
            <div>
              <p className="muted accounts-kicker">{t('accounts.total')}</p>
              <p className="accounts-total money">{formatMoney(overview.totalCents, { locale })}</p>
              <p className="muted accounts-note">{totalNote}</p>
            </div>
            <AccountPillars
              views={overview.active}
              selectedId={selected?.account.id ?? null}
              onPick={setSelectedId}
            />
            <CardFaces
              views={overview.active}
              selectedId={selected?.account.id ?? null}
              onPick={setSelectedId}
            />
            {overview.archived.length > 0 && (
              <div className="accounts-archived">
                <span className="muted">{t('accounts.archived')}</span>
                {overview.archived.map((view) => (
                  <span key={view.account.id} className="accounts-archived-chip">
                    {view.account.name}
                    <button
                      type="button"
                      className="button"
                      data-variant="ghost-border"
                      onClick={() => {
                        void overview.setArchived(view.account.id, false);
                        setSelectedId(view.account.id);
                      }}
                    >
                      {t('accounts.restore')}
                    </button>
                  </span>
                ))}
                <span className="muted accounts-archived-hint">{t('accounts.archivedHint')}</span>
              </div>
            )}
          </section>

          {selected && (
            <aside
              key={selected.account.id}
              className="account-editor rise"
              aria-label={t('accounts.editor')}
              style={{ borderColor: `color-mix(in srgb, ${selected.color} 40%, transparent)` }}
            >
              <div className="account-editor-head">
                <span className="account-tile" style={{ background: selected.color }}>
                  <Icon name={selected.account.icon ?? selected.account.kind} size={24} />
                </span>
                <NameField
                  view={selected}
                  onRename={(name) => void overview.update(selected.account.id, { name })}
                />
              </div>

              <div className="account-field">
                <span className="muted">{t('accounts.kind')}</span>
                <div className="segmented" role="radiogroup" aria-label={t('accounts.kind')}>
                  {kinds.map((kind) => (
                    <button
                      key={kind}
                      type="button"
                      role="radio"
                      aria-checked={selected.account.kind === kind}
                      onClick={() => void overview.update(selected.account.id, { kind })}
                    >
                      {t(`accounts.kind.${kind}`)}
                    </button>
                  ))}
                </div>
              </div>

              <BankField
                view={selected}
                onChange={(institution) =>
                  void overview.update(selected.account.id, { institution })
                }
              />

              <div className="account-pickers">
                <div className="account-field">
                  <span className="muted">{t('accounts.color')}</span>
                  <div className="swatches" role="radiogroup" aria-label={t('accounts.color')}>
                    {overview.palette.map((color, index) => (
                      <button
                        key={color + index}
                        type="button"
                        role="radio"
                        className="swatch"
                        aria-checked={selected.colorIndex === index}
                        aria-label={t('accounts.colorOption', { number: index + 1 })}
                        style={{ background: color }}
                        onClick={() =>
                          void overview.update(selected.account.id, { color: String(index) })
                        }
                      />
                    ))}
                  </div>
                </div>
                <div className="account-field">
                  <span className="muted">{t('accounts.icon')}</span>
                  <div className="icon-options" role="radiogroup" aria-label={t('accounts.icon')}>
                    {icons.map((icon) => {
                      const current = (selected.account.icon ?? selected.account.kind) === icon;
                      return (
                        <button
                          key={icon}
                          type="button"
                          role="radio"
                          aria-checked={current}
                          aria-label={t(`accounts.iconName.${icon}`)}
                          style={current ? { background: selected.color } : undefined}
                          onClick={() => void overview.update(selected.account.id, { icon })}
                        >
                          <Icon name={icon} />
                        </button>
                      );
                    })}
                  </div>
                </div>
              </div>

              {selected.account.kind === 'credit_card' ? (
                <>
                  {selected.statement && (
                    <div className="account-card-facts">
                      <div data-tone="accent">
                        <p className="muted">{t('card.openStatement')}</p>
                        <Money cents={selected.statement.totalCents} />
                      </div>
                      <div>
                        <p className="muted">{t('accounts.cycle')}</p>
                        <p>
                          {t('accounts.cycleDays', {
                            closing: selected.account.closingDay ?? '',
                            due: selected.account.dueDay ?? '',
                          })}
                        </p>
                      </div>
                    </div>
                  )}
                  <CardInstallments account={selected.account} />
                  <CardDetailsFields account={selected.account} />
                </>
              ) : (
                <>
                  <BalanceTodayField key={selected.account.id} account={selected.account} />
                  <YieldField key={`yield:${selected.account.id}`} account={selected.account} />
                </>
              )}

              <div className="account-switch">
                <span>
                  <span>{t('accounts.includeInTotal')}</span>
                  <span className="muted">
                    {t(
                      selected.account.includeInTotal
                        ? 'accounts.includeHint'
                        : 'accounts.excludeHint',
                    )}
                  </span>
                </span>
                <label className="switch">
                  <input
                    type="checkbox"
                    aria-label={t('accounts.includeInTotal')}
                    checked={selected.account.includeInTotal}
                    onChange={(event) =>
                      void overview.update(selected.account.id, {
                        includeInTotal: event.target.checked,
                      })
                    }
                  />
                </label>
              </div>

              <dl className="account-facts">
                <div>
                  <dt className="muted">{t('accounts.balance')}</dt>
                  <dd>
                    <Money cents={selected.balanceCents} />
                  </dd>
                </div>
                <div>
                  <dt className="muted">{t('accounts.lastImport')}</dt>
                  <dd>{lastImport(selected)}</dd>
                </div>
                <div>
                  <dt className="muted">{t('accounts.monthCount', { month: monthName })}</dt>
                  <dd className="money">{selected.activity.monthCount}</dd>
                </div>
              </dl>

              <Coverage
                accountId={selected.account.id}
                onImport={() => onImport(selected.account.id)}
              />

              <BalanceHistory account={selected.account} />

              <AccountCheck
                key={selected.account.id}
                account={selected.account}
                otherAccounts={overview.active
                  .map((view) => view.account)
                  .filter((account) => account.id !== selected.account.id)}
                onImport={onImport}
              />

              <div className="account-editor-actions">
                <button
                  type="button"
                  className="link-button"
                  onClick={() => onImport(selected.account.id)}
                >
                  <Upload size={14} aria-hidden="true" />
                  {t('accounts.importHere')}
                </button>
                <button
                  type="button"
                  className="button"
                  data-variant="ghost-border"
                  disabled={overview.active.length < 2}
                  title={overview.active.length < 2 ? t('accounts.lastOne') : undefined}
                  onClick={() => void archive(selected)}
                >
                  {t('settings.archive')}
                </button>
              </div>
            </aside>
          )}
        </div>
      )}
    </div>
  );
}
