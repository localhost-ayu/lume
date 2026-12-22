export type Screen =
  | 'home'
  | 'transactions'
  | 'inbox'
  | 'review'
  | 'settings'
  | 'close'
  | 'recurrences'
  | 'plan'
  | 'accounts'
  | 'tags'
  | 'rules'
  | 'transfers'
  | 'backup'
  | 'detail'
  | 'search'
  | 'reports'
  | 'profile'
  | 'sync';

export type MonthNavigation = {
  range: { start: string; end: string };
  isCurrent: boolean;
  previous: () => void;
  next: () => void;
  reset: () => void;
};
