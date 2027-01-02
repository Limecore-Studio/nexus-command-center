import { SyncStatus } from './finance';

export type TaskPriority = 'high' | 'medium' | 'low';
export type TaskCategory = 'study' | 'personal' | 'finance' | 'work';

export interface Task {
  id: string;
  title: string;
  dueDate?: string;
  priority: TaskPriority;
  category?: TaskCategory;
  // v2 (NCC#450, #129): the goal this task counts towards. undefined = never
  // set (the push leaves the column out), null = unlinked, which is pushed so
  // other devices follow. A goal that no longer exists reads as no link.
  goalId?: string | null;
  // v2 (NCC#450, #130): the user's own tags, free text, kept as typed. They
  // sit beside `category` (a fixed list that older builds still read) rather
  // than replacing it. Same undefined / [] distinction as goalId.
  tags?: string[] | null;
  completed: boolean;
  notes?: string;
  syncStatus: SyncStatus;
  createdAt: string;
  updatedAt: string;
  // The account the row belongs to, set by the cloud pull. The next pull drops
  // rows of another account (lib/cloudSync.ts, dropForeignRows).
  ownerId?: string;
}
