import { useEffect, useRef, useState, type ReactNode } from 'react';
import { renewFailedParts } from '../lib/homeLazy';
import { buildReport, sendReport } from '../lib/errorReports';
import { SheetBoundary } from './SheetBoundary';

// As the app-wide ErrorBoundary: sendReport sends nothing unless error reports
// are switched on in Settings (and never for a guest).
const report = (error: unknown) => void sendReport(buildReport(error));

/** NCC#484: a part of Home whose chunk fails to load (or that throws) is left
 *  out, the rest of Home stays, and the error is reported. It is tried again
 *  when Home is opened again and when the browser comes back online (NCC#510). */
export default function HomePart({ children }: { children: ReactNode }) {
  // Before the children render, so a part that failed earlier loads afresh.
  const [attempt, setAttempt] = useState(() => (renewFailedParts(), 0));
  const failed = useRef(false);
  useEffect(() => {
    const retry = () => {
      if (!failed.current) return;
      failed.current = false;
      renewFailedParts();
      setAttempt((a) => a + 1);
    };
    window.addEventListener('online', retry);
    return () => window.removeEventListener('online', retry);
  }, []);
  const onFail = (error: unknown) => {
    failed.current = true;
    report(error);
  };
  return <SheetBoundary key={attempt} onFail={onFail}>{children}</SheetBoundary>;
}
