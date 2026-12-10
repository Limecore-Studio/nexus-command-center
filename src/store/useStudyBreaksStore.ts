// v1.24 (NCC#379) — StudyDesk's breaks for the Life page, in memory only
// (see lib/studyBreaks.ts). Keyed by user, so a sign-out or account switch
// never shows one account's breaks to the next.
import { create } from 'zustand';
import { fetchStudyBreaks, type StudyDeskBreak } from '../lib/studyBreaks';

interface StudyBreaksState {
  userId: string | null;
  breaks: StudyDeskBreak[];
  /** Read this user's breaks; with no user, clears them. */
  load: (userId: string | null) => Promise<void>;
}

export const useStudyBreaksStore = create<StudyBreaksState>((set, get) => ({
  userId: null,
  breaks: [],
  async load(userId) {
    if (!userId) {
      set({ userId: null, breaks: [] });
      return;
    }
    // A different account's rows go before the read, not after it.
    if (get().userId !== userId) set({ userId, breaks: [] });
    const breaks = await fetchStudyBreaks(userId);
    if (get().userId === userId) set({ breaks });
  },
}));
