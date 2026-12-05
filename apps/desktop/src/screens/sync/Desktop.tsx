import type { ChangePackage, PackageProblem } from '@lume/db';
import { useSettings, useSyncFiles } from '@lume/ui';
import { ArrowDownToLine, ArrowUpFromLine } from 'lucide-react';
import { useRef, useState } from 'react';
import { useSaveExport } from '../../data/useSaveExport';
import { useToast } from '../../shell/useToast';

type Props = { onBack: () => void };

function shortDevice(id: string): string {
  return id.slice(-6).toUpperCase();
}

export function SyncDesktop({ onBack }: Props) {
  const { t, settings } = useSettings();
  const toast = useToast();
  const saveExport = useSaveExport();
  const files = useSyncFiles();
  const inputRef = useRef<HTMLInputElement>(null);
  const [pending, setPending] = useState<ChangePackage | null>(null);
  const [problem, setProblem] = useState<PackageProblem | 'apply' | null>(null);
  const [busy, setBusy] = useState(false);
  const locale = settings.locale;
  const peers = files.status?.peers ?? [];
  const latest = peers[0];

  const when = (at: string) =>
    new Date(at).toLocaleString(locale, {
      day: '2-digit',
      month: 'short',
      hour: '2-digit',
      minute: '2-digit',
    });

  async function apply(pkg: ChangePackage, join: boolean) {
    setBusy(true);
    try {
      const result = await files.apply(pkg, join);
      setPending(null);
      toast({
        message:
          result.applied === 0
            ? t('sync.file.nothingNew')
            : t('sync.file.applied', { count: result.applied }),
      });
    } catch (error) {
      console.error(error);
      setProblem('apply');
    } finally {
      setBusy(false);
    }
  }

  async function pick(file: File | undefined) {
    if (!file) {
      return;
    }
    setProblem(null);
    const parsed = files.read(await file.text());
    if (!parsed.ok) {
      setProblem(parsed.problem);
      return;
    }
    if (files.needsJoin) {
      setPending(parsed.package);
    } else {
      await apply(parsed.package, false);
    }
  }

  return (
    <div className="page sync-screen">
      <header className="screen-hero backup-hero">
        <div>
          <p className="crumbs muted">
            <button className="link-button" type="button" onClick={onBack}>
              {t('nav.settings')}
            </button>{' '}
            / {t('sync.crumb')}
          </p>
          <h1 className="screen-heading">{t('sync.heading')}</h1>
        </div>
        <p className="backup-status muted">
          {latest
            ? t('sync.status.received', { when: when(latest.updatedAt), count: peers.length })
            : t('sync.status.never')}
        </p>
      </header>

      <div className="backup-layout">
        <section className="sync-files" aria-labelledby="sync-files-title">
          <h2 id="sync-files-title">{t('sync.file.title')}</h2>
          <p className="muted">{t('sync.file.lede')}</p>
          <div className="sync-steps">
            <div className="sync-step">
              <ArrowUpFromLine size={20} aria-hidden="true" />
              <div>
                <h3>{t('sync.file.out')}</h3>
                <p className="muted">{t('sync.file.outHint')}</p>
              </div>
              <button
                className="button"
                data-variant="ink"
                type="button"
                onClick={() => void saveExport(files.exportChanges)}
              >
                {t('sync.file.export')}
              </button>
            </div>
            <div className="sync-step">
              <ArrowDownToLine size={20} aria-hidden="true" />
              <div>
                <h3>{t('sync.file.in')}</h3>
                <p className="muted">{t('sync.file.inHint')}</p>
              </div>
              <button
                className="button"
                data-variant="ghost-border"
                type="button"
                disabled={busy}
                onClick={() => inputRef.current?.click()}
              >
                {t('sync.file.import')}
              </button>
              <input
                ref={inputRef}
                type="file"
                accept=".lumesync,.json"
                hidden
                onChange={(event) => {
                  void pick(event.target.files?.[0]);
                  event.target.value = '';
                }}
              />
            </div>
          </div>
          {pending && (
            <div className="sync-join" role="alertdialog" aria-labelledby="sync-join-title">
              <h3 id="sync-join-title">{t('sync.join.title')}</h3>
              <p className="muted">{t('sync.join.body')}</p>
              <div className="sync-join-actions">
                <button
                  className="button"
                  data-variant="primary"
                  type="button"
                  disabled={busy}
                  onClick={() => void apply(pending, true)}
                >
                  {t('sync.join.confirm')}
                </button>
                <button className="button" type="button" onClick={() => setPending(null)}>
                  {t('sync.join.cancel')}
                </button>
              </div>
            </div>
          )}
          {problem && (
            <p className="error-text" role="alert">
              {t(`sync.file.problem.${problem}`)}
            </p>
          )}
          <p className="muted sync-note">{t('sync.file.note')}</p>
        </section>

        <aside className="sync-side" aria-labelledby="sync-devices-title">
          <h2 id="sync-devices-title">{t('sync.devices.title')}</h2>
          <ul className="sync-devices">
            <li>
              <span className="sync-device-id tabular">{shortDevice(files.deviceId)}</span>
              <span>{t('sync.devices.this')}</span>
            </li>
            {peers.map((peer) => (
              <li key={peer.deviceId}>
                <span className="sync-device-id tabular">{shortDevice(peer.deviceId)}</span>
                <span className="muted">
                  {t('sync.devices.lastFrom', { when: when(peer.updatedAt) })}
                </span>
              </li>
            ))}
          </ul>
          {peers.length === 0 && <p className="muted">{t('sync.devices.empty')}</p>}
        </aside>
      </div>
    </div>
  );
}
