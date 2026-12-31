import * as Clipboard from "expo-clipboard";
import { Check, UserPlus } from "lucide-react-native";
import { useEffect, useMemo, useState } from "react";
import { ActivityIndicator, ScrollView, Share, StyleSheet, Text, TextInput, View } from "react-native";

import { SheetModal } from "@/components/SheetModal";
import { Avatar } from "@/components/Avatar";
import { BottomSheet } from "@/components/BottomSheet";
import { Button } from "@/components/Button";
import { GroupedList, ListRow, Section, SectionFooter, SectionHeader } from "@/components/GroupedList";
import { Screen } from "@/components/Screen";
import { SearchField } from "@/components/SearchField";
import { SegmentedControl } from "@/components/SegmentedControl";
import { catalogExercises, getExerciseLoadType } from "@/constants/exercises";
import { useFitnessStore } from "@/store/useFitnessStore";
import type { Friend, FriendInvite } from "@/types";
import { useAfterDismiss } from "@/utils/afterDismiss";
import { formatCompactDate } from "@/utils/date";
import { confirmDeletion } from "@/utils/deletion";
import { hybridMetrics, hybridType } from "@/utils/ironTheme";
import { keyboardDismissProps } from "@/utils/keyboard";
import { createThemedStyles } from "@/utils/themedStyles";
import { spacing } from "@/utils/theme";
import { formatWeight } from "@/utils/units";
import { friendGroups, inviteToken, nothingLoaded, plainSocialError, rankingFor, splitLine, startingLift } from "./friendsModel";

type Tab = "rankings" | "friends";
const shared = "Friends see your name and the date, weight and reps of your free-weight sets. They never see your bodyweight, food, photos or notes.";

