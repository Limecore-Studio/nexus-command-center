// v1.22 (limecore#131) — the "Open in StudyDesk / LimeLog" row at the foot of a
// card that shows that app's data. lib/suiteApps loads on the first tap.
// v2.1: a full-width row under a hairline, not a chip whose text wrapped.
import type { ReactNode } from 'react';
import { ExternalLink } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import type { SuiteApp } from '../lib/suiteApps';

interface SuiteAppLinkProps {
  app: SuiteApp;
  route: string;
  /** Shown instead of the label, when a line of the card is itself the link. */
  children?: ReactNode;
}

export default function SuiteAppLink({ app, route, children }: SuiteAppLinkProps) {
  const { t } = useTranslation();
  const label = t(app === 'studydesk' ? 'suite.openStudyDesk' : 'suite.openLimeLog');
  return (
    <button
      type="button"
      className={children ? 'app-link app-link--line' : 'app-link'}
      onClick={(e) => {
        e.stopPropagation();
        void import('../lib/suiteApps').then((m) => m.openInSuiteApp(app, route));
      }}
    >
      {children ? <>{children}<span className="sr-only">{label}</span></> : <span className="min-w-0">{label}</span>}
      <ExternalLink size={14} className="rtl-mirror shrink-0" aria-hidden="true" />
    </button>
  );
}
