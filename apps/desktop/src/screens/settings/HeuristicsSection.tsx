import {
  useCategoryLookup,
  useHeuristicOverrides,
  useHeuristics,
  useSettings,
  useStore,
} from '@lume/ui';

function splitKeywords(text: string): string[] {
  return text.split(',');
}

export function HeuristicsSection() {
  const { t } = useSettings();
  const store = useStore();
  const { categories } = useCategoryLookup();
  const { data: heuristics = [] } = useHeuristics();
  const { data: overrides = {} } = useHeuristicOverrides();
  const rows = heuristics.flatMap((heuristic) => {
    const category = categories.find((item) => item.key === heuristic.categoryKey);
    return category ? [{ heuristic, category }] : [];
  });

  return (
    <section>
      <h2>{t('settings.heuristics')}</h2>
      <p className="muted">{t('settings.heuristics.hint')}</p>
      <ul className="list-editor heuristic-list">
        {rows.map(({ heuristic, category }) => {
          const text = heuristic.keywords.join(', ');
          const edited = heuristic.categoryKey in overrides;
          return (
            <li key={heuristic.categoryKey}>
              <span className="category-dot" style={{ background: category.color }} />
              <span className="theme-name">{category.name}</span>
              <input
                key={text}
                className="input"
                aria-label={t('settings.heuristics.keywords', { name: category.name })}
                defaultValue={text}
                onBlur={(event) => {
                  if (event.target.value !== text) {
                    void store.rules.setHeuristicKeywords(
                      heuristic.categoryKey,
                      splitKeywords(event.target.value),
                    );
                  }
                }}
              />
              {edited && (
                <button
                  className="link-button"
                  type="button"
                  onClick={() => void store.rules.setHeuristicKeywords(heuristic.categoryKey, null)}
                >
                  {t('settings.heuristics.reset')}
                </button>
              )}
            </li>
          );
        })}
      </ul>
    </section>
  );
}