/** Friends on phones: who's strongest on a lift you share, then the people and invites behind it. */
export function HybridFriendsScreen() {
  const { palette, styles } = useStyles();
  const currentUser = useFitnessStore((state) => state.currentUser);
  const exercises = useFitnessStore((state) => state.exercises);
  const sets = useFitnessStore((state) => state.sets);
  const unit = useFitnessStore((state) => state.unitSystem);
  const data = useFitnessStore((state) => state.socialData);
  const loading = useFitnessStore((state) => state.socialLoading);
  const error = useFitnessStore((state) => state.socialError);
  const split = useFitnessStore((state) => state.trainingSplit);
  const { loadSocial, createFriendInvite, acceptFriendInvite, revokeFriendInvite, removeFriend, requestSplitSync, respondSplitSync, removeSplitSync } = useFitnessStore.getState();
  const [tab, setTab] = useState<Tab>("rankings");
  const [chosen, setChosen] = useState<number | null>(null);
  const [picking, setPicking] = useState(false);
  const [openFriend, setOpenFriend] = useState<string | null>(null);
  const [openInvite, setOpenInvite] = useState<string | null>(null);
  const [code, setCode] = useState("");
  const [notice, setNotice] = useState<string | null>(null);

  useEffect(() => { void loadSocial(); }, [loadSocial]);

  const eligible = useMemo(() => {
    const catalog = new Set(catalogExercises.map((exercise) => exercise.name));
    const free = exercises.filter((exercise) => exercise.creator_id == null && catalog.has(exercise.name) && getExerciseLoadType(exercise.name) === "external").map((exercise) => exercise.id);
    return [...new Set([...free, ...data.leaderboard.map((entry) => entry.exercise_id)])];
  }, [exercises, data.leaderboard]);
  const sessionCounts = useMemo(() => {
    const seen = new Map<number, Set<number>>();
    for (const set of sets) seen.set(set.exercise_id, (seen.get(set.exercise_id) ?? new Set()).add(set.session_id));
    return seen;
  }, [sets]);
  const sessionsOf = (id: number) => sessionCounts.get(id)?.size ?? 0;
  const lift = chosen ?? startingLift(eligible, data.leaderboard, sessionsOf);
  const nameOf = (id: number | null) => exercises.find((exercise) => exercise.id === id)?.name ?? data.leaderboard.find((entry) => entry.exercise_id === id)?.exercise_name ?? "Exercise";
  const ranking = lift === null ? [] : rankingFor(data.leaderboard, lift);
  const { accepted, pending, asking } = friendGroups(data.friends);
  const unknown = Boolean(error) && nothingLoaded(data);
  const splitDays = split.days.map((day) => day.label).filter(Boolean).join(", ");

  /** Runs an action, then says it worked only if the store agrees. */
  async function act(action: () => Promise<void>, done: string) {
    setNotice(null);
    await action();
    if (!useFitnessStore.getState().socialError) setNotice(done);
    return !useFitnessStore.getState().socialError;
  }

  async function share(url: string) {
    try { await Share.share({ message: `Train with me on GROWTH: ${url}` }); }
    catch { await copy(url); }
  }
  async function copy(url: string) {
    await Clipboard.setStringAsync(url);
    setNotice("Link copied.");
  }
  async function invite() {
    setTab("friends");
    setNotice(null);
    await createFriendInvite();
    const { lastInviteUrl, socialError } = useFitnessStore.getState();
    if (!socialError && lastInviteUrl) await share(lastInviteUrl);
  }
  async function accept() {
    const token = inviteToken(code);
    if (!token || loading) return;
    if (await act(() => acceptFriendInvite(token), "You're connected.")) setCode("");
  }
  async function answerSplit(friend: Friend, yes: boolean) {
    if (!friend.split_sync_request_id) return;
    if (yes && !await confirmDeletion({ title: `Use ${friend.name}'s split?`, message: `It replaces your weekly split${splitDays ? ` (${splitDays})` : ""}. After that, a change either of you makes updates both.`, confirmLabel: "Use their split" })) return;
    await act(() => respondSplitSync(friend.split_sync_request_id!, yes), yes ? `You and ${friend.name} now share a split.` : "Declined.");
  }

  if (data.notice) return (
    <Screen>
      <GroupedList><ListRow title="Friends needs an online account" subtitle="This phone isn't signed in to one, so there's nobody to compare with. Your training is saved here as usual." /></GroupedList>
      <SectionFooter>With an account you can compare your best lifts with people you invite, and share a weekly split.</SectionFooter>
    </Screen>
  );

  const picked = accepted.find((friend) => friend.id === openFriend);
  const pickedInvite = data.invites.find((item) => item.id === openInvite);
  return (
    <Screen>
      <SegmentedControl accessibilityLabel="Friends section" value={tab} onChange={(next) => { setTab(next); setNotice(null); }}
        options={[{ key: "rankings", label: "Rankings" }, { key: "friends", label: asking.length ? `Friends · ${asking.length} new` : accepted.length ? `Friends · ${accepted.length}` : "Friends" }]} />
      {error ? <GroupedList><ListRow title={unknown ? "Couldn't load your friends" : "That didn't go through"} subtitle={`${plainSocialError(error)} Your training isn't affected.`} />
        <ListRow title={loading ? "Trying again…" : "Try again"} tone="accent" disabled={loading} onPress={() => void loadSocial()} /></GroupedList> : null}
      {notice ? <Text accessibilityLiveRegion="polite" style={styles.notice}>{notice}</Text> : null}

      {tab === "rankings" ? <>
        {lift !== null ? <GroupedList><ListRow title={nameOf(lift)} subtitle="Estimated 1-rep max" accessibilityHint="Choose another lift" trailing={loading ? <ActivityIndicator color={palette.muted} /> : null} onPress={() => setPicking(true)} /></GroupedList> : null}
        {unknown ? null : <GroupedList>
          {ranking.length ? ranking.map((entry, index) => {
            const you = String(entry.user_id) === String(currentUser?.id);
            const name = you ? "You" : entry.name;
            return <ListRow key={entry.user_id} title={name} subtitle={[entry.best_sets?.length ? entry.best_sets.slice(0, 2).map((set) => `${formatWeight(set.weight, unit)} × ${set.reps}`).join(", ") : null, formatCompactDate(entry.achieved_at.slice(0, 10))].filter(Boolean).join(" · ")}
              leading={<View style={styles.rank}><Text style={[styles.rankText, index === 0 && styles.rankFirst]}>{index + 1}</Text><Avatar name={entry.name} size={32} /></View>}
              value={formatWeight(entry.best_estimated_1rm, unit)} valueTone={you ? "accent" : "ink"} accessibilityLabel={`${index + 1}, ${name}, ${formatWeight(entry.best_estimated_1rm, unit)}`} />;
          }) : <ListRow title={loading ? "Loading…" : "Nobody has a result for this yet"} subtitle={loading ? null : "Log it, or pick another lift."} />}
          {!unknown && !accepted.length && !loading ? <ListRow title="Invite a friend to compare" tone="accent" onPress={() => void invite()} /> : null}
        </GroupedList>}
        <SectionFooter>Only free-weight lifts are ranked. Machines differ from gym to gym, and bodyweight lifts depend on your weight, so those stay with you.</SectionFooter>
      </> : <>
        {asking.map((friend) => <Section key={friend.id}>
          <SectionHeader title={`${friend.name} wants to share a split`} />
          <GroupedList>
            <ListRow title="Use their split" tone="accent" disabled={loading} onPress={() => void answerSplit(friend, true)} />
            <ListRow title="Decline" disabled={loading} chevron={false} onPress={() => void answerSplit(friend, false)} />
          </GroupedList>
          <SectionFooter>Accepting replaces your weekly split. After that, a change either of you makes updates both.</SectionFooter>
        </Section>)}

        {unknown ? null : <Section>
          <SectionHeader title="Your friends" />
          <GroupedList>
            {accepted.length ? accepted.map((friend) => <ListRow key={friend.id} title={friend.name} subtitle={splitLine(friend) ?? `Friends since ${formatCompactDate(friend.created_at.slice(0, 10))}`} leading={<Avatar name={friend.name} size={32} />} onPress={() => setOpenFriend(friend.id)} />)
              : <ListRow title={loading ? "Loading…" : "No friends yet"} subtitle={loading ? null : "Send someone a link to compare lifts."} />}
            {pending.map((friend) => <ListRow key={friend.id} title={friend.name} subtitle={friend.direction === "sent" ? "Hasn't accepted yet" : "Invited you"} leading={<Avatar name={friend.name} size={32} />} />)}
          </GroupedList>
        </Section>}
        <Button label="Invite a friend" icon={UserPlus} variant="primary" size="lg" fullWidth loading={loading} onPress={() => void invite()} />
        <SectionFooter>{`Each link adds one person. ${shared}`}</SectionFooter>

        {data.invites.length ? <Section>
          <SectionHeader title="Links not used yet" />
          <GroupedList>{data.invites.map((item) => <ListRow key={item.id} title={`Made ${formatCompactDate(item.created_at.slice(0, 10))}`} subtitle={`Works until ${formatCompactDate(item.expires_at.slice(0, 10))}`} onPress={() => setOpenInvite(item.id)} />)}</GroupedList>
        </Section> : null}

        <Section>
          <SectionHeader title="Have an invite?" />
          <View style={styles.codeCard}>
            <TextInput accessibilityLabel="Invite link or code" autoCapitalize="none" autoCorrect={false} value={code} onChangeText={setCode} placeholder="Paste the link or code" placeholderTextColor={palette.muted} returnKeyType="go" onSubmitEditing={() => void accept()} style={styles.codeInput} />
            <Button label="Accept invite" fullWidth disabled={!code.trim() || loading} onPress={() => void accept()} />
          </View>
          <SectionFooter>You'll both see each other's free-weight sets.</SectionFooter>
        </Section>
      </>}

      <LiftPicker visible={picking} ids={eligible} selected={lift} nameOf={nameOf} withResults={new Set(data.leaderboard.map((entry) => entry.exercise_id))} onPick={setChosen} onClose={() => setPicking(false)} />
      <FriendSheet friend={picked ?? null} busy={loading} splitDays={splitDays} onClose={() => setOpenFriend(null)}
        onAsk={(friend) => act(() => requestSplitSync(friend.id, split.days), `Asked ${friend.name}. Your split stays as it is.`)}
        onStop={async (friend) => {
          const on = friend.split_sync_status === "synced";
          if (!await confirmDeletion(on ? { title: "Stop sharing your split?", message: `You both keep the split you have now. Later changes won't reach ${friend.name}.`, confirmLabel: "Stop sharing" } : { title: "Cancel this request?", message: `${friend.name} won't be able to accept it.`, confirmLabel: "Cancel request" })) return false;
          return act(() => removeSplitSync(friend.id), on ? "You no longer share a split." : "Request cancelled.");
        }}
        onRemove={async (friend) => {
          if (!await confirmDeletion({ title: `Remove ${friend.name}?`, message: "You'll disappear from each other's rankings and stop sharing a split. To undo it, one of you sends a new invite.", confirmLabel: "Remove" })) return false;
          return act(() => removeFriend(friend.id), `Removed ${friend.name}.`);
        }} />
      <InviteSheet invite={pickedInvite ?? null} busy={loading} onClose={() => setOpenInvite(null)} onShare={share} onCopy={copy}
        onCancel={async (item) => {
          if (!await confirmDeletion({ title: "Cancel this link?", message: "Anyone you sent it to won't be able to use it.", confirmLabel: "Cancel link" })) return false;
          return act(() => revokeFriendInvite(item.id), "Link cancelled.");
        }} />
    </Screen>
  );
}

