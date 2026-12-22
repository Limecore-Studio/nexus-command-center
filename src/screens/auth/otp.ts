// The emailed code, shared by Signup and the password reset in Login.
import { useCallback, useEffect, useState } from 'react';

// AUTH-2 — confirmation-code bounds, ported from StudyDesk's AuthGate.
//
// Supabase's Mailer OTP Length is a project setting with a documented range of
// 6-10, and this project emits 8. The range is accepted on purpose: StudyDesk's
// first version assumed 6, which left the input physically unable to hold a
// valid code (fixed in 1.6.2), and pinning it to 8 would only defer the same
// failure to the next time that setting changes.
export const OTP_MIN = 6;
export const OTP_MAX = 10;

const RESEND_COOLDOWN_S = 60;

/** Seconds until another code can be asked for, and what starts the count. */
export function useResendCountdown(): [number, () => void] {
  const [left, setLeft] = useState(0);
  // Interval rather than a timeout chain so a re-render can't orphan a pending
  // tick, and it clears itself the moment the count hits 0.
  useEffect(() => {
    if (left <= 0) return;
    const id = setInterval(() => setLeft((s) => (s <= 1 ? 0 : s - 1)), 1000);
    return () => clearInterval(id);
  }, [left]);
  return [left, useCallback(() => setLeft(RESEND_COOLDOWN_S), [])];
}
