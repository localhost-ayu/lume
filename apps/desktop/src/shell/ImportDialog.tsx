import type { AccountKind } from '@lume/db';
import {
  acceptedFormats,
  useAccounts,
  useSettings,
  useStatementImport,
  useStore,
  type PreparedImport,
} from '@lume/ui';
import { FileText, TriangleAlert } from 'lucide-react';
import { useEffect, useState } from 'react';
import { formatDate } from '../format';
import { Overlay } from './Overlay';
import { useToast } from './useToast';

export type PickedFile = { id: number; name: string; bytes: Uint8Array; accountId?: string };

const newAccount = '__new__';

export function ImportDialog({
  file,
  onClose,
  onStaged,
}: {
  file: PickedFile;
  onClose: () => void;
  onStaged: (batchId: string) => void;
}) {
  const { t, settings } = useSettings();
  const toast = useToast();
  const { prepare } = useStatementImport();
  const [prepared, setPrepared] = useState<PreparedImport | null>(null);

  useEffect(() => {
    let active = true;
    prepare(file.name, file.bytes).then(
      (result) => {
        if (!active) {
          return;
        }
        if (result.ok) {
          setPrepared(result.prepared);
        } else {
          toast({
            message:
              result.reason === 'empty'
                ? t('import.error.empty')
                : t('import.error.unknown', { formats: acceptedFormats.join(', ') }),
          });
          onClose();
        }
      },
      () => {
        if (active) {
          toast({ message: t('import.error.read') });
          onClose();
        }
      },
    );
    return () => {
      active = false;
    };
  }, [file, prepare, toast, t, onClose]);

  return (
    <Overlay open={prepared !== null} onClose={onClose} label={t('import.dialog.title')}>
      {prepared && (
        <ImportForm
          key={prepared.fileHash}
          prepared={prepared}
          initialAccountId={file.accountId}
          locale={settings.locale}
          onClose={onClose}
          onStaged={onStaged}
        />
      )}
    </Overlay>
  );
}

function ImportForm({
  prepared,
  initialAccountId,
  locale,
  onClose,
  onStaged,
}: {
  prepared: PreparedImport;
  initialAccountId: string | undefined;
  locale: string;
  onClose: () => void;
  onStaged: (batchId: string) => void;
}) {
  const { t } = useSettings();
  const store = useStore();
  const { suggestedAccount, stage } = useStatementImport();
  const { data: accounts = [] } = useAccounts();
  const [accountId, setAccountId] = useState<string>(initialAccountId ?? '');
  const [newName, setNewName] = useState(t(`account.kind.${prepared.parser.accountKind}`));
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (accountId || accounts.length === 0) {
      return;
    }
    let active = true;
    void suggestedAccount(prepared, accounts).then((id) => {
      if (active) {
        setAccountId(id ?? newAccount);
      }
    });
    return () => {
      active = false;
    };
  }, [accounts, accountId, prepared, suggestedAccount]);

  async function submit() {
    if (!accountId || busy) {
      return;
    }
    setBusy(true);
    let target = accountId;
    if (target === newAccount) {
      const kind: AccountKind = prepared.parser.accountKind;
      target = await store.accounts.create({
        name: newName.trim() || t(`account.kind.${kind}`),
        kind,
      });
    }
    const batchId = await stage(prepared, target);
    onClose();
    onStaged(batchId);
  }

  const { transactions, issues } = prepared.result;
  const already = prepared.alreadyImported;

  return (
    <form
      className="dialog import-dialog"
      onSubmit={(event) => {
        event.preventDefault();
        void submit();
      }}
    >
      <h2 className="dialog-title">{t('import.dialog.title')}</h2>
      <div className="import-file">
        <FileText size={20} strokeWidth={1.75} aria-hidden="true" />
        <div>
          <strong>{prepared.fileName}</strong>
          <p className="muted">
            {prepared.parser.label} · {t('import.dialog.lines', { count: transactions.length })}
            {issues.length > 0 && ` · ${t('import.dialog.issues', { count: issues.length })}`}
          </p>
        </div>
      </div>
      {already && (
        <p className="notice" role="status">
          <TriangleAlert size={16} aria-hidden="true" />
          {t('import.dialog.already', {
            date: formatDate((already.committedAt ?? already.createdAt).slice(0, 10), locale),
          })}
        </p>
      )}
      <label className="field">
        <span>{t('import.dialog.account')}</span>
        <select
          className="input"
          value={accountId}
          onChange={(event) => setAccountId(event.target.value)}
          autoFocus
        >
          {accounts.map((account) => (
            <option key={account.id} value={account.id}>
              {account.name}
            </option>
          ))}
          <option value={newAccount}>{t('import.dialog.newAccount')}</option>
        </select>
      </label>
      {accountId === newAccount && (
        <label className="field">
          <span>{t('import.dialog.newAccountName')}</span>
          <input
            className="input"
            value={newName}
            onChange={(event) => setNewName(event.target.value)}
          />
        </label>
      )}
      <div className="dialog-actions">
        <button className="button" type="button" onClick={onClose}>
          {t('import.dialog.cancel')}
        </button>
        <button className="button" data-variant="primary" type="submit" disabled={busy}>
          {t('import.dialog.review')}
        </button>
      </div>
    </form>
  );
}
