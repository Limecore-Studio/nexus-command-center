// ─── v1.5 Life Profile store ─────────────────────────────────────────────
//
// Holds the active LifeProfile (which domains feed the Life Score + their
// weights). Offline-first, mirroring the app's other prefs:
//   - localStorage is the instant local cache (works in guest mode / offline)
//   - user_preferences.life_profile (JSONB) is the cross-device source of truth
//     when signed in. On load we read the local cache first (instant), then
//     override from the cloud if a signed-in value exists. On write we persist
//     locally AND upsert to the cloud when signed in.
//
// Validation/auto-balance live in lib/lifeProfile.ts — this store just owns
// persistence + the in-memory copy the UI subscribes to.

import { create } from 'zustand';
import { supabase } from '../lib/supabase';
import { useSessionStore } from './useSessionStore';
import {
  type LifeProfile,
  STUDENT_PROFILE,
  presetKeepingTargets,
  sanitiseLifeProfile,
  validateLifeProfile,
  writtenBeforeBreaks,
} from '../lib/lifeProfile';

const LOCAL_KEY = 'ncc.lifeProfile';
/** NCC#412 — whose profile the local cache holds (a user id; absent for a
 *  guest). "Sign out, keep data" leaves the cache on the device, so the next
 *  account must not inherit its breaks. Cleared with it on a wipe. */
export const LOCAL_OWNER_KEY = 'ncc.lifeProfile.owner';

function readLocal(): LifeProfile {
  try {
    const raw = localStorage.getItem(LOCAL_KEY);
    if (!raw) return { ...STUDENT_PROFILE, domains: { ...STUDENT_PROFILE.domains } };
    return sanitiseLifeProfile(JSON.parse(raw));
  } catch {
    return { ...STUDENT_PROFILE, domains: { ...STUDENT_PROFILE.domains } };
  }
}

function writeLocal(profile: LifeProfile, owner: string | null): void {
  try {
    localStorage.setItem(LOCAL_KEY, JSON.stringify(profile));
    if (owner) localStorage.setItem(LOCAL_OWNER_KEY, owner);
    else localStorage.removeItem(LOCAL_OWNER_KEY);
  } catch {
    /* localStorage unavailable — in-memory copy still drives the UI */
  }
}

function localOwner(): string | null {
  try {
    return localStorage.getItem(LOCAL_OWNER_KEY);
  } catch {
    return null;
  }
}

function currentUserId(): string | null {
  return useSessionStore.getState().user?.id ?? null;
}

interface LifeProfileStore {
  profile: LifeProfile;
  loaded: boolean;

  /** Read the local cache, then override from the cloud if signed in. */
  load: () => Promise<void>;
  /** Validate, persist (local + cloud), and update the in-memory copy.
   *  Returns false (and does NOT persist) if the profile is invalid. */
  setProfile: (profile: LifeProfile) => Promise<boolean>;
  /** Reset to a built-in preset and persist. */
  resetToPreset: (preset: 'student' | 'professional') => Promise<void>;
}

export const useLifeProfileStore = create<LifeProfileStore>((set, get) => ({
  profile: readLocal(),
  loaded: false,

  async load() {
    // Instant: local cache.
    const local = readLocal();
    set({ profile: local });

    // Cloud override when signed in.
    const userId = currentUserId();
    if (userId) {
      try {
        const { data, error } = await supabase
          .from('user_preferences')
          .select('life_profile')
          .eq('user_id', userId)
          .maybeSingle();
        if (!error && data?.life_profile) {
          const cloud = sanitiseLifeProfile(data.life_profile);
          // NCC#412 — a v1.23 device rewrites the whole profile without the
          // breaks it doesn't know. When that happened and this device still
          // holds this user's breaks, keep them and put them back in the cloud.
          const localBreaks = local.breaks ?? [];
          if (writtenBeforeBreaks(data.life_profile) && localBreaks.length > 0 && localOwner() === userId) {
            await get().setProfile({ ...cloud, breaks: localBreaks });
          } else {
            writeLocal(cloud, userId);
            set({ profile: cloud });
          }
        } else if (!error && !data?.life_profile) {
          // v1.6 — back-fill. A signed-in user with NO cloud life_profile but
          // a non-default local one almost certainly set their profile while
          // the session was still resolving (so setProfile only wrote locally,
          // never reaching the cloud). Push the local value up now so it
          // propagates cross-device. Guarded to a configured local profile —
          // we never overwrite cloud with the untouched Student default.
          if (localStorage.getItem(LOCAL_KEY)) {
            await get().setProfile(local);
          }
        }
      } catch (e) {
        console.warn('[life-profile] cloud load failed:', (e as Error).message);
      }
    }
    set({ loaded: true });
  },

  async setProfile(profile) {
    if (!validateLifeProfile(profile).valid) return false;
    const userId = currentUserId();
    writeLocal(profile, userId);
    set({ profile });

    if (userId) {
      try {
        const { error } = await supabase.from('user_preferences').upsert(
          {
            user_id: userId,
            life_profile: profile,
            updated_at: new Date().toISOString(),
          },
          { onConflict: 'user_id' },
        );
        if (error) console.warn('[life-profile] cloud write failed:', error.message);
      } catch (e) {
        console.warn('[life-profile] cloud write threw:', (e as Error).message);
      }
    }
    return true;
  },

  async resetToPreset(preset) {
    // NCC#363 — a preset changes the domain mix, not the user's targets.
    await get().setProfile(presetKeepingTargets(preset, get().profile));
  },
}));
