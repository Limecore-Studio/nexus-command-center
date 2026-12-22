import { create } from 'zustand';
import { db } from '../db/database';
import { WorkoutSession, WorkoutSet, WorkoutType } from '../types/fitness';
import { generateId } from '../utils/uuid';
import { localDateKey } from '../utils/formatters';

interface FitnessStore {
  sessions: (WorkoutSession & { sets: WorkoutSet[] })[];
  todaySession: (WorkoutSession & { sets: WorkoutSet[] }) | null;

  load: () => Promise<void>;
  startOrGetTodaySession: (type: WorkoutType) => Promise<string>;
  addSet: (sessionId: string, s: Omit<WorkoutSet, 'id' | 'sessionId' | 'createdAt'>) => Promise<void>;
  updateSet: (id: string, patch: Partial<WorkoutSet>) => Promise<void>;
  deleteSet: (id: string) => Promise<void>;
  deleteSession: (id: string) => Promise<void>;
}

const today = () => localDateKey(new Date());

export const useFitnessStore = create<FitnessStore>((set, get) => ({
  sessions: [],
  todaySession: null,

  async load() {
    // v1.18.1 (NCC#153): every session, newest first. This list was capped
    // at 20, and goals (workout_count, lift_pr), Year Review, Life and the
    // weekly review all read it: a "30 workouts" goal stopped at 20 and an
    // older PR read as 0. Nothing renders the list itself. The sets come in
    // one query rather than one per session, since the list is no longer short.
    const sessions = await db.workoutSessions.orderBy('date').reverse().toArray();
    const setsBySession = new Map<string, WorkoutSet[]>();
    const allSets = await db.workoutSets.where('sessionId').anyOf(sessions.map((s) => s.id)).toArray();
    for (const set of allSets) {
      const list = setsBySession.get(set.sessionId);
      if (list) list.push(set);
      else setsBySession.set(set.sessionId, [set]);
    }
    const enriched = sessions.map((s) => ({ ...s, sets: setsBySession.get(s.id) ?? [] }));
    const todays = enriched.find((s) => s.date === today()) ?? null;

    set({ sessions: enriched, todaySession: todays });
  },

  async startOrGetTodaySession(type) {
    const existing = get().todaySession;
    if (existing && existing.sessionType === type) return existing.id;

    const id = generateId();
    const session: WorkoutSession = {
      id,
      sessionType: type,
      date: today(),
      sets: [],
      syncStatus: 'pending',
      createdAt: new Date().toISOString(),
    };
    await db.workoutSessions.add(session);
    set({ todaySession: { ...session, sets: [] } });
    await get().load();
    return id;
  },

  async addSet(sessionId, s) {
    const newSet: WorkoutSet = {
      ...s,
      id: generateId(),
      sessionId,
      createdAt: new Date().toISOString(),
    };
    await db.workoutSets.add(newSet);
    await get().load();
  },

  async updateSet(id, patch) {
    const existing = await db.workoutSets.get(id);
    if (!existing) return;
    const updated: WorkoutSet = { ...existing, ...patch, id };
    await db.workoutSets.put(updated);
    await get().load();
  },

  async deleteSet(id) {
    await db.workoutSets.delete(id);
    await get().load();
  },

  async deleteSession(id) {
    const sets = await db.workoutSets.where('sessionId').equals(id).toArray();
    await Promise.all(sets.map((s) => db.workoutSets.delete(s.id)));
    await db.workoutSessions.delete(id);
    await get().load();
  },
}));
