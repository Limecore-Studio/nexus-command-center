// v2 polish (NCC#526, NCC-2) — "Show N more" at the foot of a Home card: the
// rest opens in place, and the row becomes "Show less".

import { useTranslation } from 'react-i18next';
import { ChevronDown, ChevronUp } from 'lucide-react';
import '../i18n/lazy/home';
import './today.css';

export default function ShowMore({ count, open, onToggle }: { count: number; open: boolean; onToggle: () => void }) {
  const { t } = useTranslation();
  const Chevron = open ? ChevronUp : ChevronDown;
  return (
    <button type="button" className="today-more" aria-expanded={open} onClick={onToggle}>
      <span>{open ? t('home.showLess') : t('home.showMore', { count })}</span>
      <Chevron size={18} aria-hidden="true" />
    </button>
  );
}
