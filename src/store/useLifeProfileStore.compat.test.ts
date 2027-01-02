import { describe, it, expect, beforeEach, vi } from 'vitest';

// NCC#412 — a v1.23 device rebuilds life_profile from the fields it knows and
// upserts the whole JSONB, so its next edit erased the breaks a v1.24 device
// had set, on every device. v1.24 always writes a `breaks` array; a cloud
// profile without one came from an older build, and this device puts its own
// breaks back, but only when the local cache is this user's.

const h = vi.hoisted(() => ({
  cloud: null as unknown,
  upserts: [] as unknown[],
  user: { id: 'u1' } as { id: string } | null,
}));

vi.mock('../lib/supabase', () => ({
  supabase: {
    from: () => ({
      select: () => ({
        eq: () => ({ maybeSingle: async () => ({ data: h.cloud ? { life_profile: h.cloud } : null, error: null }) }),
      }),
      upsert: async (row: { life_profile: unknown }) => {
        h.upserts.push(row.life_profile);
        return { error: null };
      },
    }),
  },
}));

vi.mock('./useSessionStore', () => ({
  useSessionStore: { getState: () => ({ user: h.user }) },
}));

const { useLifeProfileStore, LOCAL_OWNER_KEY } = await import('./useLifeProfileStore');
const { sanitiseLifeProfile, writtenBeforeBreaks, presetProfile, STUDENT_PROFILE } = await import('../lib/lifeProfile');

const SUMMER = { domain: 'studies' as const, from: '2027-06-01', to: '2027-08-15' };

/** What a v1.23 build writes: no `breaks` key at all. */
const v123Profile = () => {
  const p = JSON.parse(JSON.stringify(sanitiseLifeProfile(STUDENT_PROFILE))) as Record<string, unknown>;
  delete p.breaks;
  return p;
};

/** This device's cache: the user's profile with a summer break. */
function seedLocal(owner: string | null) {
  localStorage.setItem('ncc.lifeProfile', JSON.stringify({ ...sanitiseLifeProfile(STUDENT_PROFILE), breaks: [SUMMER] }));
  if (owner) localStorage.setItem(LOCAL_OWNER_KEY, owner);
}

beforeEach(() => {
  localStorage.clear();
  h.cloud = null;
  h.upserts = [];
  h.user = { id: 'u1' };
});

describe('sanitiseLifeProfile keeps what a later version adds (NCC#412)', () => {
  it('carries unknown top-level fields through', () => {
    const out = sanitiseLifeProfile({ ...STUDENT_PROFILE, focusDays: [1, 3], breaks: [] }) as unknown as Record<string, unknown>;
    expect(out.focusDays).toEqual([1, 3]);
  });

  it('tells an older writer from a profile with no breaks', () => {
    expect(writtenBeforeBreaks(v123Profile())).toBe(true);
    expect(writtenBeforeBreaks({ ...v123Profile(), breaks: [] })).toBe(false);
  });
});

describe('load() after a v1.23 device wrote the profile (NCC#412)', () => {
  it("keeps this user's local breaks and puts them back in the cloud", async () => {
    seedLocal('u1');
    h.cloud = v123Profile();
    await useLifeProfileStore.getState().load();
    expect(useLifeProfileStore.getState().profile.breaks).toEqual([SUMMER]);
    expect(h.upserts).toHaveLength(1);
    expect((h.upserts[0] as { breaks: unknown }).breaks).toEqual([SUMMER]);
  });

  it("never hands another account's breaks to this one (Sign out, keep data)", async () => {
    seedLocal('someone-else');
    h.cloud = v123Profile();
    await useLifeProfileStore.getState().load();
    expect(useLifeProfileStore.getState().profile.breaks ?? []).toEqual([]);
    expect(h.upserts).toHaveLength(0);
    expect(localStorage.getItem(LOCAL_OWNER_KEY)).toBe('u1');
  });

  it('a cache with no owner (a guest, or written before this fix) is not trusted', async () => {
    seedLocal(null);
    h.cloud = v123Profile();
    await useLifeProfileStore.getState().load();
    expect(useLifeProfileStore.getState().profile.breaks ?? []).toEqual([]);
  });

  it('a v1.24 profile with no breaks wins: removing the last break still syncs', async () => {
    seedLocal('u1');
    h.cloud = { ...v123Profile(), breaks: [] };
    await useLifeProfileStore.getState().load();
    expect(useLifeProfileStore.getState().profile.breaks).toEqual([]);
    expect(h.upserts).toHaveLength(0);
  });
});

describe('a profile saved while the first load was still fetching (NCC#594)', () => {
  it('is what goes up, not the one read before it', async () => {
    const loading = useLifeProfileStore.getState().load();
    // The setup, finished before the account answered.
    await useLifeProfileStore.getState().setProfile(presetProfile('professional'));
    await loading;
    expect(useLifeProfileStore.getState().profile.preset).toBe('professional');
    expect((h.upserts[h.upserts.length - 1] as { preset: string }).preset).toBe('professional');
  });
});

describe('a field from a later version survives this one (NCC#412)', () => {
  it('round trip: cloud → load → setProfile → cloud keeps the unknown field', async () => {
    seedLocal('u1');
    h.cloud = { ...sanitiseLifeProfile(STUDENT_PROFILE), breaks: [SUMMER], focusDays: [1, 3] };
    await useLifeProfileStore.getState().load();
    const loaded = useLifeProfileStore.getState().profile;
    // An edit on this version (a weight change) writes the whole profile back.
    await useLifeProfileStore.getState().setProfile({ ...loaded, domains: { ...loaded.domains } });
    expect(h.upserts).toHaveLength(1);
    const written = h.upserts[0] as Record<string, unknown>;
    expect(written.focusDays).toEqual([1, 3]);
    expect(written.breaks).toEqual([SUMMER]);
    expect(JSON.parse(localStorage.getItem('ncc.lifeProfile')!).focusDays).toEqual([1, 3]);
  });
});
