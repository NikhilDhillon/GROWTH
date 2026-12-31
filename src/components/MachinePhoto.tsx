import { useEffect, useState } from "react";
import { ActivityIndicator, Image, Platform, Pressable, StyleSheet, View } from "react-native";
import { Camera, ImageIcon, X } from "lucide-react-native";

import { Body } from "@/components/Text";
import { MachineProfile } from "@/types";
import { cameraAvailable, pendingPickResult, pickPhoto, PickSource } from "@/services/machinePhotos/photoPicking";
import { clearPendingPick, rememberPendingPick, takePendingPick } from "@/services/machinePhotos/photoFiles";
import { useMachinePhotoStore } from "@/store/useMachinePhotoStore";
import { confirmDeletion } from "@/utils/deletion";
import { hybridMetrics, isIron } from "@/utils/ironTheme";
import { createThemedStyles } from "@/utils/themedStyles";
import { spacing } from "@/utils/theme";
import { fastTouchStyle, pressableFeedback, touchHitSlop } from "@/utils/touch";

/** Loads a photo URL only while it's on screen; signed URLs are refreshed when they lapse. */
export function useMachinePhotoUrl(profileId: string | null | undefined, size: "thumb" | "original", enabled = true) {
  const record = useMachinePhotoStore((state) => (profileId ? state.photos[profileId] : undefined));
  const resolve = useMachinePhotoStore((state) => state.url);
  const [url, setUrl] = useState<string | null>(null);
  const [failed, setFailed] = useState(false);
  const key = record ? (size === "thumb" ? record.thumbKey : record.originalKey) : null;
  useEffect(() => {
    let live = true;
    setUrl(null);
    setFailed(false);
    if (!profileId || !key || !enabled) return;
    resolve(profileId, size).then((value) => { if (live) setUrl(value); }, () => { if (live) setFailed(true); });
    return () => { live = false; };
  }, [enabled, key, profileId, resolve, size]);
  return { hasPhoto: Boolean(record), url, failed };
}

/** A small thumbnail that opens the preview. It never selects the tag. */
export function MachinePhotoThumb({ profile, active, onPreview }: { profile: MachineProfile; active: boolean; onPreview: () => void }) {
  const { palette, styles } = useStyles();
  const { hasPhoto, url } = useMachinePhotoUrl(profile.id, "thumb");
  if (!hasPhoto) return null;
  return (
    <Pressable accessibilityRole="button" accessibilityLabel={`Preview photo of ${profile.label}`} hitSlop={touchHitSlop} onPress={onPreview} style={pressableFeedback(styles.thumbButton)}>
      {url ? <Image source={{ uri: url }} style={[styles.thumb, active && styles.thumbActive]} accessibilityIgnoresInvertColors />
        : <View style={[styles.thumb, styles.thumbEmpty]}><ImageIcon size={13} color={palette.muted} /></View>}
    </Pressable>
  );
}

