import type { BackupFile, BackupProblem } from '@lume/db';
import { summarizeBackup, useDataExport, useSettings } from '@lume/ui';
import { Download, FileJson, RotateCcw } from 'lucide-react';
import { useRef, useState } from 'react';
import { useSaveExport } from '../../data/useSaveExport';
import { useToast } from '../../shell/useToast';

export function DataSection() {
  const { t, settings } = useSettings();
  const toast = useToast();
  const data = useDataExport();
  const saveExport = useSaveExport();
  const inputRef = useRef<HTMLInputElement>(null);
  const [pending, setPending] = useState<BackupFile | null>(null);
  const [problem, setProblem] = useState<BackupProblem | 'restore' | null>(null);
  const [restoring, setRestoring] = useState(false);
  const summary = pending ? summarizeBackup(pending) : null;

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

  async function confirmRestore(backup: BackupFile) {
    setRestoring(true);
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
    } finally {
      setRestoring(false);
    }
  }

  return (
    <section>
      <h2>{t('settings.data')}</h2>
      <p className="muted">{t('settings.data.hint')}</p>
      <div className="data-actions">
        <button className="button" type="button" onClick={() => void saveExport(data.exportBackup)}>
          <FileJson size={16} aria-hidden="true" />
          {t('settings.data.exportAll')}
        </button>
        <button
          className="button"
          type="button"
          onClick={() => void saveExport(data.exportTransactions)}
        >
          <Download size={16} aria-hidden="true" />
          {t('settings.data.exportCsv')}
        </button>
        <button
          className="button"
          data-variant="ghost"
          type="button"
          onClick={() => inputRef.current?.click()}
        >
          <RotateCcw size={16} aria-hidden="true" />
          {t('settings.data.restore')}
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
      </div>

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

      {pending && summary && (
        <div className="restore-confirm" role="group" aria-labelledby="restore-title">
          <strong id="restore-title">
            {t('settings.data.confirmTitle', {
              date: new Intl.DateTimeFormat(settings.locale, { dateStyle: 'long' }).format(
                new Date(summary.exportedAt),
              ),
            })}
          </strong>
          <p className="muted">
            {t('settings.data.confirmBody', {
              accounts: summary.accounts,
              transactions: summary.transactions,
            })}
          </p>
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
              disabled={restoring}
              onClick={() => void confirmRestore(pending)}
            >
              {t('settings.data.confirm')}
            </button>
          </div>
        </div>
      )}
    </section>
  );
}