function LiftPicker({ visible, ids, selected, nameOf, withResults, onPick, onClose }: { visible: boolean; ids: number[]; selected: number | null; nameOf: (id: number) => string; withResults: Set<number>; onPick: (id: number) => void; onClose: () => void }) {
  const { palette, styles } = useStyles();
  const [query, setQuery] = useState("");
  const close = () => { setQuery(""); onClose(); };
  const matches = ids.filter((id) => nameOf(id).toLowerCase().includes(query.trim().toLowerCase())).sort((left, right) => nameOf(left).localeCompare(nameOf(right)));
  const groups = [{ title: "With results", ids: matches.filter((id) => withResults.has(id)) }, { title: withResults.size ? "No results yet" : "Free-weight lifts", ids: matches.filter((id) => !withResults.has(id)) }].filter((group) => group.ids.length);
  return (
    <SheetModal transparent visible={visible} animationType="none" statusBarTranslucent onRequestClose={close}>
      {visible ? <BottomSheet title="Choose a lift" onClose={close}>
        <SearchField label="Search lifts" value={query} onChange={setQuery} />
        <ScrollView {...keyboardDismissProps} style={styles.scroll} contentContainerStyle={styles.sheet}>
          {groups.map((group) => <Section key={group.title}>
            <SectionHeader title={group.title} />
            <GroupedList>{group.ids.map((id) => <ListRow key={id} title={nameOf(id)} chevron={false} accessibilityRole="radio" accessibilityState={{ checked: id === selected }} trailing={id === selected ? <Check size={20} color={palette.accent} strokeWidth={2.6} /> : null}
              onPress={() => { onPick(id); close(); }} />)}</GroupedList>
          </Section>)}
          {groups.length ? null : <Text style={styles.notice}>No free-weight lift matches that.</Text>}
        </ScrollView>
      </BottomSheet> : null}
    </SheetModal>
  );
}

