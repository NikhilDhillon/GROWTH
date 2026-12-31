import type { SupabaseClient } from "@supabase/supabase-js";

import { cloudClient } from "@/database/database";
import * as photoFiles from "@/services/machinePhotos/photoFiles";
import { isOwnedKey, machinePhotoBucket, machinePhotoKeys } from "@/services/machinePhotos/photoKeys";
import type { ProcessedPhoto } from "@/services/machinePhotos/photoPicking";
import { createRequestId } from "@/utils/requestId";

/**
 * One private reference photo per machine tag, keyed by owner and the tag's stable id. Only
 * this metadata record points at the images; machine tags, workouts, settings and URLs never
 * hold an image, a picker path or a signed URL.
 */
export type MachinePhotoRecord = { profileId: string; originalKey: string; thumbKey: string; revision: number; updatedAt: string };

export type MachinePhotoRepository = {
  accountId: string;
  list(): Promise<MachinePhotoRecord[]>;
  /** A displayable URL: short-lived and signed in the cloud, a device URL in the preview. */
  url(key: string): Promise<string | null>;
  /** Uploads to new keys, then commits against the expected revision; the old photo stays until then. */
  save(profileId: string, photo: ProcessedPhoto, expectedRevision: number): Promise<MachinePhotoRecord>;
  remove(profileId: string, expectedRevision: number | null): Promise<void>;
};

type Files = Pick<typeof photoFiles, "readPhotoBytes" | "storeLocalPhoto" | "localPhotoUrl" | "deleteLocalPhoto">;
type Storage = Pick<globalThis.Storage, "getItem" | "setItem">;

export const signedUrlSeconds = 600;

export function createMachinePhotoRepository(accountId: string | number, deps: { client?: SupabaseClient | null; files?: Files; storage?: Storage | null; nonce?: () => string } = {}): MachinePhotoRepository {
  const client = deps.client === undefined ? cloudClient() : deps.client;
  const files = deps.files ?? photoFiles;
  const nonce = deps.nonce ?? createRequestId;
  return client ? cloudRepository(client, String(accountId), files, nonce) : localRepository(String(accountId), files, deps.storage === undefined ? defaultStorage() : deps.storage, nonce);
}

function defaultStorage() {
  try { return globalThis.localStorage ?? null; } catch { return null; }
}

export class MachinePhotoConflictError extends Error {
  constructor(message = "This photo changed on another device. Reload, then try again; the photo you had is kept.") { super(message); this.name = "MachinePhotoConflictError"; }
}

function friendly(error: { message?: string; code?: string } | null | undefined, fallback: string) {
  const message = error?.message ?? "";
  if (error?.code === "42P01" || error?.code === "PGRST202" || error?.code === "PGRST205" || /bucket not found/i.test(message)) return new Error("Machine photos aren't set up on the server yet. Your tag is saved without a photo.");
  if (/changed elsewhere/i.test(message)) return new MachinePhotoConflictError();
  if (/payload too large|exceeded the maximum/i.test(message)) return new Error("That photo is too large to upload.");
  return new Error(fallback);
}

const toRecord = (row: Record<string, unknown>): MachinePhotoRecord => ({
  profileId: String(row.profile_id), originalKey: String(row.original_key), thumbKey: String(row.thumb_key), revision: Number(row.revision), updatedAt: String(row.updated_at)
});

