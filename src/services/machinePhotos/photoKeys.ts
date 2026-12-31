/**
 * Storage keys for machine reference photos. Every key starts with the owner's id, which the
 * bucket policies and the commit function both check, and holds no label, note or picker path.
 * A replacement always gets a fresh key, so a failed upload never overwrites the photo in use.
 */
export const machinePhotoBucket = "machine-photos";

/** A profile id reduced to a safe path segment (ids are generated, but never trusted). */
export function safeSegment(value: string) {
  const cleaned = value.replace(/[^A-Za-z0-9_-]/g, "_").slice(0, 64);
  return cleaned || "profile";
}

export function machinePhotoKeys(ownerId: string, profileId: string, nonce: string) {
  const folder = `${ownerId}/${safeSegment(profileId)}`;
  const id = safeSegment(nonce);
  return { originalKey: `${folder}/${id}-original.jpg`, thumbKey: `${folder}/${id}-thumb.jpg` };
}

export function isOwnedKey(ownerId: string, key: string) {
  return key.startsWith(`${ownerId}/`) && !key.includes("..");
}
