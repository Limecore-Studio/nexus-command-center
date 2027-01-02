// NCC#599: v2.2 removed the app's own stock ratings. This clears what they left
// on the device, once: notifications still showing, the stored ratings and
// their history, and their settings. Local only; no account data is touched.
import { Preferences } from '@capacitor/preferences';
import { db } from '../db/database';
import { retireRatingNotifications } from './notifications';

const DONE_KEY = 'nexus.stockRatingsCleared.v1';
const OLD_KEYS = ['insights.lastTechnicalSweep', 'insights.lastFundamentalSweep', 'nexus.insights.lastNotifiedAt'];

export async function clearStockRatings(): Promise<void> {
  if (localStorage.getItem(DONE_KEY)) return;
  await db.ratingHistory.clear();
  await db.insightsScores.clear();
  for (const key of OLD_KEYS) localStorage.removeItem(key);
  await Preferences.remove({ key: 'settings.insights.tab' });
  // Tried again at the next start when the phone did not answer.
  if (await retireRatingNotifications()) localStorage.setItem(DONE_KEY, '1');
}
