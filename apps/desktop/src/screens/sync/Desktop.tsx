import type { ChangePackage, PackageProblem } from '@lume/db';
import {
  normalizeInviteCode,
  problemOf,
  serverUrl,
  useSettings,
  useSync,
  useSyncFiles,
  type ServerDevice,
  type SyncProblem,
} from '@lume/ui';
import { ArrowDownToLine, ArrowUpFromLine, RefreshCw } from 'lucide-react';
import { useCallback, useEffect, useRef, useState } from 'react';
import { useSaveExport } from '../../data/useSaveExport';
import { useToast } from '../../shell/useToast';

type Props = { onBack: () => void };

type Invite = { code: string; expiresAt: string; devices: number };

function useWhen() {
  const { settings } = useSettings();
  return useCallback(
    (at: string) =>
      new Date(at).toLocaleString(settings.locale, {
        day: '2-digit',
        month: 'short',
        hour: '2-digit',
        minute: '2-digit',
      }),
    [settings.locale],
  );
}

export function SyncDesktop({ onBack }: Props) {
  const { t } = useSettings();
  const sync = useSync();
  const files = useSyncFiles();
  const when = useWhen();
  const latestPeer = files.status?.peers[0];
  const config = sync.config;

  const status = config
    ? config.lastError
      ? t(`sync.problem.${config.lastError as SyncProblem}`)
      : config.lastSyncAt
        ? t('sync.status.synced', { when: when(config.lastSyncAt) })
        : t('sync.status.on')
    : latestPeer
      ? t('sync.status.received', { when: when(latestPeer.updatedAt) })
      : t('sync.status.never');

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
        <div className="backup-status">
          {config && !config.lastError && <span className="backup-pulse" aria-hidden="true" />}
          <span className="muted">{status}</span>
          {config && (
            <button
              className="button sync-now"
              data-variant="ink"
              type="button"
              disabled={sync.busy}
              onClick={() => void sync.syncNow().catch(() => undefined)}
            >
              <RefreshCw size={16} aria-hidden="true" data-spinning={sync.busy || undefined} />
              {t('sync.now')}
            </button>
          )}
        </div>
      </header>

      <div className="backup-layout">
        {sync.loading ? null : config ? <SpacePanel sync={sync} /> : <ConnectPanel sync={sync} />}
        <FilePanel files={files} />
      </div>
    </div>
  );
}

type SyncApi = ReturnType<typeof useSync>;

function ConnectPanel({ sync }: { sync: SyncApi }) {
  const { t } = useSettings();
  const [url, setUrl] = useState('');
  const [name, setName] = useState(t('sync.server.defaultName'));
  const [mode, setMode] = useState<'create' | 'join'>('create');
  const [code, setCode] = useState('');
  const [problem, setProblem] = useState<SyncProblem | null>(null);
  const [working, setWorking] = useState(false);

  async function submit() {
    const address = serverUrl(url);
    if (!address) {
      setProblem('url');
      return;
    }
    const invite = normalizeInviteCode(code);
    if (mode === 'join' && !invite) {
      setProblem('invite');
      return;
    }
    setProblem(null);
    setWorking(true);
    try {
      if (mode === 'join' && invite) {
        await sync.join(address, invite, name.trim() || t('sync.server.defaultName'));
      } else {
        await sync.create(address, name.trim() || t('sync.server.defaultName'));
      }
    } catch (error) {
      console.error(error);
      setProblem(problemOf(error));
    } finally {
      setWorking(false);
    }
  }

  return (
    <section className="sync-files sync-main" aria-labelledby="sync-connect-title">
      <h2 id="sync-connect-title">{t('sync.server.title')}</h2>
      <p className="muted">{t('sync.server.lede')}</p>
      <form
        className="sync-form"
        onSubmit={(event) => {
          event.preventDefault();
          void submit();
        }}
      >
        <label className="sync-field">
          <span>{t('sync.server.url')}</span>
          <input
            className="input"
            value={url}
            placeholder="lume-sync.seu-nome.workers.dev"
            spellCheck={false}
            autoComplete="off"
            onChange={(event) => setUrl(event.target.value)}
          />
        </label>
        <label className="sync-field">
          <span>{t('sync.server.name')}</span>
          <input
            className="input"
            value={name}
            maxLength={60}
            onChange={(event) => setName(event.target.value)}
          />
        </label>
        <div className="profile-choice" role="radiogroup" aria-label={t('sync.server.how')}>
          {(['create', 'join'] as const).map((option) => (
            <button
              key={option}
              type="button"
              role="radio"
              aria-checked={mode === option}
              onClick={() => setMode(option)}
            >
              {t(`sync.server.mode.${option}`)}
            </button>
          ))}
        </div>
        {mode === 'join' ? (
          <>
            <label className="sync-field">
              <span>{t('sync.server.code')}</span>
              <input
                className="input sync-code-input tabular"
                value={code}
                placeholder="XXXXX-XXXXX"
                spellCheck={false}
                autoComplete="off"
                onChange={(event) => setCode(event.target.value)}
              />
            </label>
            <p className="muted">{t('sync.server.joinNote')}</p>
          </>
        ) : (
          <p className="muted">{t('sync.server.createNote')}</p>
        )}
        <div>
          <button className="button" data-variant="primary" type="submit" disabled={working}>
            {working
              ? t('sync.server.working')
              : mode === 'join'
                ? t('sync.server.join')
                : t('sync.server.create')}
          </button>
        </div>
      </form>
      {problem && (
        <p className="error-text" role="alert">
          {t(`sync.problem.${problem}`)}
        </p>
      )}
      <p className="muted sync-note">{t('sync.server.privacy')}</p>
    </section>
  );
}