function cloudRepository(client: SupabaseClient, accountId: string, files: Files, nonce: () => string): MachinePhotoRepository {
  const bucket = () => client.storage.from(machinePhotoBucket);
  async function owner() {
    const { data, error } = await client.auth.getSession();
    if (error || data.session?.user.id !== accountId) throw new Error("Your account changed. Nothing was uploaded.");
  }
  async function current(profileId: string) {
    const { data, error } = await client.from("machine_photos").select("*").eq("profile_id", profileId).maybeSingle();
    if (error) throw friendly(error, "Couldn't check this photo.");
    return data ? toRecord(data) : null;
  }
  const cleanup = (keys: string[]) => keys.length ? bucket().remove(keys.filter((key) => isOwnedKey(accountId, key))).then(() => undefined, () => undefined) : Promise.resolve();
  return {
    accountId,
    async list() {
      await owner();
      const { data, error } = await client.from("machine_photos").select("profile_id,original_key,thumb_key,revision,updated_at");
      if (error) throw friendly(error, "Couldn't load machine photos.");
      return (data ?? []).map(toRecord);
    },
    async url(key) {
      if (!isOwnedKey(accountId, key)) return null;
      const { data, error } = await bucket().createSignedUrl(key, signedUrlSeconds);
      if (error) throw friendly(error, "Couldn't load this photo.");
      return data?.signedUrl ?? null;
    },
    async save(profileId, photo, expectedRevision) {
      await owner();
      const keys = machinePhotoKeys(accountId, profileId, nonce());
      const uploaded: string[] = [];
      let committed: Record<string, unknown> | null = null;
      try {
        for (const [key, uri] of [[keys.originalKey, photo.originalUri], [keys.thumbKey, photo.thumbUri]] as const) {
          const body = await files.readPhotoBytes(uri);
          const { error } = await bucket().upload(key, body, { contentType: "image/jpeg", upsert: false, cacheControl: "3600" });
          if (error) throw friendly(error, "The photo didn't upload. Your previous photo is kept; try again.");
          uploaded.push(key);
        }
        const { data, error } = await client.rpc("commit_machine_photo", { p_profile_id: profileId, p_original_key: keys.originalKey, p_thumb_key: keys.thumbKey, p_expected_revision: expectedRevision });
        if (error) throw friendly(error, "The photo didn't save. Your previous photo is kept; try again.");
        committed = data as Record<string, unknown>;
      } catch (error) {
        // A lost response may hide a commit that did happen: only clean up keys that aren't in use.
        const now = await current(profileId).catch(() => null);
        if (now && now.originalKey === keys.originalKey) return now;
        await cleanup(uploaded);
        throw error;
      }
      const replaced = committed.replaced as { original_key?: string; thumb_key?: string } | null;
      if (replaced) await cleanup([replaced.original_key, replaced.thumb_key].filter((key): key is string => Boolean(key)));
      return toRecord(committed.photo as Record<string, unknown>);
    },
    async remove(profileId, expectedRevision) {
      await owner();
      const { data, error } = await client.rpc("remove_machine_photo", { p_profile_id: profileId, p_expected_revision: expectedRevision });
      if (error) throw friendly(error, "Couldn't remove the photo. Try again.");
      const removed = data as { original_key?: string; thumb_key?: string } | null;
      if (removed) await cleanup([removed.original_key, removed.thumb_key].filter((key): key is string => Boolean(key)));
    }
  };
}

type LocalDocument = { version: 1; photos: MachinePhotoRecord[] };

export function machinePhotoStorageKey(accountId: string) {
  return `growth.machine-photos.v1:${encodeURIComponent(accountId)}`;
}

function localRepository(accountId: string, files: Files, storage: Storage | null, nonce: () => string): MachinePhotoRepository {
  const memory = new Map<string, string>();
  const store: Storage = storage ?? { getItem: (key) => memory.get(key) ?? null, setItem: (key, value) => void memory.set(key, value) };
  const key = machinePhotoStorageKey(accountId);
  const read = (): LocalDocument => {
    const raw = store.getItem(key);
    if (!raw) return { version: 1, photos: [] };
    const parsed = JSON.parse(raw) as LocalDocument;
    if (parsed?.version !== 1 || !Array.isArray(parsed.photos)) throw new Error("Stored machine photos couldn't be read. Nothing was changed.");
    return parsed;
  };
  const write = (doc: LocalDocument) => store.setItem(key, JSON.stringify(doc));
  // The preview keeps images under the same owner-scoped keys the cloud uses.
  const owner = `local-${accountId}`;
  return {
    accountId,
    async list() { return read().photos; },
    async url(objectKey) { return files.localPhotoUrl(accountId, objectKey); },
    async save(profileId, photo, expectedRevision) {
      const keys = machinePhotoKeys(owner, profileId, nonce());
      const stored: string[] = [];
      try {
        await files.storeLocalPhoto(accountId, keys.originalKey, photo.originalUri); stored.push(keys.originalKey);
        await files.storeLocalPhoto(accountId, keys.thumbKey, photo.thumbUri); stored.push(keys.thumbKey);
        const doc = read();
        const existing = doc.photos.find((item) => item.profileId === profileId) ?? null;
        if ((existing?.revision ?? 0) !== expectedRevision) throw new MachinePhotoConflictError();
        const record: MachinePhotoRecord = { profileId, ...keys, revision: (existing?.revision ?? 0) + 1, updatedAt: new Date().toISOString() };
        write({ version: 1, photos: [...doc.photos.filter((item) => item.profileId !== profileId), record] });
        if (existing) await Promise.all([existing.originalKey, existing.thumbKey].map((old) => files.deleteLocalPhoto(accountId, old).catch(() => undefined)));
        return record;
      } catch (error) {
        await Promise.all(stored.map((item) => files.deleteLocalPhoto(accountId, item).catch(() => undefined)));
        throw error instanceof MachinePhotoConflictError ? error : new Error("The photo couldn't be saved on this device. Your previous photo is kept.");
      }
    },
    async remove(profileId, expectedRevision) {
      const doc = read();
      const existing = doc.photos.find((item) => item.profileId === profileId);
      if (!existing) return;
      if (expectedRevision !== null && existing.revision !== expectedRevision) throw new MachinePhotoConflictError();
      write({ version: 1, photos: doc.photos.filter((item) => item.profileId !== profileId) });
      await Promise.all([existing.originalKey, existing.thumbKey].map((old) => files.deleteLocalPhoto(accountId, old).catch(() => undefined)));
    }
  };
}
