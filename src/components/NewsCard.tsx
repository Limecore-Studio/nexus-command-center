// Compact market-news feed. Reads from useFinanceStore.marketNews which is
// populated on every portfolio refresh (6h cache). Renders top 5; each
// tap routes through openExternalUrl which uses Chrome Custom Tabs on
// native + window.open on web. As of v1.3 this card is the sole in-app
// news surface — the standalone /finance/news screen was retired in the
// scope reduction (BUG-17); the card lives under Finance → Portfolio.

import { useTranslation } from 'react-i18next';
import { useFinanceStore } from '../store/useFinanceStore';
import { openExternalUrl } from '../lib/openExternal';
import { timeAgo } from '../i18n/lazy/ui'; // + ui.news.* (NCC#373)

export default function NewsCard() {
  const { t } = useTranslation();
  const news = useFinanceStore((s) => s.marketNews);
  if (news.length === 0) return null;
  return (
    <div className="card">
      <div className="flex items-center justify-between gap-2 mb-3">
        <span className="font-heading font-semibold text-sm min-w-0">{t('ui.news.title')}</span>
        <span className="text-[0.5625rem] uppercase tracking-wider text-text-muted flex-shrink-0">
          {t('ui.news.count', { count: news.length })}
        </span>
      </div>
      <div className="space-y-2">
        {news.slice(0, 5).map((n) => (
          <button
            key={n.id}
            onClick={() => openExternalUrl(n.url)}
            className="block w-full text-start py-1.5 border-b border-border/40 last:border-0 active:bg-surface2/50 rounded-sm"
          >
            <div className="text-xs font-medium leading-snug line-clamp-2">{n.headline}</div>
            <div className="text-[0.625rem] text-text-muted mt-0.5">
              {n.source} · {timeAgo(n.datetime)}
            </div>
          </button>
        ))}
      </div>
    </div>
  );
}
