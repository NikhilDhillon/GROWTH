import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/database/database", () => ({ cloudClient: () => null }));
vi.mock("@/services/machinePhotos/photoFiles", () => ({
  readPhotoBytes: async () => new ArrayBuffer(8), storeLocalPhoto: async () => "", localPhotoUrl: async () => null,
  deleteLocalPhoto: async () => undefined, releasePhotoUrls: () => undefined
}));

import { createMachinePhotoRepository, MachinePhotoConflictError, machinePhotoStorageKey } from "./machinePhotos";
import { isOwnedKey, machinePhotoKeys, safeSegment } from "@/services/machinePhotos/photoKeys";
import { resizeFor, validatePickedAsset } from "@/services/machinePhotos/photoValidation";
import { setMachinePhotoTestHooks, useMachinePhotoStore } from "@/store/useMachinePhotoStore";

const owner = "6f1c1c2e-8c1b-4f5e-9a51-0d6c9f6f2a10";
const photo = { originalUri: "file:///tmp/a.jpg", thumbUri: "file:///tmp/a-thumb.jpg" };

function fakeFiles() {
  const stored = new Map<string, string>();
  return {
    stored,
    readPhotoBytes: vi.fn(async () => new ArrayBuffer(8)),
    storeLocalPhoto: vi.fn(async (_account: string, key: string, uri: string) => { stored.set(key, uri); return key; }),
    localPhotoUrl: vi.fn(async (_account: string, key: string) => (stored.has(key) ? `blob:${key}` : null)),
    deleteLocalPhoto: vi.fn(async (_account: string, key: string) => { stored.delete(key); })
  };
}

function memoryStorage() {
  const data = new Map<string, string>();
  return { data, getItem: (key: string) => data.get(key) ?? null, setItem: (key: string, value: string) => void data.set(key, value) };
}

let nonce = 0;
const nextNonce = () => `n${++nonce}`;

