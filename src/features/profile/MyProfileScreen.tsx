import { ScrollView, View } from 'react-native';

import {
  AddChip,
  Avatar,
  Button,
  ChipRow,
  EditCard,
  icons,
  LinkButton,
  PersonRow,
  Screen,
  ScreenHeader,
  SettingRow,
  TagChip,
  Text,
  usePopupSwitch,
} from '@/components';
import { useTheme } from '@/theme';

import { useMyProfileScreen, useProfileAddTag, type MyProfileModel } from './hooks';
import { AddTagPopup } from './popups/AddTagPopup';
import { AvatarPickerPopup } from './popups/AvatarPickerPopup';
import { DeleteAccountPopup } from './popups/DeleteAccountPopup';
import { EditSentencePopup } from './popups/EditSentencePopup';

/**
 * Your profile (14-Tags, 62-TagsDark; popups 43 to 45). Route: app/profile.tsx, outside the
 * tabs (no tab bar).
 *
 * <Screen top 56, padX 16>: the top bar ("Your profile", plain Back), then a scrolling
 * column: avatar (xl) with "Change avatar", the serif name, "What people can come to you
 * for" and the sentence card, "Your tags" with removable chips and the dashed Add (gone
 * at 12 tags), the error line of a failed removal, the Blocked list (only when it has
 * rows), and at the foot the sign-in method, Sign out and Delete account (not drawn: one
 * more row of the same kind, its label lined up with "Sign out"), 32px above the bottom. When it
 * all fits, the foot rests at the bottom as drawn; on a small phone everything scrolls,
 * and the 32px sits inside the scroll so the list runs to the bottom edge.
 *
 * Every edit shows at once (the hooks write the cache first). The three edits are popups,
 * one at a time (usePopupSwitch); each is mounted only while open, so a draft is
 * forgotten on close. Sign out: the gate sends a signed-out person to Sign in. Delete
 * account opens its confirm (DeleteAccountPopup), which signs out the same way afterwards.
 */
export function MyProfileScreen() {
  const theme = useTheme();
  const m = useMyProfileScreen();
  const popup = usePopupSwitch(m.popup);
  const { space } = theme;

  return (
    <Screen top={56} bottom={0}>
      <ScreenHeader kind="topbar" title={m.title} onBack={m.back} />
      <ScrollView
        style={{ flex: 1 }}
        contentContainerStyle={{ flexGrow: 1, paddingBottom: space[8] }}
        showsVerticalScrollIndicator={false}
        keyboardShouldPersistTaps="handled"
      >
        <View style={{ alignItems: 'center', marginTop: space[4] }}>
          <Avatar face={m.face} size="xl" />
          <LinkButton icon={icons.changeAvatar} label={m.changeAvatarLabel} onPress={m.openAvatar} />
          <Text variant="profileName" align="center" accessibilityRole="header" style={{ marginTop: space[1] }}>
            {m.name}
          </Text>
        </View>

        <SectionTitle text={m.sentenceLabel} />
        <EditCard text={m.sentence.text} onPress={m.openSentence} />

        <SectionTitle text={m.tagsLabel} />
        <ChipRow>
          {m.tags.map((t) => (
            <TagChip key={t.tag} tag={t.tag} tone="outline" onRemove={t.remove} />
          ))}
          {m.canAddTag ? <AddChip onPress={m.openAddTag} /> : null}
        </ChipRow>
        {m.error ? (
          <Text variant="caption" color="error" accessibilityRole="alert" style={{ marginTop: space[2] }}>
            {m.error}
          </Text>
        ) : null}

        <BlockedSection blocked={m.blocked} />

        {/* The foot rests at the bottom when everything fits (margin-top: auto in the frame). */}
        <View style={{ marginTop: 'auto', paddingTop: space[6] }}>
          <SettingRow label={m.signInMethod.label} caption={m.signInMethod.caption} />
          <SettingRow icon={icons.signOut} label={m.signOutLabel} onPress={m.signOut} />
          <SettingRow inset label={m.deleteAccountLabel} onPress={m.openDeleteAccount} />
        </View>
      </ScrollView>

      {popup.mounted === 'avatar' ? <AvatarPickerPopup visible={popup.visible} onClose={m.closePopup} /> : null}
      {popup.mounted === 'sentence' ? <EditSentencePopup visible={popup.visible} onClose={m.closePopup} /> : null}
      {popup.mounted === 'addTag' ? <ProfileAddTag visible={popup.visible} onClose={m.closePopup} /> : null}
      {popup.mounted === 'deleteAccount' ? <DeleteAccountPopup visible={popup.visible} onClose={m.closePopup} /> : null}
    </Screen>
  );
}

/** "What people can come to you for", "Your tags", "Blocked": body-strong, 24px above, 8px below. */
function SectionTitle({ text }: { text: string }) {
  const theme = useTheme();
  return (
    <Text variant="bodyStrong" style={{ marginTop: theme.space[6], marginBottom: theme.space[2] }}>
      {text}
    </Text>
  );
}

/**
 * The people I blocked (not drawn; frame 40 says "You can unblock from Your profile.").
 * Shown only when it has rows: a list that failed to load shows nothing here. Each row:
 * face, name, "Blocked Nov 20", and an outlined "Unblock" pill that spins while it works.
 * An unblocked person leaves the list at once; with nobody left, the section goes.
 */
function BlockedSection({ blocked }: { blocked: MyProfileModel['blocked'] }) {
  const theme = useTheme();
  if (blocked.rows.length === 0) return null;
  return (
    <View>
      <SectionTitle text={blocked.label} />
      {blocked.rows.map((row, i) => (
        <PersonRow
          key={row.id}
          first={i === 0}
          leading={<Avatar face={row.face} />}
          title={row.firstName}
          subtitle={row.subtitle}
          trailing={
            <Button
              label={row.unblockLabel}
              accessibilityLabel={row.accessibilityLabel}
              variant="outline"
              size="sm"
              loading={row.pending}
              onPress={row.unblock}
            />
          }
        />
      ))}
      {blocked.error ? (
        <Text variant="caption" color="error" accessibilityRole="alert" style={{ marginTop: theme.space[2] }}>
          {blocked.error}
        </Text>
      ) : null}
    </View>
  );
}

/** Add a tag (44): the colleague's popup with the profile's hook, mounted only while open. */
function ProfileAddTag({ visible, onClose }: { visible: boolean; onClose: () => void }) {
  const m = useProfileAddTag({ onClose });
  return <AddTagPopup visible={visible} m={m} onClose={onClose} />;
}
