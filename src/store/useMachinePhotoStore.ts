import { create } from "zustand";

import { createMachinePhotoRepository, MachinePhotoRecord, MachinePhotoRepository, signedUrlSeconds } from "@/database/machinePhotos";
import { releasePhotoUrls } from "@/services/machinePhotos/photoFiles";
import type { PickedAsset } from "@/services/machinePhotos/photoValidation";

/**
 * Machine reference photos for the signed-in account. Nothing loads at startup or on Train:
 * the list loads when a machine panel opens, thumbnails load as they're shown, and the full
 * image only on preview. Everything is dropped when the account changes or logs out.
 */
type UrlEntry = { url: string; expiresAt: number };

type MachinePhotoState = {
  accountId: string | null;
  photos: Record<string, MachinePhotoRecord>;
  loaded: boolean;
  loading: boolean;
  error: string | null;
  /** Profiles with an upload or removal in flight. */
  busy: Record<string, boolean>;
  urls: Record<string, UrlEntry>;
  bindAccount: (accountId: string | number | null | undefined) => void;
  ensureLoaded: () => Promise<void>;
  url: (profileId: string, size: "thumb" | "original") => Promise<string | null>;
  savePhoto: (profileId: string, asset: PickedAsset) => Promise<void>;
  removePhoto: (profileId: string) => Promise<void>;
};

let repository: MachinePhotoRepository | null = null;
let generation = 0;
// Swappable for tests; the real processor needs the native image module.
let processor: (asset: PickedAsset) => Promise<{ originalUri: string; thumbUri: string }> = async (asset) => (await import("@/services/machinePhotos/photoPicking")).processPhoto(asset);
export function setMachinePhotoTestHooks(hooks: { repository?: MachinePhotoRepository | null; process?: typeof processor }) {
  if (hooks.repository !== undefined) repository = hooks.repository;
  if (hooks.process) processor = hooks.process;
}

const empty = { photos: {}, loaded: false, loading: false, error: null, busy: {}, urls: {} };
// Signed URLs are reused until shortly before they expire; device URLs don't expire.
const reuseMs = (signedUrlSeconds - 60) * 1000;

export const useMachinePhotoStore = create<MachinePhotoState>((set, get) => {
  /** Runs work for the current account and drops the result if the account changed meanwhile. */
  async function guarded<T>(work: (repo: MachinePhotoRepository) => Promise<T>, from = { repo: repository, started: generation }): Promise<{ ok: true; value: T } | { ok: false }> {
    const { repo, started } = from;
    if (!repo || started !== generation || repository !== repo) return { ok: false };
    const value = await work(repo);
    return started === generation && repository === repo ? { ok: true, value } : { ok: false };
  }
  const forget = (record: MachinePhotoRecord | undefined) => {
    if (!record) return;
    const urls = { ...get().urls };
    delete urls[record.thumbKey];
    delete urls[record.originalKey];
    set({ urls });
  };
  return {
    accountId: null,
    ...empty,
    bindAccount: (accountId) => {
      const next = accountId === null || accountId === undefined ? null : String(accountId);
      if (next === get().accountId) return;
      generation += 1;
      releasePhotoUrls();
      repository = next ? createMachinePhotoRepository(next) : null;
      set({ accountId: next, ...empty });
    },
    ensureLoaded: async () => {
      if (get().loaded || get().loading || !repository) return;
      set({ loading: true, error: null });
      try {
        const result = await guarded((repo) => repo.list());
        if (result.ok) set({ photos: Object.fromEntries(result.value.map((photo) => [photo.profileId, photo])), loaded: true, loading: false });
      } catch (error) {
        set({ loading: false, error: error instanceof Error ? error.message : "Couldn't load machine photos." });
      }
    },
    url: async (profileId, size) => {
      const record = get().photos[profileId];
      if (!record) return null;
      const key = size === "thumb" ? record.thumbKey : record.originalKey;
      const cached = get().urls[key];
      if (cached && cached.expiresAt > Date.now()) return cached.url;
      const result = await guarded((repo) => repo.url(key));
      if (!result.ok || !result.value) return null;
      set({ urls: { ...get().urls, [key]: { url: result.value, expiresAt: Date.now() + reuseMs } } });
      return result.value;
    },
    savePhoto: async (profileId, asset) => {
      if (get().busy[profileId]) return;
      // Pin the account now: a photo picked for one account must never land in another.
      const from = { repo: repository, started: generation };
      set({ busy: { ...get().busy, [profileId]: true }, error: null });
      try {
        const processed = await processor(asset);
        const previous = get().photos[profileId];
        const result = await guarded((repo) => repo.save(profileId, processed, previous?.revision ?? 0), from);
        if (result.ok) {
          forget(previous);
          set({ photos: { ...get().photos, [profileId]: result.value } });
        }
      } finally {
        const busy = { ...get().busy };
        delete busy[profileId];
        set({ busy });
      }
    },
    removePhoto: async (profileId) => {
      const record = get().photos[profileId];
      if (!record || get().busy[profileId]) return;
      set({ busy: { ...get().busy, [profileId]: true } });
      try {
        const result = await guarded((repo) => repo.remove(profileId, record.revision));
        if (result.ok) {
          forget(record);
          const photos = { ...get().photos };
          delete photos[profileId];
          set({ photos });
        }
      } finally {
        const busy = { ...get().busy };
        delete busy[profileId];
        set({ busy });
      }
    }
  };
});
