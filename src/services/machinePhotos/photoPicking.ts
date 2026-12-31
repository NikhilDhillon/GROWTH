import { Platform } from "react-native";
import * as ImagePicker from "expo-image-picker";
import { ImageManipulator, SaveFormat } from "expo-image-manipulator";

import { photoLimits, resizeFor, validatePickedAsset, type PickedAsset } from "./photoValidation";

export type PickSource = "camera" | "library";
export type ProcessedPhoto = { originalUri: string; thumbUri: string };
export type PickResult =
  | { status: "picked"; asset: PickedAsset }
  | { status: "cancelled" }
  | { status: "denied"; message: string }
  | { status: "error"; message: string };

/** Camera capture on web only where the browser offers it (phones and tablets). */
export function cameraAvailable() {
  if (Platform.OS !== "web") return true;
  return typeof navigator !== "undefined" && (navigator.maxTouchPoints ?? 0) > 0;
}

/**
 * Opens the camera or the system photo picker. Access is asked for only here, at the moment
 * it's needed; the library picker needs no permission on current iOS and Android. Videos,
 * audio and editing are never requested, and EXIF is not read.
 */
export async function pickPhoto(source: PickSource): Promise<PickResult> {
  try {
    if (source === "camera" && Platform.OS !== "web") {
      const permission = await ImagePicker.requestCameraPermissionsAsync();
      if (!permission.granted) return { status: "denied", message: permission.canAskAgain ? "Camera access is needed to take a photo." : "Camera access is off for GROWTH. Turn it on in Settings, or choose a photo instead." };
    }
    const options: ImagePicker.ImagePickerOptions = { mediaTypes: ["images"], quality: 1, exif: false, allowsEditing: false, allowsMultipleSelection: false };
    const result = source === "camera" ? await ImagePicker.launchCameraAsync(options) : await ImagePicker.launchImageLibraryAsync(options);
    if (result.canceled || !result.assets?.length) return { status: "cancelled" };
    return { status: "picked", asset: result.assets[0] };
  } catch (error) {
    const message = error instanceof Error ? error.message : "";
    if (/camera.*(not available|unavailable)|no camera/i.test(message)) return { status: "error", message: "No camera is available here. Choose a photo instead." };
    return { status: "error", message: "The photo couldn't be opened. Try again." };
  }
}

/** A result the camera returned after Android closed the app to save memory. */
export async function pendingPickResult(): Promise<PickedAsset | null> {
  if (Platform.OS !== "android") return null;
  try {
    const result = await ImagePicker.getPendingResultAsync();
    if (!result || "code" in result || result.canceled || !result.assets?.length) return null;
    return result.assets[0];
  } catch {
    return null;
  }
}

/**
 * Re-encodes a picked image as an upright JPEG: resized, without EXIF or location data, plus a
 * small thumbnail. Re-encoding through the manipulator applies the orientation and drops the
 * original metadata.
 */
export async function processPhoto(asset: PickedAsset): Promise<ProcessedPhoto> {
  const problem = validatePickedAsset(asset);
  if (problem) throw new Error(problem);
  const render = async (longSide: number, compress: number) => {
    const context = ImageManipulator.manipulate(asset.uri);
    const size = resizeFor(asset.width, asset.height, longSide);
    if (size) context.resize(size);
    const image = await context.renderAsync();
    return image.saveAsync({ format: SaveFormat.JPEG, compress });
  };
  const original = await render(photoLimits.originalLongSide, 0.8);
  const thumb = await render(photoLimits.thumbLongSide, 0.7);
  return { originalUri: original.uri, thumbUri: thumb.uri };
}
