import { useEffect, useMemo, useState } from "react";
import { Pressable, StyleSheet, TextInput, View } from "react-native";
import { Check, Pencil, Plus, Trash2, X } from "lucide-react-native";

import { MachinePhotoActions, MachinePhotoPreview, MachinePhotoThumb } from "@/components/MachinePhoto";
import { Body, Label } from "@/components/Text";
import { MachineProfileDraft } from "@/constants/machineProfiles";
import { useMachinePhotoStore } from "@/store/useMachinePhotoStore";
import { MachineProfile, UnitSystem } from "@/types";
import { hybridMetrics, hybridType, iron, isIron, ironOr } from "@/utils/ironTheme";
import { createThemedStyles } from "@/utils/themedStyles";
import { spacing } from "@/utils/theme";
import { fastTouchStyle, pressableFeedback, touchHitSlop } from "@/utils/touch";

type ApplyMode = "blank" | "all";

type Props = {
  profiles: MachineProfile[];
  selectedProfileId?: string | null;
  exerciseId?: number | null;
  exerciseName?: string;
  unitSystem: UnitSystem;
  lastLoad?: number | null;
  onSelectProfile: (profileId: string | null) => void;
  onSaveProfile: (profile: MachineProfileDraft) => Promise<MachineProfile>;
  onDeleteProfile: (profileId: string) => Promise<void>;
  onApplyLoad?: (load: string, mode: ApplyMode) => void;
  /** Phones: the panel is the whole sheet, so its choices show at once, without a row to open them. */
  embedded?: boolean;
};

