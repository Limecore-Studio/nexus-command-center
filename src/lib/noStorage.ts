// What supabase-js gets in place of @supabase/storage-js in the app build (see
// vite.config.ts): Storage is not part of startup. `supabase.storage` must not
// be used; load the client on demand, as lib/dataRights.ts does.
export class StorageClient {
  from(): never {
    throw new Error('supabase.storage is not in this build: load @supabase/storage-js on demand (lib/dataRights.ts)');
  }
}

export class StorageApiError extends Error {}
