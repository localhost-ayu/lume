export type Screen =
  'home' | 'transactions' | 'inbox' | 'review' | 'settings' | 'close' | 'recurrences';

export type MonthNavigation = {
  range: { start: string; end: string };
  isCurrent: boolean;
  previous: () => void;
  next: () => void;
  reset: () => void;
};