export function MachineProfilePanel({
  profiles,
  selectedProfileId,
  exerciseId,
  exerciseName,
  unitSystem,
  lastLoad,
  onSelectProfile,
  onSaveProfile,
  onDeleteProfile,
  embedded = false
}: Props) {
  const { palette, styles } = useStyles();
  const selectedProfile = profiles.find((profile) => profile.id === selectedProfileId) ?? null;
  const [showForm, setShowForm] = useState(embedded && profiles.length === 0);
  const [expanded, setExpanded] = useState(embedded);
  const [tag, setTag] = useState("");
  const [saving, setSaving] = useState(false);
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [previewId, setPreviewId] = useState<string | null>(null);
  const [editing, setEditing] = useState(false);
  const [editLabel, setEditLabel] = useState("");
  const [editNote, setEditNote] = useState("");
  const ensurePhotos = useMachinePhotoStore((state) => state.ensureLoaded);
  const removePhoto = useMachinePhotoStore((state) => state.removePhoto);
  const previewProfile = profiles.find((profile) => profile.id === previewId) ?? null;
  // Photos load only once the tag list is opened, never at startup or on Train.
  useEffect(() => { if (expanded || showForm) void ensurePhotos(); }, [ensurePhotos, expanded, showForm]);
  useEffect(() => { setEditing(false); }, [selectedProfileId]);
  const sortedProfiles = useMemo(() => {
    return [...profiles].sort((left, right) => {
      const leftLinked = exerciseId && left.exerciseIds.includes(exerciseId) ? 1 : 0;
      const rightLinked = exerciseId && right.exerciseIds.includes(exerciseId) ? 1 : 0;
      return rightLinked - leftLinked || (right.lastUsedAt ?? right.updatedAt).localeCompare(left.lastUsedAt ?? left.updatedAt);
    });
  }, [exerciseId, profiles]);

  async function saveTag() {
    const label = tag.trim();
    if (!label) {
      setError(ironOr("Enter a name for the machine.", "Enter a machine tag."));
      return;
    }
    setSaving(true);
    setError(null);
    try {
      const saved = await onSaveProfile({
        label,
        machineType: "selectorized",
        stackUnit: unitSystem,
        increment: unitSystem === "kg" ? 2.5 : 5,
        minLoad: 0,
        maxLoad: unitSystem === "kg" ? 100 : 200,
        pulleyRatio: "unknown",
        exerciseIds: exerciseId ? [exerciseId] : []
      });
      onSelectProfile(saved.id);
      setTag("");
      setShowForm(false);
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : ironOr("Couldn't save the machine. Try again.", "Could not save machine tag."));
    } finally {
      setSaving(false);
    }
  }

  async function saveDetails(profile: MachineProfile) {
    const label = editLabel.trim();
    if (!label) {
      setError(ironOr("Enter a name for the machine.", "Enter a machine tag."));
      return;
    }
    setSaving(true);
    setError(null);
    try {
      // Only the label and note change; every other setting is carried over as it is.
      await onSaveProfile({ ...profile, label, notes: editNote.trim() || undefined });
      setEditing(false);
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : ironOr("Couldn't save the machine. Try again.", "Could not save machine tag."));
    } finally {
      setSaving(false);
    }
  }

  async function deleteTag(profileId: string) {
    setDeletingId(profileId);
    setError(null);
    try {
      await onDeleteProfile(profileId);
      if (selectedProfileId === profileId) onSelectProfile(null);
      if (previewId === profileId) setPreviewId(null);
      setConfirmDeleteId(null);
      // The tag is gone; its photo goes too. A failure here leaves only an orphaned private object.
      void ensurePhotos().then(() => removePhoto(profileId)).catch(() => undefined);
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : ironOr("Couldn't delete the machine. Try again.", "Could not delete machine tag."));
    } finally {
      setDeletingId(null);
    }
  }

  // Tags are optional: untagged entries share one history, so this stays a single row until opened.
  const open = expanded || showForm;
  const onActive = isIron ? palette.background : palette.onAction;
  return (
    <View style={styles.machinePanel}>
      {embedded ? null : <Pressable accessibilityRole="button" accessibilityLabel={open ? ironOr("Close machines", "Close machine tags") : ironOr("Choose machine", "Choose machine tag")} accessibilityState={{ expanded: open }}
        onPress={() => { setError(null); setExpanded(!open); setShowForm(false); }} style={pressableFeedback(styles.headerRow)}>
        <View style={styles.flex}>
          <Label>Machine</Label>
          <Body numberOfLines={1} style={styles.selectedText}>{selectedProfile?.label ?? ironOr("Any machine", "No tag")}</Body>
          {selectedProfile?.notes && !open ? <Body numberOfLines={2} style={styles.hintText}>{selectedProfile.notes}</Body> : null}
          {selectedProfile && lastLoad !== null && lastLoad !== undefined ? (
            <Body style={styles.hintText}>Last load {formatMachineLoad(lastLoad, selectedProfile, unitSystem)}</Body>
          ) : !selectedProfile ? <Body style={styles.hintText}>{ironOr("Optional. Name a machine to keep its numbers separate.", "Optional. Tag a machine to give it its own trend.")}</Body> : null}
        </View>
        <View style={styles.togglePill}><Body style={styles.togglePillText}>{open ? "Done" : sortedProfiles.length ? "Change" : ironOr("Add", "Add tag")}</Body></View>
      </Pressable>}

      {open ? <>
        <View style={styles.profileChips}>
          <Pressable accessibilityRole="button" accessibilityState={{ selected: !selectedProfile }} onPress={() => onSelectProfile(null)}
            style={pressableFeedback([styles.profileRow, isIron && styles.addChip, !selectedProfile && styles.profileRowActive])}>
            <Body style={[styles.profileChipText, !isIron && styles.profileSelect, !selectedProfile && styles.profileChipTextActive]}>{ironOr("Any machine", "No tag")}</Body>
          </Pressable>
          {sortedProfiles.map((profile) => {
            const active = profile.id === selectedProfile?.id;
            const confirmingDelete = confirmDeleteId === profile.id;
            return (
              <View key={profile.id} style={[styles.profileRow, active && styles.profileRowActive]}>
                <MachinePhotoThumb profile={profile} active={active} onPreview={() => setPreviewId(previewId === profile.id ? null : profile.id)} />
                <Pressable accessibilityRole="button" accessibilityState={{ selected: active }} hitSlop={touchHitSlop} onPress={() => onSelectProfile(profile.id)} style={pressableFeedback(styles.profileSelect)}>
                  <Body style={[styles.profileChipText, active && styles.profileChipTextActive]}>{profile.label}</Body>
                </Pressable>
                {confirmingDelete ? (
                  <>
                    <Pressable disabled={deletingId === profile.id} onPress={() => void deleteTag(profile.id)} style={pressableFeedback(styles.confirmDeleteButton)}>
                      <Body style={styles.confirmDeleteText}>{deletingId === profile.id ? "Deleting" : "Delete"}</Body>
                    </Pressable>
                    <Pressable accessibilityLabel={`Cancel deleting ${profile.label}`} onPress={() => setConfirmDeleteId(null)} style={pressableFeedback(styles.tagIconButton)}>
                      <X size={15} color={active ? onActive : palette.ink} />
                    </Pressable>
                  </>
                ) : (
                  <Pressable accessibilityLabel={`Delete ${profile.label}`} onPress={() => setConfirmDeleteId(profile.id)} style={pressableFeedback(styles.tagIconButton)}>
                    <Trash2 size={14} color={active ? onActive : palette.muted} />
                  </Pressable>
                )}
              </View>
            );
          })}
          {!showForm ? <Pressable accessibilityRole="button" accessibilityLabel={ironOr("Add a machine", "Add machine tag")} onPress={() => { setError(null); setShowForm(true); }} style={pressableFeedback([styles.profileRow, styles.addChip])}>
            <Plus size={15} color={palette.ink} />
            <Body style={styles.profileChipText}>{ironOr("New machine", "New tag")}</Body>
          </Pressable> : null}
        </View>
        {previewProfile ? <MachinePhotoPreview profile={previewProfile} onClose={() => setPreviewId(null)} /> : null}
        {selectedProfile && !showForm ? (
          <View style={styles.details}>
            {editing ? (
              <>
                <TextInput style={styles.input} value={editLabel} onChangeText={setEditLabel} maxLength={60} accessibilityLabel={ironOr("Machine name", "Machine tag name")}
                  placeholder={ironOr("Machine name", "Tag name")} placeholderTextColor={palette.muted} returnKeyType="next" />
                <TextInput style={[styles.input, styles.noteInput]} value={editNote} onChangeText={setEditNote} maxLength={300} multiline accessibilityLabel="Setup note"
                  placeholder="Setup note, e.g. seat 4, back pad 2" placeholderTextColor={palette.muted} />
                <View style={styles.tagRow}>
                  <Pressable accessibilityRole="button" disabled={saving} onPress={() => void saveDetails(selectedProfile)} style={pressableFeedback(styles.primaryButton)}>
                    <Check size={17} color={palette.onAction} />
                    <Body style={styles.primaryButtonText}>{saving ? "Saving" : "Save"}</Body>
                  </Pressable>
                  <Pressable accessibilityRole="button" onPress={() => { setEditing(false); setError(null); }} style={pressableFeedback(styles.secondaryButton)}>
                    <Body style={styles.profileChipText}>Cancel</Body>
                  </Pressable>
                </View>
              </>
            ) : (
              <Pressable accessibilityRole="button" accessibilityLabel={`Edit name and setup note for ${selectedProfile.label}`}
                onPress={() => { setEditLabel(selectedProfile.label); setEditNote(selectedProfile.notes ?? ""); setEditing(true); setError(null); }} style={pressableFeedback(styles.editRow)}>
                <View style={styles.flex}>
                  <Body style={styles.profileChipText}>{selectedProfile.notes ? "Setup note" : "Add a setup note"}</Body>
                  {selectedProfile.notes ? <Body style={styles.hintText}>{selectedProfile.notes}</Body> : <Body style={styles.hintText}>Seat, pads, handle or pin positions.</Body>}
                </View>
                <Pencil size={15} color={palette.muted} />
              </Pressable>
            )}
            <MachinePhotoActions profile={selectedProfile} onPreview={() => setPreviewId(previewId === selectedProfile.id ? null : selectedProfile.id)} />
          </View>
        ) : null}
        {showForm ? (
          <View style={styles.tagRow}>
            <TextInput autoFocus style={styles.input} value={tag} onChangeText={setTag} onSubmitEditing={() => void saveTag()}
              placeholder={ironOr("Name, like Hammer Strength", "e.g. Gym cable A")} placeholderTextColor={palette.muted} returnKeyType="done" accessibilityLabel={`${ironOr("New machine", "New machine tag")} for ${exerciseName ?? "this exercise"}`} />
            <Pressable disabled={saving} hitSlop={touchHitSlop} onPress={() => void saveTag()} style={pressableFeedback(styles.primaryButton)}>
              <Check size={17} color={palette.onAction} />
              <Body style={styles.primaryButtonText}>{saving ? "Saving" : "Add"}</Body>
            </Pressable>
          </View>
        ) : null}
        {error ? <Body style={styles.errorText}>{error}</Body> : null}
      </> : null}
    </View>
  );
}

