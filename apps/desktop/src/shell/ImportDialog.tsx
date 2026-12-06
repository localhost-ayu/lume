import { createUlid, formatMoney, institutions, sameInstitution } from '@lume/core';
import type { Account, AccountKind } from '@lume/db';
import {
  acceptedFormats,
  applyIssueFixes,
  fixableLines,
  nextRole,
  rolesComplete,
  type ColumnRole,
  type CsvSketch,
  type ParseIssue,
  useAccounts,
  useCrossAccountMatch,
  useSettings,
  useStatementImport,
  useStore,
  type PreparedImport,
  type TriedParser,
} from '@lume/ui';
import { Check, CircleMinus, FileText, Info } from 'lucide-react';
import { useEffect, useState } from 'react';
import { formatDate } from '../format';
import { Overlay } from './Overlay';
import { useToast } from './useToast';

export type PickedFile = { id: number; name: string; bytes: Uint8Array; accountId?: string };

const newAccount = '__new__';

function accountLabel(account: Account): string {
  return account.institution ? `${account.institution} · ${account.name}` : account.name;
}

type Stage =
  | { kind: 'reading' }
  | { kind: 'teach'; sketch: CsvSketch; tried: TriedParser[] }
  | { kind: 'repeated'; prepared: PreparedImport }
  | { kind: 'ready'; prepared: PreparedImport };

function formatBytes(bytes: number, locale: string): string {
  return bytes < 1024 * 1024
    ? `${Math.max(1, Math.round(bytes / 1024)).toLocaleString(locale)} KB`
    : `${(bytes / 1024 / 1024).toLocaleString(locale, { maximumFractionDigits: 1 })} MB`;
}

