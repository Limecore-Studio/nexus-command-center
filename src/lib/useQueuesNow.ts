import { useSessionStore } from '../store/useSessionStore';
import { useSyncStore } from '../store/useSyncStore';

/** True when what is saved now waits to be sent: signed in and offline. A
 *  guest's rows are not queued for anything (NCC#526). */
export function useQueuesNow(): boolean {
  const signedIn = useSessionStore((s) => !!s.user);
  const online = useSyncStore((s) => s.isOnline);
  return signedIn && !online;
}
