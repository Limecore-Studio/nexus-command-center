import { useEffect, useState } from 'react';
import { localDateKey } from '../utils/formatters';

/** Today's local date key. Re-renders the caller when the day has changed:
 *  at midnight, and when the app comes back to the front (timers do not run
 *  while Android has it paused). */
export function useToday(): string {
  const [day, setDay] = useState(() => localDateKey(new Date()));
  useEffect(() => {
    let timer: ReturnType<typeof setTimeout>;
    const check = () => {
      clearTimeout(timer);
      const now = new Date();
      setDay(localDateKey(now));
      timer = setTimeout(check, new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1).getTime() - now.getTime() + 500);
    };
    const onVisible = () => { if (document.visibilityState === 'visible') check(); };
    check();
    document.addEventListener('visibilitychange', onVisible);
    window.addEventListener('focus', check);
    return () => {
      clearTimeout(timer);
      document.removeEventListener('visibilitychange', onVisible);
      window.removeEventListener('focus', check);
    };
  }, []);
  return day;
}
