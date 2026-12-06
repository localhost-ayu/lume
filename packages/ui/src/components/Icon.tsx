import {
  Banknote,
  Briefcase,
  Car,
  CreditCard,
  Ellipsis,
  Gamepad2,
  Heart,
  Landmark,
  House,
  Laptop,
  Percent,
  PiggyBank,
  Plus,
  Receipt,
  Tag,
  TrendingUp,
  Utensils,
  Wallet,
  type LucideIcon,
} from 'lucide-react';

const icons: Record<string, LucideIcon> = {
  utensils: Utensils,
  car: Car,
  home: House,
  heart: Heart,
  gamepad: Gamepad2,
  ellipsis: Ellipsis,
  briefcase: Briefcase,
  laptop: Laptop,
  receipt: Receipt,
  'trending-up': TrendingUp,
  plus: Plus,
  percent: Percent,
  tag: Tag,
  checking: Wallet,
  credit_card: CreditCard,
  cash: Banknote,
  savings: PiggyBank,
  bank: Landmark,
};

export function Icon({ name, size = 16 }: { name: string | null; size?: number }) {
  const Component = (name && icons[name]) || Tag;
  return <Component size={size} strokeWidth={1.75} aria-hidden="true" />;
}
