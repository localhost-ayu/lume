import {
  addDays,
  backupDiff,
  backupKeepOptions,
  financialMonth,
  toIsoDate,
  type BackupEntry,
} from '@lume/core';
import type { BackupFile, BackupProblem } from '@lume/db';
import {
  useBackups,
  useDataExport,
  useSettings,
  type ExportedFile,
  useDelayedFlag,
  useMonthStart,
} from '@lume/ui';
import { invoke, isTauri } from '@tauri-apps/api/core';
import { Check, ShieldCheck } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { saveFile } from '../../data/saveFile';
import { formatMonthName } from '../../format';
import { ListSkeleton } from '../../shell/ListSkeleton';
import { EraseData } from './EraseData';
import { useToast } from '../../shell/useToast';

type Props = { onBack: () => void };
type Format = 'json' | 'csv' | 'lume';
type Period = 'month' | 'year' | 'all';
type RestoreState =
  | { step: 'idle' }
  | { step: 'running'; entry: BackupEntry }
  | { step: 'done'; entry: BackupEntry; undo: () => Promise<void> };

const restoreDelay = 600;

function formatBytes(bytes: number, locale: string): string {
  const units = ['B', 'KB', 'MB', 'GB'];
  let value = bytes;
  let unit = 0;
  while (value >= 1024 && unit < units.length - 1) {
    value /= 1024;
    unit++;
  }
  return `${value.toLocaleString(locale, { maximumFractionDigits: unit < 2 ? 0 : 1 })} ${units[unit]}`;
}