function formatMachineLoad(load: number, profile: MachineProfile | null, unitSystem: UnitSystem) {
  const formatted = Number.isInteger(load) ? String(load) : load.toFixed(1);
  if (profile?.stackUnit === "kg") return `${formatted} kg`;
  if (profile?.stackUnit === "plate") return `${formatted} plates`;
  return `${formatted} ${unitSystem}`;
}

const useStyles = createThemedStyles((palette) => StyleSheet.create({
  machinePanel: { borderRadius: isIron ? hybridMetrics.radius : 14, paddingHorizontal: spacing.md, paddingVertical: spacing.sm, gap: spacing.sm, backgroundColor: palette.surfaceAlt, ...iron({ backgroundColor: palette.surface, paddingHorizontal: spacing.lg }) },
  headerRow: { minHeight: 48, flexDirection: "row", gap: spacing.md, alignItems: "center", ...fastTouchStyle },
  flex: { flex: 1, minWidth: 0, gap: 2 },
  selectedText: { color: palette.ink, fontWeight: "700", fontSize: 15, ...iron({ fontSize: 17, fontWeight: "400" as const }) },
  hintText: { color: palette.muted, fontSize: 12, lineHeight: 16, ...iron({ ...hybridType.footnote }) },
  togglePill: { minHeight: isIron ? 44 : 32, paddingHorizontal: spacing.md, borderRadius: 999, justifyContent: "center", backgroundColor: isIron ? palette.surfaceAlt : palette.surface },
  togglePillText: { color: palette.ink, fontWeight: "700", fontSize: 13 },
  profileChips: { flexDirection: "row", flexWrap: "wrap", gap: spacing.sm, paddingBottom: spacing.xs },
  profileRow: { minHeight: isIron ? 44 : 36, flexDirection: "row", alignItems: "center", borderRadius: 999, backgroundColor: isIron ? palette.surfaceAlt : palette.surface, overflow: "hidden", ...fastTouchStyle },
  profileRowActive: { backgroundColor: isIron ? palette.ink : palette.action },
  addChip: { gap: spacing.xs, paddingHorizontal: spacing.md },
  profileSelect: { minHeight: isIron ? 44 : 36, justifyContent: "center", paddingLeft: spacing.md, paddingRight: spacing.sm },
  profileChipText: { color: palette.ink, fontWeight: "700", fontSize: 13 },
  profileChipTextActive: { color: isIron ? palette.background : palette.onAction },
  tagIconButton: { width: isIron ? 44 : 32, minHeight: isIron ? 44 : 36, alignItems: "center", justifyContent: "center" },
  confirmDeleteButton: { minHeight: isIron ? 44 : 28, borderRadius: 999, backgroundColor: palette.danger, alignItems: "center", justifyContent: "center", paddingHorizontal: spacing.sm },
  confirmDeleteText: { color: palette.surface, fontWeight: "800", fontSize: 12 },
  tagRow: { flexDirection: "row", gap: spacing.sm, paddingBottom: spacing.xs },
  input: { minHeight: 44, flex: 1, minWidth: 0, borderWidth: isIron ? 0 : 1, borderColor: palette.border, borderRadius: isIron ? hybridMetrics.radius : 12, backgroundColor: isIron ? palette.surfaceAlt : palette.surface, paddingHorizontal: spacing.md, color: palette.ink, fontSize: 16, fontWeight: "600" },
  primaryButton: { minHeight: 44, borderRadius: isIron ? hybridMetrics.radius : 12, backgroundColor: palette.action, alignItems: "center", justifyContent: "center", flexDirection: "row", gap: spacing.xs, paddingHorizontal: spacing.md, ...fastTouchStyle },
  primaryButtonText: { color: palette.onAction, fontWeight: "800" },
  errorText: { color: palette.danger, fontWeight: "700" },
  details: { gap: spacing.sm, paddingTop: spacing.xs, borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: palette.border },
  editRow: { minHeight: 44, flexDirection: "row", alignItems: "center", gap: spacing.sm, ...fastTouchStyle },
  noteInput: { minHeight: 64, paddingTop: spacing.sm, textAlignVertical: "top", flex: 0 },
  secondaryButton: { minHeight: 44, borderRadius: isIron ? hybridMetrics.radius : 12, backgroundColor: isIron ? palette.surfaceAlt : palette.surface, alignItems: "center", justifyContent: "center", paddingHorizontal: spacing.md, ...fastTouchStyle }
}));
