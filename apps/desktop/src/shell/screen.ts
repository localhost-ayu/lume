export type Screen =
  | 'home'
  | 'transactions'
  | 'inbox'
  | 'review'
  | 'settings'
  | 'close'
  | 'recurrences'
  | 'accounts'
  | 'tags'
  | 'rules'
  | 'transfers'
  | 'backup'
  | 'detail'
  | 'search'
  | 'reports'
  | 'profile';

export type MonthNavigation = {
  range: { start: string; end: string };
  isCurrent: boolean;
  previous: () => void;
  next: () => void;
  reset: () => void;
};