describe("photo keys and checks", () => {
  it("keeps keys inside the owner's folder with no label or path from the picker", () => {
    const keys = machinePhotoKeys(owner, "machine-1/../x", "abc");
    expect(keys.originalKey).toBe(`${owner}/machine-1____x/abc-original.jpg`);
    expect(isOwnedKey(owner, keys.thumbKey)).toBe(true);
    expect(isOwnedKey(owner, `${owner}/../other/x.jpg`)).toBe(false);
    expect(isOwnedKey(owner, "someone-else/x.jpg")).toBe(false);
    expect(safeSegment("")).toBe("profile");
  });

  it("rejects videos, unsupported types, oversize and tiny images, and never enlarges", () => {
    const base = { uri: "file:///a.jpg", width: 3000, height: 4000, mimeType: "image/jpeg", fileSize: 3_000_000 };
    expect(validatePickedAsset(base)).toBeNull();
    expect(validatePickedAsset({ ...base, type: "video" })).toMatch(/not a video/);
    expect(validatePickedAsset({ ...base, mimeType: "image/gif" })).toMatch(/isn't supported/);
    expect(validatePickedAsset({ ...base, fileSize: 40 * 1024 * 1024 })).toMatch(/too large/);
    expect(validatePickedAsset({ ...base, width: 120, height: 90 })).toMatch(/too small/);
    expect(validatePickedAsset({ ...base, width: 0 })).toMatch(/couldn't be read/);
    expect(resizeFor(3000, 4000, 1600)).toEqual({ height: 1600 });
    expect(resizeFor(4000, 3000, 1600)).toEqual({ width: 1600 });
    expect(resizeFor(800, 600, 1600)).toBeNull();
  });
});

describe("local preview photos", () => {
  it("saves, replaces with new keys and removes the old images, keeping one record per tag", async () => {
    const files = fakeFiles();
    const storage = memoryStorage();
    const repo = createMachinePhotoRepository(7, { client: null, files, storage, nonce: nextNonce });
    const first = await repo.save("tag-1", photo, 0);
    expect(first.revision).toBe(1);
    expect(files.stored.size).toBe(2);
    const second = await repo.save("tag-1", photo, 1);
    expect(second.revision).toBe(2);
    expect(second.originalKey).not.toBe(first.originalKey);
    expect([...files.stored.keys()].sort()).toEqual([second.originalKey, second.thumbKey].sort());
    expect(await repo.list()).toHaveLength(1);
    // The stored record holds keys only: no picker URI.
    expect(storage.data.get(machinePhotoStorageKey("7"))).not.toContain("file:///tmp");
    await repo.remove("tag-1", 2);
    expect(await repo.list()).toEqual([]);
    expect(files.stored.size).toBe(0);
  });

  it("keeps the old photo when a stale replace loses the revision check", async () => {
    const files = fakeFiles();
    const repo = createMachinePhotoRepository(7, { client: null, files, storage: memoryStorage(), nonce: nextNonce });
    const first = await repo.save("tag-1", photo, 0);
    await expect(repo.save("tag-1", photo, 0)).rejects.toBeInstanceOf(MachinePhotoConflictError);
    expect((await repo.list())[0]).toEqual(first);
    expect([...files.stored.keys()].sort()).toEqual([first.originalKey, first.thumbKey].sort());
  });

  it("keeps the old photo and cleans up when the new image can't be stored", async () => {
    const files = fakeFiles();
    const repo = createMachinePhotoRepository(7, { client: null, files, storage: memoryStorage(), nonce: nextNonce });
    const first = await repo.save("tag-1", photo, 0);
    files.storeLocalPhoto.mockImplementationOnce(async (_a, key, uri) => { files.stored.set(key, uri); return key; }).mockRejectedValueOnce(new Error("disk full"));
    await expect(repo.save("tag-1", photo, 1)).rejects.toThrow(/previous photo is kept/);
    expect((await repo.list())[0]).toEqual(first);
    expect(files.stored.size).toBe(2);
  });

  it("scopes photos to the account", async () => {
    const storage = memoryStorage();
    await createMachinePhotoRepository(7, { client: null, files: fakeFiles(), storage, nonce: nextNonce }).save("tag-1", photo, 0);
    expect(await createMachinePhotoRepository(8, { client: null, files: fakeFiles(), storage, nonce: nextNonce }).list()).toEqual([]);
  });
});

/** A small stand-in for the Supabase client: storage objects, the record table and the two RPCs. */
function fakeCloud(userId = owner) {
  const objects = new Map<string, unknown>();
  const rows = new Map<string, Record<string, unknown>>();
  const calls: string[] = [];
  let failCommit: string | null = null;
  let loseCommitResponse = false;
  const client = {
    auth: { getSession: async () => ({ data: { session: { user: { id: userId } } }, error: null }) },
    storage: { from: () => ({
      upload: async (key: string, body: unknown) => { calls.push(`upload ${key}`); objects.set(key, body); return { error: null }; },
      remove: async (keys: string[]) => { calls.push(`remove ${keys.join(",")}`); keys.forEach((key) => objects.delete(key)); return { error: null }; },
      createSignedUrl: async (key: string, seconds: number) => ({ data: { signedUrl: `https://signed/${key}?ttl=${seconds}` }, error: null })
    }) },
    from: () => ({
      select: () => ({
        eq: (_column: string, profileId: string) => ({ maybeSingle: async () => ({ data: rows.get(profileId) ?? null, error: null }) }),
        then: (resolve: (value: unknown) => void) => resolve({ data: [...rows.values()], error: null })
      })
    }),
    rpc: async (name: string, args: Record<string, unknown>) => {
      calls.push(name);
      if (name === "commit_machine_photo") {
        if (failCommit) return { data: null, error: { message: failCommit } };
        const existing = rows.get(String(args.p_profile_id));
        if ((existing ? Number(existing.revision) : 0) !== args.p_expected_revision) return { data: null, error: { message: "This photo changed elsewhere. Reload before replacing it." } };
        const row = { profile_id: args.p_profile_id, original_key: args.p_original_key, thumb_key: args.p_thumb_key, revision: existing ? Number(existing.revision) + 1 : 1, updated_at: "2026-12-19T12:00:00Z" };
        rows.set(String(args.p_profile_id), row);
        if (loseCommitResponse) return { data: null, error: { message: "network request failed" } };
        return { data: { photo: row, replaced: existing ? { original_key: existing.original_key, thumb_key: existing.thumb_key } : null }, error: null };
      }
      const existing = rows.get(String(args.p_profile_id));
      rows.delete(String(args.p_profile_id));
      return { data: existing ? { original_key: existing.original_key, thumb_key: existing.thumb_key } : null, error: null };
    }
  };
  return { client: client as never, objects, rows, calls, failCommitWith: (message: string | null) => { failCommit = message; }, loseResponse: () => { loseCommitResponse = true; } };
}

describe("cloud photos", () => {
  it("uploads to new private keys, commits, then deletes the replaced objects", async () => {
    const cloud = fakeCloud();
    const repo = createMachinePhotoRepository(owner, { client: cloud.client, files: fakeFiles(), nonce: nextNonce });
    const first = await repo.save("tag-1", photo, 0);
    const second = await repo.save("tag-1", photo, 1);
    expect(second.revision).toBe(2);
    expect([...cloud.objects.keys()].sort()).toEqual([second.originalKey, second.thumbKey].sort());
    expect(cloud.calls.at(-1)).toBe(`remove ${first.originalKey},${first.thumbKey}`);
    expect(await repo.url(second.thumbKey)).toMatch(/ttl=600$/);
    expect(await repo.url("other-user/x.jpg")).toBeNull();
  });

  it("keeps the old photo and removes the new uploads when the commit fails", async () => {
    const cloud = fakeCloud();
    const repo = createMachinePhotoRepository(owner, { client: cloud.client, files: fakeFiles(), nonce: nextNonce });
    const first = await repo.save("tag-1", photo, 0);
    cloud.failCommitWith("This photo changed elsewhere. Reload before replacing it.");
    await expect(repo.save("tag-1", photo, 1)).rejects.toBeInstanceOf(MachinePhotoConflictError);
    expect([...cloud.objects.keys()].sort()).toEqual([first.originalKey, first.thumbKey].sort());
    expect(cloud.rows.get("tag-1")?.original_key).toBe(first.originalKey);
  });

  it("treats a lost commit response as saved instead of deleting the photo now in use", async () => {
    const cloud = fakeCloud();
    cloud.loseResponse();
    const repo = createMachinePhotoRepository(owner, { client: cloud.client, files: fakeFiles(), nonce: nextNonce });
    const saved = await repo.save("tag-1", photo, 0);
    expect(cloud.objects.has(saved.originalKey)).toBe(true);
  });

  it("refuses to upload when the signed-in account changed", async () => {
    const cloud = fakeCloud("someone-else");
    const repo = createMachinePhotoRepository(owner, { client: cloud.client, files: fakeFiles(), nonce: nextNonce });
    await expect(repo.save("tag-1", photo, 0)).rejects.toThrow(/account changed/);
    expect(cloud.objects.size).toBe(0);
  });

  it("removing a photo deletes both objects and the record", async () => {
    const cloud = fakeCloud();
    const repo = createMachinePhotoRepository(owner, { client: cloud.client, files: fakeFiles(), nonce: nextNonce });
    await repo.save("tag-1", photo, 0);
    await repo.remove("tag-1", 1);
    expect(cloud.objects.size).toBe(0);
    expect(cloud.rows.size).toBe(0);
  });
});

describe("photo store", () => {
  beforeEach(() => {
    useMachinePhotoStore.getState().bindAccount(null);
  });

  it("drops a late save after the account changes", async () => {
    const store = useMachinePhotoStore.getState();
    store.bindAccount(1);
    let release: () => void = () => undefined;
    const files = fakeFiles();
    const repo = createMachinePhotoRepository(1, { client: null, files, storage: memoryStorage(), nonce: nextNonce });
    setMachinePhotoTestHooks({ repository: repo, process: () => new Promise((resolve) => { release = () => resolve(photo); }) });
    await useMachinePhotoStore.getState().ensureLoaded();
    const saving = useMachinePhotoStore.getState().savePhoto("tag-1", { uri: "file:///a.jpg", width: 1000, height: 800 });
    useMachinePhotoStore.getState().bindAccount(2);
    release();
    await saving;
    expect(useMachinePhotoStore.getState().accountId).toBe("2");
    expect(useMachinePhotoStore.getState().photos).toEqual({});
  });

  it("clears photos and cached URLs on logout", async () => {
    useMachinePhotoStore.getState().bindAccount(1);
    const files = fakeFiles();
    setMachinePhotoTestHooks({ repository: createMachinePhotoRepository(1, { client: null, files, storage: memoryStorage(), nonce: nextNonce }), process: async () => photo });
    await useMachinePhotoStore.getState().ensureLoaded();
    await useMachinePhotoStore.getState().savePhoto("tag-1", { uri: "file:///a.jpg", width: 1000, height: 800 });
    expect(await useMachinePhotoStore.getState().url("tag-1", "thumb")).toMatch(/^blob:/);
    expect(Object.keys(useMachinePhotoStore.getState().urls)).toHaveLength(1);
    useMachinePhotoStore.getState().bindAccount(null);
    expect(useMachinePhotoStore.getState()).toMatchObject({ accountId: null, photos: {}, urls: {}, loaded: false });
  });
});
