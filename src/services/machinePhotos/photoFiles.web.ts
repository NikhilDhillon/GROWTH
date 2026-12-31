/**
 * Web file access for machine photos. Local-preview images are kept as Blobs in IndexedDB
 * (never localStorage), scoped by account; object URLs are released on logout.
 */
const databaseName = "growth-machine-photos";
const storeName = "photos";
const objectUrls = new Map<string, string>();

function open(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    if (typeof indexedDB === "undefined") { reject(new Error("This browser can't keep photos offline.")); return; }
    const request = indexedDB.open(databaseName, 1);
    request.onupgradeneeded = () => request.result.createObjectStore(storeName);
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error ?? new Error("Photo storage is unavailable."));
  });
}

async function run<T>(mode: IDBTransactionMode, action: (store: IDBObjectStore) => IDBRequest<T>): Promise<T> {
  const database = await open();
  try {
    return await new Promise<T>((resolve, reject) => {
      const request = action(database.transaction(storeName, mode).objectStore(storeName));
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error ?? new Error("Photo storage failed."));
    });
  } finally {
    database.close();
  }
}

const storageKey = (accountKey: string, key: string) => `${accountKey}:${key}`;

export async function readPhotoBytes(uri: string): Promise<ArrayBuffer | Blob> {
  const response = await fetch(uri);
  return response.blob();
}

export async function storeLocalPhoto(accountKey: string, key: string, uri: string) {
  const blob = await (await fetch(uri)).blob();
  await run("readwrite", (store) => store.put(blob, storageKey(accountKey, key)));
  return storageKey(accountKey, key);
}

export async function localPhotoUrl(accountKey: string, key: string) {
  const id = storageKey(accountKey, key);
  const cached = objectUrls.get(id);
  if (cached) return cached;
  const blob = await run<Blob | undefined>("readonly", (store) => store.get(id) as IDBRequest<Blob | undefined>);
  if (!blob) return null;
  const url = URL.createObjectURL(blob);
  objectUrls.set(id, url);
  return url;
}

export async function deleteLocalPhoto(accountKey: string, key: string) {
  const id = storageKey(accountKey, key);
  const cached = objectUrls.get(id);
  if (cached) { URL.revokeObjectURL(cached); objectUrls.delete(id); }
  await run("readwrite", (store) => store.delete(id));
}

export function releasePhotoUrls() {
  for (const url of objectUrls.values()) URL.revokeObjectURL(url);
  objectUrls.clear();
}

/** The web picker never restarts the page, so there is nothing to restore. */
export function rememberPendingPick(_accountKey: string, _profileId: string) {}
export function takePendingPick(_accountKey: string): string | null { return null; }
export function clearPendingPick() {}
