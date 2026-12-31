import { Directory, File, Paths } from "expo-file-system";

/**
 * Native file access for machine photos. Local-preview images live in the app's documents
 * folder, per account; cloud uploads read the processed JPEG's bytes. Nothing is written to
 * the shared photo library.
 */
function folder(accountKey: string) {
  return new Directory(Paths.document, "machine-photos", encodeURIComponent(accountKey));
}

export async function readPhotoBytes(uri: string): Promise<ArrayBuffer | Blob> {
  const bytes = await new File(uri).bytes();
  return bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) as ArrayBuffer;
}

export async function storeLocalPhoto(accountKey: string, key: string, uri: string) {
  const directory = folder(accountKey);
  directory.create({ idempotent: true, intermediates: true });
  const target = new File(directory, key.replace(/\//g, "_"));
  if (target.exists) target.delete();
  new File(uri).copy(target);
  return target.uri;
}

export async function localPhotoUrl(accountKey: string, key: string) {
  const target = new File(folder(accountKey), key.replace(/\//g, "_"));
  return target.exists ? target.uri : null;
}

export async function deleteLocalPhoto(accountKey: string, key: string) {
  const target = new File(folder(accountKey), key.replace(/\//g, "_"));
  if (target.exists) target.delete();
}

/** Native images are files, not object URLs; nothing to release. */
export function releasePhotoUrls() {}

/**
 * Android may close the app while the camera is open. The tag the photo was for is remembered
 * in a small private file (an id only) so the returned photo can be attached after relaunch.
 */
function pendingFile() {
  return new File(Paths.document, "machine-photos", "pending-pick.json");
}

export function rememberPendingPick(accountKey: string, profileId: string) {
  try {
    new Directory(Paths.document, "machine-photos").create({ idempotent: true, intermediates: true });
    const file = pendingFile();
    if (!file.exists) file.create();
    file.write(JSON.stringify({ accountKey, profileId, at: Date.now() }));
  } catch {
    // Best effort: without it a recreated app simply asks to take the photo again.
  }
}

export function takePendingPick(accountKey: string): string | null {
  try {
    const file = pendingFile();
    if (!file.exists) return null;
    const value = JSON.parse(file.textSync()) as { accountKey?: string; profileId?: string; at?: number };
    file.delete();
    const fresh = typeof value.at === "number" && Date.now() - value.at < 30 * 60 * 1000;
    return fresh && value.accountKey === accountKey && typeof value.profileId === "string" ? value.profileId : null;
  } catch {
    return null;
  }
}

export function clearPendingPick() {
  try { const file = pendingFile(); if (file.exists) file.delete(); } catch { /* nothing to clear */ }
}
