import { classifyWriteError, errorText } from '@lume/db';
import { useLiveQuery, useSettings } from '@lume/ui';
import { ShieldCheck, TriangleAlert } from 'lucide-react';
import { useState } from 'react';
import { formatDate } from '../../format';

export function CommitFailure({
  error,
  batchId,
  rowCount,
  retrying,
  onRetry,
  onOpenBackups,
}: {
  error: unknown;
  batchId: string;
  rowCount: number;
  retrying: boolean;
  onRetry: () => void;
  onOpenBackups: () => void;
}) {
  const { t, settings } = useSettings();
  const [details, setDetails] = useState(false);
  const [copied, setCopied] = useState(false);
  const { data: backups = [] } = useLiveQuery('backups:list', (s) => s.backups.list());
  const last = backups[0];
  const lastLabel = last
    ? `${formatDate(last.createdAt.slice(0, 10), settings.locale)}, ${new Intl.DateTimeFormat(
        settings.locale,
        { hour: '2-digit', minute: '2-digit' },
      ).format(new Date(last.createdAt))}`
    : null;
  const technical = [
    errorText(error),
    `commit import_batch ${batchId} · ${rowCount} rows`,
    navigator.userAgent,
  ].join('\n');

  return (
    <section className="commit-failure" role="alert" aria-labelledby="commit-failure-title">
      <span className="commit-failure-icon" aria-hidden="true">
        <TriangleAlert size={22} />
      </span>
      <h2 id="commit-failure-title" className="import-state-title">
        {t('review.failure.title')}
      </h2>
      <p className="muted import-state-body">
        {t(`review.failure.cause.${classifyWriteError(error)}`)}
      </p>
      <div className="commit-failure-safe">
        <p>
          <ShieldCheck size={16} aria-hidden="true" />
          {t('review.failure.safe')}
        </p>
        <p className="muted">
          {t('review.failure.rows', { count: rowCount })}{' '}
          {lastLabel ? t('review.failure.backup', { when: lastLabel }) : ''}
        </p>
      </div>
      <div className="commit-failure-actions">
        <button
          className="button"
          data-variant="primary"
          type="button"
          disabled={retrying}
          onClick={onRetry}
        >
          {t(retrying ? 'review.failure.retrying' : 'review.failure.retry')}
        </button>
        <button className="button" type="button" onClick={onOpenBackups}>
          {t('review.failure.backups')}
        </button>
        <button
          className="button"
          type="button"
          aria-expanded={details}
          onClick={() => setDetails(!details)}
        >
          {t('review.failure.details')}
        </button>
      </div>
      {details && (
        <div className="commit-failure-details">
          <pre className="tabular">{technical}</pre>
          <button
            className="button"
            type="button"
            onClick={async () => {
              await navigator.clipboard.writeText(technical);
              setCopied(true);
            }}
          >
            {t(copied ? 'review.failure.copied' : 'review.failure.copy')}
          </button>
        </div>
      )}
    </section>
  );
}
