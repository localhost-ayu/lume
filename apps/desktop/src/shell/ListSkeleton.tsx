import { useSettings } from '@lume/ui';

const widths = ['100%', '92%', '84%'];

export function ListSkeleton({ rows = 6, height = 44 }: { rows?: number; height?: number }) {
  const { t } = useSettings();
  return (
    <div className="list-skeleton" role="status" aria-busy="true" aria-label={t('app.loading')}>
      {Array.from({ length: rows }, (_, index) => (
        <div key={index} className="skeleton" style={{ height, width: widths[index % 3] }} />
      ))}
    </div>
  );
}
