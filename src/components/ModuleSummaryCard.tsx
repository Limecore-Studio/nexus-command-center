import { ReactNode } from 'react';
import { useNavigate } from 'react-router-dom';
import Glyph from './Glyph';

const DOT = { ok: 'bg-success', warn: 'bg-warning', danger: 'bg-danger', muted: 'bg-text-faint' } as const;

interface ModuleSummaryCardProps {
  title: string;
  /** A Glyph name (see components/Glyph.tsx), not a character. */
  icon: string;
  tag?: string;
  /** v1.24 (E7): the status dot's tone; the word carries the meaning. */
  tone?: 'ok' | 'warn' | 'danger' | 'muted';
  to: string;
  /** NCC#462: half width on a phone; the status word drops out. */
  compact?: boolean;
  children: ReactNode;
  /** A row under the card's own button ("Show 3 more"). */
  more?: ReactNode;
}

/**
 * The Dashboard's primary visual, repeated 5–6 times, so it carries the look
 * more than any other component. Flat panel, rule, micro-label tag chip, and a
 * stroke icon that takes its colour from the row rather than from the
 * platform's emoji font.
 */
export default function ModuleSummaryCard({ title, icon, tag, tone = 'muted', to, compact = false, children, more }: ModuleSummaryCardProps) {
  const navigate = useNavigate();
  return (
    <div className="panel flex flex-col w-full">
    <button
      type="button"
      onClick={() => navigate(to)}
      className="p-4 text-start press-spring flex flex-col flex-1 min-h-[124px] w-full"
    >
      {/* A half-width card wraps its title rather than squeezing it (NCC#526). */}
      <div className="flex flex-wrap items-center justify-between gap-x-2 gap-y-1 mb-2">
        <span className="min-w-0 font-heading font-semibold text-sm flex items-center gap-2">
          <Glyph name={icon} size={15} className="shrink-0 text-text-muted" /> {title}
        </span>
        {tag && !compact && (
          // v1.24 (E7): status as text (dot + word), not an outline chip
          // that looked tappable and did nothing.
          <span className="inline-flex items-center gap-1.5 text-xs text-text-muted whitespace-nowrap">
            <span aria-hidden className={`w-1.5 h-1.5 rounded-full ${DOT[tone]}`} />
            {tag}
          </span>
        )}
      </div>
      <div className="space-y-1.5 flex-1 flex flex-col justify-center">{children}</div>
    </button>
    {more && <div className="card-more">{more}</div>}
    </div>
  );
}
