/** Checks on a picked image before it is processed. Pure, so it is tested without a device. */
export const photoLimits = {
  /** Generous for a phone photo; anything larger is almost certainly not a machine snapshot. */
  maxInputBytes: 30 * 1024 * 1024,
  /** The bucket's own cap (5 MB); processed JPEGs are far smaller. */
  maxStoredBytes: 5 * 1024 * 1024,
  minSide: 200,
  originalLongSide: 1600,
  thumbLongSide: 320
} as const;

const acceptedTypes = ["image/jpeg", "image/jpg", "image/png", "image/heic", "image/heif", "image/webp"];

export type PickedAsset = { uri: string; width: number; height: number; mimeType?: string | null; fileSize?: number | null; type?: string | null };

export function validatePickedAsset(asset: PickedAsset): string | null {
  if (asset.type && asset.type !== "image") return "Choose a photo, not a video.";
  const mime = asset.mimeType?.toLowerCase() ?? (asset.uri.startsWith("data:") ? asset.uri.slice(5, asset.uri.indexOf(";")).toLowerCase() : null);
  if (mime && !acceptedTypes.includes(mime)) return "That file type isn't supported. Choose a JPEG, PNG, HEIC or WebP photo.";
  if (asset.fileSize && asset.fileSize > photoLimits.maxInputBytes) return "That photo is too large. Choose one under 30 MB.";
  if (!(asset.width > 0 && asset.height > 0)) return "That photo couldn't be read. Try another one.";
  if (Math.min(asset.width, asset.height) < photoLimits.minSide) return "That photo is too small to be useful. Choose a larger one.";
  return null;
}

/** Long-side resize that never enlarges. */
export function resizeFor(width: number, height: number, longSide: number) {
  if (Math.max(width, height) <= longSide) return null;
  return width >= height ? { width: longSide } : { height: longSide };
}