function FriendSheet({ friend, busy, splitDays, onClose, onAsk, onStop, onRemove }: { friend: Friend | null; busy: boolean; splitDays: string; onClose: () => void; onAsk: (friend: Friend) => Promise<boolean>; onStop: (friend: Friend) => Promise<boolean>; onRemove: (friend: Friend) => Promise<boolean> }) {
  const { styles } = useStyles();
  const status = friend?.split_sync_status ?? "none";
  const run = (action: (friend: Friend) => Promise<boolean>) => { if (friend && !busy) void action(friend).then((done) => { if (done) onClose(); }); };
  return (
    <SheetModal transparent visible={friend !== null} animationType="none" statusBarTranslucent onRequestClose={onClose}>
      {friend ? <BottomSheet title={friend.name} eyebrow={`Friends since ${formatCompactDate(friend.created_at.slice(0, 10))}`} disabled={busy} onClose={onClose}>
        <ScrollView {...keyboardDismissProps} style={styles.scroll} contentContainerStyle={styles.sheet}>
          <Section>
            <SectionHeader title="Weekly split" />
            <GroupedList>
              {status === "none" ? <ListRow title="Share my split" subtitle={splitDays || null} tone="accent" disabled={busy} onPress={() => run(onAsk)} />
                : status === "received" ? <ListRow title={`${friend.name} asked to share a split`} subtitle="Answer at the top of the Friends page." />
                  : <ListRow title={status === "synced" ? "Stop sharing" : "Cancel my request"} tone="danger" disabled={busy} onPress={() => run(onStop)} />}
            </GroupedList>
            <SectionFooter>{status === "synced" ? "A change either of you makes to the split updates both." : status === "sent" ? `Waiting for ${friend.name}. Nothing changes until they accept.` : `If ${friend.name} accepts, your split replaces theirs. After that, a change either of you makes updates both.`}</SectionFooter>
          </Section>
          <GroupedList><ListRow title={`Remove ${friend.name}`} tone="danger" disabled={busy} onPress={() => run(onRemove)} /></GroupedList>
        </ScrollView>
      </BottomSheet> : null}
    </SheetModal>
  );
}