function SpacePanel({ sync }: { sync: SyncApi }) {
  const { t } = useSettings();
  const toast = useToast();
  const when = useWhen();
  const [devices, setDevices] = useState<ServerDevice[] | null>(null);
  const [problem, setProblem] = useState<SyncProblem | null>(null);
  const [invite, setInvite] = useState<Invite | null>(null);
  const [now, setNow] = useState(() => Date.now());
  const { devices: loadDevices } = sync;
  const lastSyncAt = sync.config?.lastSyncAt;
  const revoked = sync.config?.lastError === 'auth';

  const refresh = useCallback(() => {
    loadDevices().then(
      (list) => {
        setDevices(list);
        setProblem(null);
        setInvite((current) => (current && list.length > current.devices ? null : current));
      },
      (error: unknown) => setProblem(problemOf(error)),
    );
  }, [loadDevices]);

  useEffect(() => {
    refresh();
  }, [refresh, lastSyncAt]);

  useEffect(() => {
    if (!invite) {
      return;
    }
    const timer = window.setInterval(() => setNow(Date.now()), 1000);
    const poll = window.setInterval(refresh, 5000);
    return () => {
      window.clearInterval(timer);
      window.clearInterval(poll);
    };
  }, [invite, refresh]);

  const secondsLeft = invite
    ? Math.max(0, Math.round((new Date(invite.expiresAt).getTime() - now) / 1000))
    : 0;

  async function makeInvite() {
    try {
      setInvite({ ...(await sync.invite()), devices: devices?.length ?? 0 });
      setNow(Date.now());
    } catch (error) {
      setProblem(problemOf(error));
    }
  }

  async function turnOff(device: ServerDevice) {
    try {
      await sync.remove(device.id);
      toast({ message: t('sync.devices.removed', { name: device.name }) });
      refresh();
    } catch (error) {
      setProblem(problemOf(error));
    }
  }

  return (
    <section className="sync-files sync-main" aria-labelledby="sync-space-title">
      <h2 id="sync-space-title">{t('sync.devices.title')}</h2>
      {revoked ? (
        <p className="muted">{t('sync.devices.revoked')}</p>
      ) : devices === null ? (
        <p className="muted">
          {problem ? t(`sync.problem.${problem}`) : t('sync.devices.loading')}
        </p>
      ) : (
        <ul className="sync-devices">
          {devices.map((device) => (
            <li key={device.id} data-off={device.revokedAt ? 'true' : undefined}>
              <span className="sync-device-name">{device.name}</span>
              <span className="muted">
                {device.current
                  ? t('sync.devices.this')
                  : device.revokedAt
                    ? t('sync.devices.off')
                    : t('sync.devices.seen', { when: when(device.lastSeenAt) })}
              </span>
              {!device.current && !device.revokedAt && (
                <button className="link-button" type="button" onClick={() => void turnOff(device)}>
                  {t('sync.devices.turnOff')}
                </button>
              )}
            </li>
          ))}
        </ul>
      )}
      {problem && devices !== null && (
        <p className="error-text" role="alert">
          {t(`sync.problem.${problem}`)}
        </p>
      )}

      {!revoked &&
        (invite && secondsLeft > 0 ? (
          <div className="sync-invite" aria-live="polite">
            <span className="muted">{t('sync.invite.lede')}</span>
            <strong className="sync-code tabular">{invite.code}</strong>
            <span className="muted tabular">
              {t('sync.invite.left', {
                time: `${Math.floor(secondsLeft / 60)}:${String(secondsLeft % 60).padStart(2, '0')}`,
              })}
            </span>
          </div>
        ) : (
          <div>
            <button
              className="button"
              data-variant="ghost-border"
              type="button"
              onClick={() => void makeInvite()}
            >
              {t('sync.invite.make')}
            </button>
          </div>
        ))}

      <div className="sync-leave">
        <button className="link-button" type="button" onClick={() => void sync.leave()}>
          {t('sync.leave')}
        </button>
        <span className="muted">{t('sync.leaveHint')}</span>
      </div>
    </section>
  );
}

function FilePanel({ files }: { files: ReturnType<typeof useSyncFiles> }) {
  const { t } = useSettings();
  const toast = useToast();
  const saveExport = useSaveExport();
  const inputRef = useRef<HTMLInputElement>(null);
  const [pending, setPending] = useState<ChangePackage | null>(null);
  const [problem, setProblem] = useState<PackageProblem | 'apply' | null>(null);
  const [busy, setBusy] = useState(false);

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
    <aside className="sync-side" aria-labelledby="sync-files-title">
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
    </aside>
  );
}
