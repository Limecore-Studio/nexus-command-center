import type { ReactNode } from 'react';
import { buildReport, sendReport } from '../lib/errorReports';
import { SheetBoundary } from './SheetBoundary';

// As the app-wide ErrorBoundary: sendReport sends nothing unless error reports
// are switched on in Settings (and never for a guest).
const report = (error: unknown) => void sendReport(buildReport(error));

/** NCC#484: a part of Home whose chunk fails to load (or that throws) is left
 *  out, the rest of Home stays, and the error is reported. */
export default function HomePart({ children }: { children: ReactNode }) {
  return <SheetBoundary onFail={report}>{children}</SheetBoundary>;
}