/** The full reference photo, shown in place (the panel can sit inside a sheet, so no second modal). */
export function MachinePhotoPreview({ profile, onClose }: { profile: MachineProfile; onClose: () => void }) {
  const { palette, styles } = useStyles();
  const { url, failed } = useMachinePhotoUrl(profile.id, "original");
  return (
    <View style={styles.preview} accessibilityLabel={`Reference photo of ${profile.label}`}>
      <View style={styles.previewHeader}>
        <Body numberOfLines={1} style={styles.previewTitle}>{profile.label}</Body>
        <Pressable accessibilityRole="button" accessibilityLabel="Close photo" hitSlop={touchHitSlop} onPress={onClose} style={pressableFeedback(styles.iconButton)}>
          <X size={18} color={palette.ink} />
        </Pressable>
      </View>
      {url ? <Image source={{ uri: url }} resizeMode="contain" style={styles.previewImage} accessibilityIgnoresInvertColors />
        : <View style={[styles.previewImage, styles.previewEmpty]}>{failed ? <Body style={styles.hint}>The photo couldn't load. Check your connection and try again.</Body> : <ActivityIndicator color={palette.muted} />}</View>}
      {profile.notes ? <Body style={styles.hint}>{profile.notes}</Body> : null}
    </View>
  );
}

/** Take, choose, replace or remove the selected tag's photo. The tag is always saved first. */
export function MachinePhotoActions({ profile, onPreview }: { profile: MachineProfile; onPreview: () => void }) {
  const { palette, styles } = useStyles();
  const accountId = useMachinePhotoStore((state) => state.accountId);
  const hasPhoto = useMachinePhotoStore((state) => Boolean(state.photos[profile.id]));
  const busy = useMachinePhotoStore((state) => Boolean(state.busy[profile.id]));
  const loaded = useMachinePhotoStore((state) => state.loaded);
  const loadError = useMachinePhotoStore((state) => state.error);
  const savePhoto = useMachinePhotoStore((state) => state.savePhoto);
  const removePhoto = useMachinePhotoStore((state) => state.removePhoto);
  const { url } = useMachinePhotoUrl(profile.id, "thumb");
  const [message, setMessage] = useState<string | null>(null);
  const camera = cameraAvailable();

  // A photo the camera returned after Android restarted the app goes to the tag it was taken for.
  useEffect(() => {
    if (!accountId || !loaded || Platform.OS !== "android") return;
    if (takePendingPick(accountId) !== profile.id) return;
    void pendingPickResult().then((asset) => {
      if (asset) void attach(asset);
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [accountId, loaded, profile.id]);

  async function attach(asset: Parameters<typeof savePhoto>[1]) {
    setMessage(null);
    try {
      await savePhoto(profile.id, asset);
      setMessage(hasPhoto ? "Photo replaced." : "Photo saved.");
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "The photo couldn't be saved. Your tag is unchanged.");
    }
  }

  async function pick(source: PickSource) {
    setMessage(null);
    if (accountId && source === "camera") rememberPendingPick(accountId, profile.id);
    const result = await pickPhoto(source);
    clearPendingPick();
    if (result.status === "picked") await attach(result.asset);
    else if (result.status !== "cancelled") setMessage(result.message);
  }

  async function remove() {
    if (!await confirmDeletion({ title: "Remove photo?", message: `The ${profile.label} tag, its setup note and its history stay.`, confirmLabel: "Remove" }).catch(() => false)) return;
    setMessage(null);
    try {
      await removePhoto(profile.id);
      setMessage("Photo removed.");
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "Couldn't remove the photo.");
    }
  }

  return (
    <View style={styles.actions}>
      {hasPhoto ? (
        <Pressable accessibilityRole="button" accessibilityLabel={`Preview photo of ${profile.label}`} onPress={onPreview} style={pressableFeedback(styles.largeThumbButton)}>
          {url ? <Image source={{ uri: url }} style={styles.largeThumb} accessibilityIgnoresInvertColors /> : <View style={[styles.largeThumb, styles.thumbEmpty]}><ImageIcon size={18} color={palette.muted} /></View>}
        </Pressable>
      ) : null}
      <View style={styles.actionColumn}>
        <View style={styles.actionRow}>
          {camera ? <ActionChip icon={<Camera size={15} color={palette.ink} />} label={hasPhoto ? "Retake" : "Take photo"} disabled={busy || !loaded} onPress={() => void pick("camera")} /> : null}
          <ActionChip icon={<ImageIcon size={15} color={palette.ink} />} label={hasPhoto ? "Replace" : camera ? "Choose" : "Choose photo"} disabled={busy || !loaded} onPress={() => void pick("library")} />
          {hasPhoto ? <ActionChip label="Remove" tone="danger" disabled={busy} onPress={() => void remove()} /> : null}
        </View>
        {busy ? <Body style={styles.hint} accessibilityLiveRegion="polite">Saving photo…</Body>
          : message ? <Body style={styles.hint} accessibilityLiveRegion="polite">{message}</Body>
          : loadError ? <Body style={styles.hint}>{loadError}</Body>
          : !hasPhoto ? <Body style={styles.hint}>Optional. A private photo to recognise this machine.</Body> : null}
      </View>
    </View>
  );
}

function ActionChip({ label, icon, onPress, disabled, tone }: { label: string; icon?: React.ReactNode; onPress: () => void; disabled?: boolean; tone?: "danger" }) {
  const { styles } = useStyles();
  return (
    <Pressable accessibilityRole="button" accessibilityState={{ disabled: Boolean(disabled) }} disabled={disabled} hitSlop={touchHitSlop} onPress={onPress}
      style={pressableFeedback([styles.chip, disabled && styles.disabled])}>
      {icon}
      <Body style={[styles.chipText, tone === "danger" && styles.dangerText]}>{label}</Body>
    </Pressable>
  );
}

const useStyles = createThemedStyles((palette) => StyleSheet.create({
  thumbButton: { minHeight: 36, paddingLeft: 4, justifyContent: "center", ...fastTouchStyle },
  thumb: { width: 28, height: 28, borderRadius: isIron ? 3 : 999, backgroundColor: palette.surfaceAlt },
  thumbActive: { borderWidth: 1, borderColor: palette.onAction },
  thumbEmpty: { alignItems: "center", justifyContent: "center", borderWidth: StyleSheet.hairlineWidth, borderColor: palette.border },
  preview: { gap: spacing.sm, paddingVertical: spacing.xs },
  previewHeader: { flexDirection: "row", alignItems: "center", gap: spacing.sm },
  previewTitle: { flex: 1, color: palette.ink, fontWeight: "700" },
  previewImage: { width: "100%", aspectRatio: 4 / 3, maxHeight: 360, borderRadius: isIron ? hybridMetrics.radius : 12, backgroundColor: palette.surface },
  previewEmpty: { alignItems: "center", justifyContent: "center", padding: spacing.md },
  iconButton: { width: 44, height: 44, alignItems: "center", justifyContent: "center", ...fastTouchStyle },
  actions: { flexDirection: "row", gap: spacing.md, alignItems: "flex-start" },
  largeThumbButton: { ...fastTouchStyle },
  largeThumb: { width: 64, height: 64, borderRadius: isIron ? hybridMetrics.radius : 10, backgroundColor: palette.surface },
  actionColumn: { flex: 1, minWidth: 0, gap: spacing.xs },
  actionRow: { flexDirection: "row", flexWrap: "wrap", gap: spacing.sm },
  chip: { minHeight: 36, flexDirection: "row", alignItems: "center", gap: spacing.xs, paddingHorizontal: spacing.md, borderRadius: isIron ? hybridMetrics.chipRadius : 999, backgroundColor: palette.surface, ...fastTouchStyle },
  chipText: { color: palette.ink, fontWeight: "700", fontSize: 13 },
  dangerText: { color: palette.danger },
  disabled: { opacity: 0.5 },
  hint: { color: palette.muted, fontSize: 12, lineHeight: 16 }
}));