function InviteSheet({ invite, busy, onClose, onShare, onCopy, onCancel }: { invite: FriendInvite | null; busy: boolean; onClose: () => void; onShare: (url: string) => Promise<void>; onCopy: (url: string) => Promise<void>; onCancel: (invite: FriendInvite) => Promise<boolean> }) {
  const { after, onDismiss } = useAfterDismiss();
  return (
    <SheetModal transparent visible={invite !== null} animationType="none" statusBarTranslucent onRequestClose={onClose} onDismiss={onDismiss}>
      {invite ? <BottomSheet title="Invite link" eyebrow={`Works until ${formatCompactDate(invite.expires_at.slice(0, 10))}`} disabled={busy} onClose={onClose}>
        <GroupedList>
          <ListRow title="Share it" tone="accent" onPress={() => { after(() => void onShare(invite.invite_url)); onClose(); }} />
          <ListRow title="Copy it" tone="accent" onPress={() => { void onCopy(invite.invite_url); onClose(); }} />
          <ListRow title="Cancel this link" tone="danger" disabled={busy} onPress={() => { void onCancel(invite).then((done) => { if (done) onClose(); }); }} />
        </GroupedList>
      </BottomSheet> : null}
    </SheetModal>
  );
}

const useStyles = createThemedStyles((palette) => StyleSheet.create({
  notice: { color: palette.ink, ...hybridType.callout, paddingHorizontal: spacing.xs },
  rank: { flexDirection: "row", alignItems: "center", gap: spacing.sm },
  rankText: { width: 18, textAlign: "center", color: palette.muted, fontWeight: "700", fontVariant: ["tabular-nums"] },
  rankFirst: { color: palette.accent },
  codeCard: { backgroundColor: palette.surface, borderRadius: hybridMetrics.radius, padding: spacing.lg, gap: spacing.md },
  codeInput: { minHeight: 48, color: palette.ink, fontSize: 17, paddingHorizontal: spacing.md, borderRadius: 10, backgroundColor: palette.surfaceAlt },
  scroll: { flexShrink: 1 },
  sheet: { gap: spacing.lg, paddingTop: spacing.sm, paddingBottom: spacing.sm }
}));