export function BackupDesktop({ onBack }: Props) {
  const { t, settings } = useSettings();
  const monthStart = useMonthStart();
  const toast = useToast();
  const backups = useBackups();
  const slow = useDelayedFlag(backups.loading);
  const data = useDataExport();
  const inputRef = useRef<HTMLInputElement>(null);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [restore, setRestore] = useState<RestoreState>({ step: 'idle' });
  const [format, setFormat] = useState<Format>('json');
  const [period, setPeriod] = useState<Period>('year');
  const [exported, setExported] = useState<string | null>(null);
  const [folder, setFolder] = useState<string | null>(null);
  const [pending, setPending] = useState<BackupFile | null>(null);
  const [problem, setProblem] = useState<BackupProblem | 'restore' | null>(null);
  const [justMade, setJustMade] = useState(false);
  const locale = settings.locale;
  const native = isTauri();
  const today = toIsoDate(new Date());

  useEffect(() => {
    if (native) {
      void invoke<string>('snapshot_folder').then(setFolder);
    }
  }, [native]);

  const entries = backups.entries;
  const latest = entries[0] ?? null;
  const selected = entries.find((entry) => entry.id === selectedId) ?? latest;
  const current = backups.current ?? { transactions: 0, rules: 0 };

  const time = (iso: string) =>
    new Intl.DateTimeFormat(locale, { hour: '2-digit', minute: '2-digit' }).format(new Date(iso));

  function when(entry: BackupEntry): string {
    const date = new Date(entry.createdAt);
    const day = toIsoDate(date);
    const yesterday = addDays(today, -1);
    if (day === today) {
      return t('backup.today', { time: time(entry.createdAt) });
    }
    if (day === yesterday) {
      return t('backup.yesterday', { time: time(entry.createdAt) });
    }
    return t('backup.when', {
      date: new Intl.DateTimeFormat(locale, { day: '2-digit', month: 'short' }).format(date),
      time: time(entry.createdAt),
    });
  }

  const why = (entry: BackupEntry) =>
    t(`backup.reason.${entry.reason}`, { detail: entry.detail ?? '' });

  async function backupNow() {
    const entry = await backups.backupNow();
    setJustMade(true);
    setRestore({ step: 'idle' });
    if (entry) {
      toast({ message: t('backup.made') });
    }
  }

  async function restoreSelected(entry: BackupEntry) {
    setRestore({ step: 'running', entry });
    try {
      const [undo] = await Promise.all([
        backups.restore(entry),
        new Promise((resolve) => setTimeout(resolve, restoreDelay)),
      ]);
      setRestore({ step: 'done', entry, undo });
    } catch (error) {
      console.error(error);
      setRestore({ step: 'idle' });
      setProblem('restore');
    }
  }

  async function undoRestore(state: Extract<RestoreState, { step: 'done' }>) {
    await state.undo();
    setRestore({ step: 'idle' });
  }

  async function removeSelected(entry: BackupEntry) {
    await backups.remove(entry);
    setSelectedId(null);
    toast({ message: t('backup.removed') });
  }

  function csvRange(): { range?: { start: string; end: string }; label: string } {
    if (period === 'month') {
      const range = financialMonth(today, monthStart);
      return { range, label: range.start.slice(0, 7) };
    }
    if (period === 'year') {
      const year = Number(today.slice(0, 4));
      return { range: { start: `${year}-01-01`, end: `${year + 1}-01-01` }, label: String(year) };
    }
    return { label: 'tudo' };
  }

  async function doExport() {
    try {
      if (format === 'lume') {
        setExported(await invoke<string>('db_export', { fileName: `lume-${today}.lume` }));
        return;
      }
      let file: ExportedFile;
      if (format === 'json') {
        file = await data.exportBackup();
      } else {
        const { range, label } = csvRange();
        file = await data.exportTransactions(range, label);
      }
      const saved = await saveFile(file);
      setExported(saved.where === 'path' ? saved.path : saved.name);
    } catch (error) {
      console.error(error);
      toast({ message: t('settings.data.saveError') });
    }
  }

  async function pickBackup(file: File) {
    setProblem(null);
    const parsed = data.readBackup(await file.text());
    if (parsed.ok) {
      setPending(parsed.backup);
    } else {
      setPending(null);
      setProblem(parsed.problem);
    }
  }

  async function confirmFileRestore(backup: BackupFile) {
    try {
      const undo = await data.restore(backup);
      setPending(null);
      toast({
        message: t('settings.data.restored'),
        action: { label: t('toast.undo'), run: undo },
      });
    } catch (error) {
      console.error(error);
      setProblem('restore');
    }
  }

  const formats: Format[] = native ? ['json', 'csv', 'lume'] : ['json', 'csv'];
  const formatExt: Record<Format, string> = { json: 'JSON', csv: 'CSV', lume: '.lume' };
  const periods: { id: Period; label: string }[] = [
    {
      id: 'month',
      label: formatMonthName(financialMonth(today, monthStart).start, locale),
    },
    { id: 'year', label: today.slice(0, 4) },
    { id: 'all', label: t('backup.period.all') },
  ];

  const diff = selected ? backupDiff(current, selected) : null;
  const isLatest =
    selected !== null &&
    selected.id === latest?.id &&
    diff !== null &&
    diff.transactions === 0 &&
    diff.rules === 0;
  const lastLabel = justMade
    ? t('backup.justNow')
    : latest
      ? when(latest).toLowerCase()
      : t('backup.never');

  return (
    <div className="page backup-screen">
      <header className="screen-hero backup-hero">
        <div>
          <p className="crumbs muted">
            <button className="link-button" type="button" onClick={onBack}>
              {t('nav.settings')}
            </button>{' '}
            / {t('backup.crumb')}
          </p>
          <h1 className="screen-heading">{t('backup.heading')}</h1>
        </div>
        <div className="backup-status">
          <span className="backup-pulse" aria-hidden="true" />
          <span className="muted">
            {t('backup.last')} <strong>{lastLabel}</strong>
          </span>
          <button
            className="button"
            data-variant="ink"
            type="button"
            onClick={() => void backupNow()}
          >
            {t('backup.now')}
          </button>
        </div>
      </header>

      {backups.error ? (
        <p className="muted">{t('backup.error')}</p>
      ) : (
        <div className="backup-layout">
          <section className="backup-timeline" aria-label={t('backup.timelineLabel')}>
            <div className="backup-title">
              <h2>{t('backup.timeline')}</h2>
              <span className="money muted">
                {t('backup.count', { count: entries.length, keep: backups.keep })}
              </span>
            </div>
            {slow ? (
              <ListSkeleton rows={4} />
            ) : entries.length === 0 && !backups.loading ? (
              <p className="panel empty">{t('backup.empty')}</p>
            ) : (
              <ol className="backup-list">
                {entries.map((entry) => (
                  <li key={entry.id} className="rise">
                    <button
                      type="button"
                      className="backup-node"
                      aria-pressed={entry.id === selected?.id}
                      onClick={() => {
                        setSelectedId(entry.id);
                        setRestore({ step: 'idle' });
                      }}
                    >
                      <span className="backup-dot" data-reason={entry.reason} aria-hidden="true" />
                      <span className="backup-node-text">
                        <span>{when(entry)}</span>
                        <span className="muted">{why(entry)}</span>
                      </span>
                      <span className="money muted backup-node-meta">
                        {t('backup.transactions', {
                          count: entry.transactions.toLocaleString(locale),
                        })}
                        <br />
                        {formatBytes(entry.bytes, locale)}
                      </span>
                    </button>
                  </li>
                ))}
              </ol>
            )}
            <p className="muted backup-explain">{t('backup.explain')}</p>
          </section>

          <div className="backup-side">
            {selected && diff && (
              <section className="backup-restore" aria-label={t('backup.restoreSection')}>
                {restore.step === 'running' ? (
                  <>
                    <p className="muted">{t('backup.restoring')}</p>
                    <h3>{when(restore.entry)}</h3>
                    <div className="backup-progress" aria-hidden="true">
                      <span />
                    </div>
                    <p className="muted">{t('backup.restoringNote')}</p>
                  </>
                ) : restore.step === 'done' ? (
                  <>
                    <div className="backup-done pop">
                      <span className="backup-done-icon">
                        <Check size={20} aria-hidden="true" />
                      </span>
                      <div>
                        <p className="backup-done-title">
                          {t('backup.restored', { when: when(restore.entry).toLowerCase() })}
                        </p>
                        <p className="muted">{t('backup.restoredNote')}</p>
                      </div>
                    </div>
                    <button
                      className="button"
                      data-variant="ghost-border"
                      type="button"
                      onClick={() => void undoRestore(restore)}
                    >
                      {t('backup.undoRestore')}
                    </button>
                  </>
                ) : (
                  <>
                    <p className="muted">{t('backup.backTo')}</p>
                    <h3>{when(selected)}</h3>
                    <p className="muted">{why(selected)}</p>
                    <div className="backup-diff">
                      <div data-loss={(!isLatest && diff.transactions > 0) || undefined}>
                        <p className="money">
                          {isLatest
                            ? '0'
                            : `−${Math.max(0, diff.transactions).toLocaleString(locale)}`}
                        </p>
                        <p className="muted">{t('backup.afterTransactions')}</p>
                      </div>
                      <div data-loss={(!isLatest && diff.rules > 0) || undefined}>
                        <p className="money">{isLatest ? '0' : `−${Math.max(0, diff.rules)}`}</p>
                        <p className="muted">{t('backup.afterRules')}</p>
                      </div>
                      <div>
                        <p className="money">{formatBytes(selected.bytes, locale)}</p>
                        <p className="muted">{t('backup.size')}</p>
                      </div>
                    </div>
                    <p className="backup-safety">
                      <ShieldCheck size={16} aria-hidden="true" />
                      {t('backup.safety')}
                    </p>
                    <div className="backup-restore-actions">
                      <button
                        className="button"
                        data-variant="ink"
                        type="button"
                        disabled={isLatest}
                        onClick={() => void restoreSelected(selected)}
                      >
                        {isLatest ? t('backup.isCurrent') : t('backup.restoreThis')}
                      </button>
                      {selected.reason === 'manual' && (
                        <button
                          className="link-button"
                          type="button"
                          onClick={() => void removeSelected(selected)}
                        >
                          {t('backup.remove')}
                        </button>
                      )}
                    </div>
                  </>
                )}
              </section>
            )}

            <section className="backup-export" aria-label={t('backup.exportSection')}>
              <h2>{t('backup.exportTitle')}</h2>
              <div className="backup-formats" role="radiogroup" aria-label={t('backup.format')}>
                {formats.map((id) => (
                  <button
                    key={id}
                    type="button"
                    role="radio"
                    aria-checked={format === id}
                    data-format={id}
                    onClick={() => {
                      setFormat(id);
                      setExported(null);
                    }}
                  >
                    <span className="money backup-ext">{formatExt[id]}</span>
                    <span className="backup-format-text">
                      <span>{t(`backup.format.${id}.title`)}</span>
                      <span className="muted">{t(`backup.format.${id}.desc`)}</span>
                    </span>
                    <span className="backup-radio" aria-hidden="true" />
                  </button>
                ))}
              </div>
              {format === 'csv' && (
                <>
                  <div className="backup-periods" role="radiogroup" aria-label={t('backup.period')}>
                    {periods.map((item) => (
                      <button
                        key={item.id}
                        type="button"
                        role="radio"
                        aria-checked={period === item.id}
                        onClick={() => {
                          setPeriod(item.id);
                          setExported(null);
                        }}
                      >
                        {item.label}
                      </button>
                    ))}
                  </div>
                  <p className="muted backup-note">{t('backup.csvNote')}</p>
                </>
              )}
              {exported && (
                <p className="backup-exported pop">
                  <Check size={16} aria-hidden="true" />
                  <span className="money">{exported}</span>
                </p>
              )}
              <button
                className="button"
                data-variant="ink"
                type="button"
                onClick={() => void doExport()}
              >
                {exported
                  ? t('backup.exportAgain')
                  : t('backup.export', { format: formatExt[format] })}
              </button>
            </section>

            <section className="backup-prefs" aria-label={t('backup.prefs')}>
              <div className="backup-pref">
                <span>{t('backup.keep')}</span>
                <div className="backup-keep" role="radiogroup" aria-label={t('backup.keepLabel')}>
                  {backupKeepOptions.map((count) => (
                    <button
                      key={count}
                      type="button"
                      role="radio"
                      className="money"
                      aria-checked={backups.keep === count}
                      onClick={() => void backups.setKeep(count)}
                    >
                      {count}
                    </button>
                  ))}
                </div>
              </div>
              <div className="backup-pref">
                <span>{t('backup.folder')}</span>
                <span className="money muted backup-folder">
                  {folder ?? t('backup.folderBrowser')}
                </span>
              </div>
              <div className="backup-pref">
                <span>{t('backup.always')}</span>
                <span className="muted">{t('backup.alwaysOn')}</span>
              </div>
              {folder && <p className="muted backup-encrypted">{t('backup.encrypted')}</p>}
              <button
                className="button"
                data-variant="ghost-border"
                type="button"
                onClick={() => inputRef.current?.click()}
              >
                {t('backup.openOther')}
              </button>
              <input
                ref={inputRef}
                type="file"
                accept=".json,application/json"
                hidden
                onChange={(event) => {
                  const file = event.target.files?.[0];
                  event.target.value = '';
                  if (file) {
                    void pickBackup(file);
                  }
                }}
              />
              {problem && (
                <p className="error-text" role="alert">
                  {t(
                    problem === 'newer'
                      ? 'settings.data.newer'
                      : problem === 'restore'
                        ? 'settings.data.restoreError'
                        : 'settings.data.invalid',
                  )}
                </p>
              )}
              {pending && (
                <div className="restore-confirm" role="group" aria-labelledby="file-restore-title">
                  <strong id="file-restore-title">
                    {t('settings.data.confirmTitle', {
                      date: new Intl.DateTimeFormat(locale, { dateStyle: 'long' }).format(
                        new Date(pending.exportedAt),
                      ),
                    })}
                  </strong>
                  <div className="data-actions">
                    <button
                      className="button"
                      data-variant="ghost"
                      type="button"
                      onClick={() => setPending(null)}
                    >
                      {t('settings.data.cancel')}
                    </button>
                    <button
                      className="button"
                      data-variant="primary"
                      type="button"
                      onClick={() => void confirmFileRestore(pending)}
                    >
                      {t('settings.data.confirm')}
                    </button>
                  </div>
                </div>
              )}
            </section>

            <EraseData />
          </div>
        </div>
      )}
    </div>
  );
}
