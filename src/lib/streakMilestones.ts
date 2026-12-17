/** The streak lengths that trigger a one-off celebration notification.
 *  #392: its own module so the habits store (startup) doesn't pull in
 *  habitMessages' message text, which only the lazy habitReminders needs. */
export const STREAK_MILESTONES = [7, 30, 100, 365] as const;
