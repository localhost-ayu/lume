export type Screen = 'home' | 'transactions' | 'settings';

export type MonthNavigation = {
  range: { start: string; end: string };
  isCurrent: boolean;
  previous: () => void;
  next: () => void;
  reset: () => void;
};