export function ImportDialog({
  file,
  onClose,
  onStaged,
  onSeeTransactions,
}: {
  file: PickedFile;
  onClose: () => void;
  onStaged: (batchId: string) => void;
  onSeeTransactions: () => void;
}) {
  const { t, settings } = useSettings();
  const toast = useToast();
  const { prepare } = useStatementImport();
  const [stage, setStage] = useState<Stage>({ kind: 'reading' });
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    let active = true;
    prepare(file.name, file.bytes).then(
      (result) => {
        if (!active) {
          return;
        }
        if (result.ok) {
          setStage({
            kind: result.prepared.alreadyImported ? 'repeated' : 'ready',
            prepared: result.prepared,
          });
        } else if (result.reason === 'unknown-format' && result.sketch) {
          setStage({ kind: 'teach', sketch: result.sketch, tried: result.tried });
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
  }, [attempt, file, prepare, toast, t, onClose]);

  return (
    <Overlay open={stage.kind !== 'reading'} onClose={onClose} label={t('import.dialog.title')}>
      {stage.kind === 'teach' && (
        <TeachFormat
          fileName={file.name}
          size={formatBytes(file.bytes.length, settings.locale)}
          sketch={stage.sketch}
          tried={stage.tried}
          onClose={onClose}
          onTaught={() => setAttempt((current) => current + 1)}
        />
      )}
      {stage.kind === 'repeated' && (
        <RepeatedFile
          prepared={stage.prepared}
          onUndone={() => setStage({ kind: 'ready', prepared: stage.prepared })}
          onSee={() => {
            onClose();
            onSeeTransactions();
          }}
          onContinue={() => setStage({ kind: 'ready', prepared: stage.prepared })}
        />
      )}
      {stage.kind === 'ready' && (
        <ImportForm
          key={stage.prepared.fileHash}
          prepared={stage.prepared}
          initialAccountId={file.accountId}
          onClose={onClose}
          onStaged={onStaged}
        />
      )}
    </Overlay>
  );
}

function TeachFormat({
  fileName,
  size,
  sketch,
  tried,
  onClose,
  onTaught,
}: {
  fileName: string;
  size: string;
  sketch: CsvSketch;
  tried: TriedParser[];
  onClose: () => void;
  onTaught: () => void;
}) {
  const { t } = useSettings();
  const { teach } = useStatementImport();
  const [mapping, setMapping] = useState(false);
  const [roles, setRoles] = useState<ColumnRole[]>(sketch.columns.map((column) => column.guess));
  const [name, setName] = useState(fileName.replace(/\.[^.]+$/, ''));
  const [accountKind, setAccountKind] = useState<'checking' | 'credit_card'>('checking');
  const ready = rolesComplete(roles) && name.trim() !== '';

  async function save() {
    if (!ready) {
      return;
    }
    await teach({
      id: createUlid(),
      name: name.trim(),
      header: sketch.header,
      delimiter: sketch.delimiter,
      roles,
      accountKind,
    });
    onTaught();
  }

  return (
    <form
      className="dialog import-dialog import-teach"
      onSubmit={(event) => {
        event.preventDefault();
        void save();
      }}
    >
      <div className="import-file">
        <span className="import-badge tabular">CSV</span>
        <div>
          <strong>{fileName}</strong>
          <p className="muted tabular">
            {t('import.teach.meta', {
              size,
              count: sketch.rowCount,
              delimiter: sketch.delimiter,
            })}
          </p>
        </div>
      </div>
      <h2 className="import-state-title">{t('import.teach.title')}</h2>
      <div className="import-teach-columns">
        <div className="import-teach-group">
          <p className="detail-label">{t('import.teach.tried')}</p>
          {tried.map((item) => (
            <div key={item.label} className="import-tried">
              <CircleMinus size={16} aria-hidden="true" />
              <div>
                <p>{item.label}</p>
                <p className="muted">{t(`import.teach.why.${item.kind}`)}</p>
              </div>
            </div>
          ))}
        </div>
        <div className="import-teach-group">
          <p className="detail-label">{t('import.teach.found')}</p>
          {sketch.columns.map((column, index) => {
            const role = roles[index] ?? 'ignore';
            return (
              <button
                key={`${column.name}-${index}`}
                type="button"
                className="import-column"
                data-role={mapping ? role : undefined}
                aria-label={
                  mapping
                    ? t('import.teach.columnRole', {
                        name: column.name,
                        role: t(`import.role.${role}`),
                      })
                    : column.name
                }
                onClick={() => mapping && setRoles(nextRole(roles, index))}
              >
                <span className="tabular">{column.name}</span>
                <span className="muted">{column.sample}</span>
                {mapping && <span className="import-role">{t(`import.role.${role}`)}</span>}
              </button>
            );
          })}
        </div>
      </div>
      {mapping && (
        <div className="import-teach-save">
          <label className="field">
            <span>{t('import.teach.name')}</span>
            <input
              className="input"
              value={name}
              onChange={(event) => setName(event.target.value)}
            />
          </label>
          <label className="field">
            <span>{t('import.teach.kind')}</span>
            <select
              className="input"
              value={accountKind}
              onChange={(event) => setAccountKind(event.target.value as typeof accountKind)}
            >
              <option value="checking">{t('account.kind.checking')}</option>
              <option value="credit_card">{t('account.kind.credit_card')}</option>
            </select>
          </label>
        </div>
      )}
      <div className="dialog-actions">
        <button className="button" type="button" onClick={onClose}>
          {t('import.dialog.cancel')}
        </button>
        {mapping ? (
          <button className="button" data-variant="primary" type="submit" disabled={!ready}>
            {t('import.teach.save', { name: name.trim() })}
          </button>
        ) : (
          <button
            className="button"
            data-variant="primary"
            type="button"
            onClick={() => setMapping(true)}
          >
            {t('import.teach.start')}
          </button>
        )}
      </div>
      {mapping && (
        <p className="muted import-hint">
          {rolesComplete(roles) ? t('import.teach.hint') : t('import.teach.missing')}
        </p>
      )}
    </form>
  );
}

function RepeatedFile({
  prepared,
  onSee,
  onContinue,
  onUndone,
}: {
  prepared: PreparedImport;
  onSee: () => void;
  onContinue: () => void;
  onUndone: () => void;
}) {
  const { t, settings } = useSettings();
  const store = useStore();
  const { data: accounts = [] } = useAccounts();
  const [busy, setBusy] = useState(false);
  const batch = prepared.alreadyImported;
  const account = accounts.find((item) => item.id === batch?.accountId);
  if (!batch) {
    return null;
  }
  const at = new Date(batch.committedAt ?? batch.createdAt);
  const time = new Intl.DateTimeFormat(settings.locale, {
    hour: '2-digit',
    minute: '2-digit',
  }).format(at);
  const date = formatDate(at.toISOString().slice(0, 10), settings.locale);
  return (
    <div className="dialog import-dialog">
      <h2 className="import-state-title">{t('import.repeated.title')}</h2>
      <p className="muted import-state-body">
        {t('import.repeated.body', {
          file: prepared.fileName,
          date,
          time,
          count: batch.rowCount,
        })}
      </p>
      {account && (
        <p className="muted import-hint">
          {t('import.repeated.account', { account: accountLabel(account) })}
        </p>
      )}
      <p className="muted import-hint">{t('import.repeated.note')}</p>
      <div className="dialog-actions">
        <button
          className="button"
          type="button"
          disabled={busy}
          onClick={() => {
            setBusy(true);
            void store.imports.revert(batch.id).then(onUndone);
          }}
        >
          {t('import.repeated.undo')}
        </button>
        <button className="button" type="button" onClick={onContinue}>
          {t('import.repeated.continue')}
        </button>
        <button className="button" data-variant="primary" type="button" onClick={onSee} autoFocus>
          {t('import.repeated.see')}
        </button>
      </div>
    </div>
  );
}

function IssueRow({
  issue,
  fixed,
  onFix,
}: {
  issue: ParseIssue;
  fixed: boolean;
  onFix: () => void;
}) {
  const { t, settings } = useSettings();
  const fix = issue.fix;
  const fixWords = fix
    ? issue.reason === 'invalid-amount'
      ? {
          use: t('import.issue.useAmount', {
            amount: formatMoney(fix.amountCents, { locale: settings.locale }),
          }),
          done: t('import.issue.fixedAmount', {
            amount: formatMoney(fix.amountCents, { locale: settings.locale }),
          }),
        }
      : issue.reason === 'broken-text'
        ? {
            use: t('import.issue.useText', { text: fix.rawDescription }),
            done: t('import.issue.fixedText', { text: fix.rawDescription }),
          }
        : {
            use: t('import.issue.useDate', { date: formatDate(fix.occurredOn, settings.locale) }),
            done: t('import.issue.fixed', { date: formatDate(fix.occurredOn, settings.locale) }),
          }
    : null;
  return (
    <li className="import-issue" data-fixed={fixed || undefined}>
      <span className="muted tabular">{t('review.issueLine', { line: issue.line })}</span>
      <div className="import-issue-text">
        <p>{t(`review.issue.${issue.reason}`)}</p>
        <p className="muted tabular">{issue.content}</p>
      </div>
      {fixed && fixWords ? (
        <span className="import-issue-done">
          <Check size={16} aria-hidden="true" />
          {fixWords.done}
        </span>
      ) : fixWords ? (
        <button className="button" data-variant="primary" type="button" onClick={onFix}>
          {fixWords.use}
        </button>
      ) : (
        <span className="muted">{t('import.issue.skipped')}</span>
      )}
    </li>
  );
}

function ImportForm({
  prepared,
  initialAccountId,
  onClose,
  onStaged,
}: {
  prepared: PreparedImport;
  initialAccountId: string | undefined;
  onClose: () => void;
  onStaged: (batchId: string) => void;
}) {
  const { t } = useSettings();
  const store = useStore();
  const { suggestedAccount, stage } = useStatementImport();
  const { data: accounts = [] } = useAccounts();
  const [accountId, setAccountId] = useState<string>(initialAccountId ?? '');
  const [newName, setNewName] = useState(t(`account.kind.${prepared.parser.accountKind}`));
  const [newBank, setNewBank] = useState(prepared.institution ?? '');
  const cross = useCrossAccountMatch(prepared, accountId === newAccount ? '' : accountId);
  const chosen = accounts.find((account) => account.id === accountId);
  const bankMismatch =
    prepared.institution &&
    chosen?.institution &&
    !sameInstitution(chosen.institution, prepared.institution)
      ? prepared.institution
      : null;
  const sameBankAccount = bankMismatch
    ? accounts.find(
        (account) =>
          !account.archivedAt &&
          (account.kind === 'credit_card') === (prepared.parser.accountKind === 'credit_card') &&
          sameInstitution(account.institution, bankMismatch),
      )
    : undefined;
  const crossAccount = cross
    ? accounts.find((account) => account.id === cross.accountId)
    : undefined;
  const [busy, setBusy] = useState(false);
  const [fixedLines, setFixedLines] = useState<ReadonlySet<number>>(new Set());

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

  const result = applyIssueFixes(prepared.result, fixedLines);
  const { issues } = prepared.result;
  const pending = result.issues.filter((issue) => issue.reason !== 'broken-text').length;
  const unfixed = fixableLines(prepared.result).filter((line) => !fixedLines.has(line));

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
        institution: newBank.trim() || null,
      });
    }
    const batchId = await stage({ ...prepared, result }, target);
    onClose();
    onStaged(batchId);
  }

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
            {prepared.parser.label} ·{' '}
            {t('import.dialog.lines', { count: result.transactions.length })}
            {pending > 0 && ` · ${t('import.dialog.issues', { count: pending })}`}
          </p>
        </div>
      </div>
      {issues.length > 0 && (
        <div className="import-issues">
          <div className="import-progress" aria-hidden="true">
            <span style={{ flex: result.transactions.length }} />
            <span style={{ flex: pending }} />
          </div>
          {unfixed.length > 1 && (
            <button
              className="button import-fix-all"
              type="button"
              onClick={() => setFixedLines(new Set([...fixedLines, ...unfixed]))}
            >
              {t('import.issue.fixAll', { count: unfixed.length })}
            </button>
          )}
          <ul>
            {issues.map((issue) => (
              <IssueRow
                key={`${issue.line}-${issue.reason}`}
                issue={issue}
                fixed={fixedLines.has(issue.line)}
                onFix={() => setFixedLines(new Set([...fixedLines, issue.line]))}
              />
            ))}
          </ul>
        </div>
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
              {accountLabel(account)}
            </option>
          ))}
          <option value={newAccount}>{t('import.dialog.newAccount')}</option>
        </select>
      </label>
      {accountId === newAccount && (
        <div className="import-new-account">
          <label className="field">
            <span>{t('account.institution')}</span>
            <input
              className="input"
              list="import-banks"
              placeholder={t('account.institutionPlaceholder')}
              value={newBank}
              onChange={(event) => setNewBank(event.target.value)}
            />
            <datalist id="import-banks">
              {institutions.map((name) => (
                <option key={name} value={name} />
              ))}
            </datalist>
          </label>
          <label className="field">
            <span>{t('import.dialog.newAccountName')}</span>
            <input
              className="input"
              value={newName}
              onChange={(event) => setNewName(event.target.value)}
            />
          </label>
        </div>
      )}
      {bankMismatch && chosen?.institution && (
        <p className="import-warning" role="status">
          <Info size={16} aria-hidden="true" />
          <span>
            {t('import.warning.bank', { bank: bankMismatch, chosen: chosen.institution })}
          </span>
          <button
            className="link-button"
            type="button"
            onClick={() => {
              if (sameBankAccount) {
                setAccountId(sameBankAccount.id);
              } else {
                setNewBank(bankMismatch);
                setAccountId(newAccount);
              }
            }}
          >
            {sameBankAccount
              ? t('import.warning.use', { account: accountLabel(sameBankAccount) })
              : t('import.warning.create', { bank: bankMismatch })}
          </button>
        </p>
      )}
      {cross && crossAccount && (
        <p className="import-warning" role="status">
          <Info size={16} aria-hidden="true" />
          <span>
            {t('import.warning.cross', {
              count: cross.count,
              account: accountLabel(crossAccount),
            })}
          </span>
          <button
            className="link-button"
            type="button"
            onClick={() => setAccountId(crossAccount.id)}
          >
            {t('import.warning.importThere')}
          </button>
        </p>
      )}
      <div className="dialog-actions">
        <button className="button" type="button" onClick={onClose}>
          {t('import.dialog.cancel')}
        </button>
        <button className="button" data-variant="primary" type="submit" disabled={busy}>
          {pending > 0
            ? t('import.dialog.reviewSome', {
                count: result.transactions.length,
                later: pending,
              })
            : t('import.dialog.review')}
        </button>
      </div>
    </form>
  );
}
