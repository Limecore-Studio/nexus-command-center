import { ReactNode } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { Plus, User } from 'lucide-react';
import { hasQuickLog, openQuickLog } from '../lib/quickLogTab';
import { useShellTier } from '../lib/useShell';
import { useTranslation } from 'react-i18next';
import { useSessionStore, userInitials } from '../store/useSessionStore';
import SyncDot from './SyncDot';

interface AppHeaderProps {
  title: string;
  back?: string;
  backLabel?: string;
  action?: ReactNode;
  showAvatar?: boolean;
}

/**
 * AppHeader — the title sits directly on the ground with no frame around it,
 * and a rule underneath separates it from the content instead. That rule is
 * doing the job the old floating-over-a-mesh treatment did, with one line.
 *
 * Neither the back chip nor the avatar takes the accent: they are navigation,
 * not readings.
 */
export default function AppHeader({ title, back, backLabel, action, showAvatar = true }: AppHeaderProps) {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const user = useSessionStore((s) => s.user);
  const initials = userInitials(user);
  // v1.24 (NCC#425): on tablet and desktop the FAB becomes "+ Log" here.
  const { pathname } = useLocation();
  const showLog = useShellTier() !== 'phone' && hasQuickLog(pathname);

  return (
    // v1.2 follow-up — title side gets `flex-1 min-w-0` so it CAN shrink
    // for ellipsis but doesn't get clobbered down to a single letter when
    // the action area is wide (the Finance overview, with 5 action chips,
    // was the offender). Action area is `flex-shrink-0` so it takes only
    // its natural width and stops claiming title space.
    // v1.9 — the gap below the header matches the desktop grid gap, so the
    // first row of cards sits on the same rhythm as every row beneath it.
    // NCC#530: on a subpage the back chip takes width too, so there the actions
    // move to a second line rather than cutting the title ("V…").
    <header className={`flex ${back && action ? 'flex-wrap' : ''} items-center justify-between py-3 mb-3 desktop:mb-4 gap-2 border-b border-border-soft`}>
      <div className={`flex items-center gap-3 min-w-0 ${back && action ? 'flex-auto' : 'flex-1'}`}>
        {back && (
          <button
            onClick={() => navigate(back)}
            className="chip h-8 press-spring flex-shrink-0"
            aria-label={backLabel ?? t('common.back')}
          >
            <span aria-hidden>←</span> {backLabel ?? t('common.back')}
          </button>
        )}
        <h1 className="font-heading font-bold text-xl tracking-tight truncate">{title}</h1>
      </div>
      <div className="flex items-center gap-1.5 flex-shrink-0 ms-auto">
        {action}
        {showLog && (
          <button type="button" className="kit-btn kit-btn--primary" onClick={() => openQuickLog()}>
            <Plus size={18} aria-hidden="true" />
            {t('ql.log')}
          </button>
        )}
        {/* v1.22 (NCC#290): hidden unless something waits or failed. */}
        <SyncDot />
        {showAvatar && (
          <button
            onClick={() => navigate('/settings')}
            className="w-9 h-9 rounded-full bg-surface2 border border-border flex items-center justify-center font-mono text-[0.625rem] font-medium tracking-wider text-text-muted press-spring flex-shrink-0"
            aria-label={t('settings.account')}
          >
            {user ? initials : <User size={18} aria-hidden="true" />}
          </button>
        )}
      </div>
    </header>
  );
}
