import {
  findYieldProduct,
  formatMoney,
  isValidCdiPercent,
  toIsoDate,
  yieldProducts,
} from '@lume/core';
import type { Account } from '@lume/db';
import { cdiInUse, useSettings, useStore, useYieldEstimates } from '@lume/ui';
import { useState } from 'react';
import { formatDate } from '../../format';

function parsePercent(text: string): number | null {
  const value = Number(text.replace('%', '').replace(',', '.').trim());
  return text.trim() && Number.isFinite(value) ? value : null;
}

function formatPercent(value: number, locale: string): string {
  return new Intl.NumberFormat(locale, { maximumFractionDigits: 2 }).format(value);
}

export function YieldField({ account }: { account: Account }) {
  const { t, settings, update } = useSettings();
  const store = useStore();
  const locale = settings.locale;
  const today = toIsoDate(new Date());
  const { data: estimates } = useYieldEstimates(today);
  const cdi = cdiInUse(settings);
  const [percent, setPercent] = useState<string | null>(null);
  const [editingCdi, setEditingCdi] = useState<string | null>(null);
  const product = findYieldProduct(account.yieldProduct);
  const choice = product?.id ?? (account.yieldCdiPercent ? 'other' : 'none');
  const estimate = estimates?.get(account.id) ?? null;

  function choose(value: string) {
    const picked = findYieldProduct(value);
    setPercent(null);
    void store.accounts.update(account.id, {
      yieldProduct: picked?.id ?? null,
      yieldCdiPercent: picked
        ? picked.cdiPercent
        : value === 'other'
          ? (account.yieldCdiPercent ?? 100)
          : null,
    });
  }

  function savePercent() {
    if (percent === null) {
      return;
    }
    const value = parsePercent(percent);
    setPercent(null);
    if (value !== null && value > 0 && value !== account.yieldCdiPercent) {
      void store.accounts.update(account.id, { yieldCdiPercent: value });
    }
  }

  function saveCdi() {
    if (editingCdi === null) {
      return;
    }
    const value = parsePercent(editingCdi);
    setEditingCdi(null);
    if (value !== null && isValidCdiPercent(value)) {
      void update('cdi', { annualPercent: value, asOf: today });
    }
  }

  return (
    <div className="yield-field">
      <div className="yield-field-row">
        <label className="field">
          <span>{t('yield.label')}</span>
          <select
            className="select"
            value={choice}
            onChange={(event) => choose(event.target.value)}
          >
            <option value="none">{t('yield.none')}</option>
            {yieldProducts.map((item) => (
              <option key={item.id} value={item.id}>
                {t(`yield.product.${item.id}`)}
              </option>
            ))}
            <option value="other">{t('yield.other')}</option>
          </select>
        </label>
        {choice !== 'none' && (
          <label className="field">
            <span>{t('yield.percent')}</span>
            <input
              className="input money"
              inputMode="decimal"
              value={percent ?? formatPercent(account.yieldCdiPercent ?? 0, locale)}
              onChange={(event) => setPercent(event.target.value)}
              onBlur={savePercent}
            />
          </label>
        )}
      </div>
      {choice !== 'none' && (
        <>
          {product && <p className="muted">{t(`yield.product.${product.id}.note`)}</p>}
          <p className="yield-estimate">
            {estimate
              ? t('yield.estimate', {
                  amount: formatMoney(estimate.cents, { locale }),
                  date: formatDate(estimate.sinceOn, locale),
                })
              : t('yield.needsCheck')}
          </p>
          <p className="muted yield-cdi">
            {editingCdi === null ? (
              <>
                {t(cdi.custom ? 'yield.cdiCustom' : 'yield.cdi', {
                  rate: formatPercent(cdi.annualPercent, locale),
                  date: formatDate(cdi.asOf, locale),
                })}{' '}
                <button
                  type="button"
                  className="link-button"
                  onClick={() => setEditingCdi(formatPercent(cdi.annualPercent, locale))}
                >
                  {t('yield.cdiEdit')}
                </button>
                {cdi.custom && (
                  <>
                    {' · '}
                    <button
                      type="button"
                      className="link-button"
                      onClick={() => void update('cdi', null)}
                    >
                      {t('yield.cdiReset')}
                    </button>
                  </>
                )}
              </>
            ) : (
              <label className="yield-cdi-edit">
                <span>{t('yield.cdiLabel')}</span>
                <input
                  className="input money"
                  inputMode="decimal"
                  autoFocus
                  value={editingCdi}
                  onChange={(event) => setEditingCdi(event.target.value)}
                  onBlur={saveCdi}
                  onKeyDown={(event) => {
                    if (event.key === 'Enter') {
                      saveCdi();
                    }
                    if (event.key === 'Escape') {
                      setEditingCdi(null);
                    }
                  }}
                />
              </label>
            )}
          </p>
          <p className="muted yield-hint">{t('yield.hint')}</p>
        </>
      )}
    </div>
  );
}
