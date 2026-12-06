import { ScrollView, View } from 'react-native';

import {
  AddChip,
  Avatar,
  ChipRow,
  EditCard,
  Icon,
  icons,
  LinkButton,
  Screen,
  ScreenHeader,
  SegmentedControl,
  SettingRow,
  TagChip,
  Text,
  usePopupSwitch,
} from '@/components';
import { useReplayTour } from '@/features/tour/hooks';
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
 * at 12 tags), the error line of a failed removal, and at the foot, in this order (fixes F4,
 * F7; every row has the 24px icon column, so the labels line up): Appearance (System, Light,
 * Dark), the sign-in method with its mark (the Google G, the Apple mark, or icons.signInEmail),
 * Blocked (icons.block, the count "2", a chevron; opens the Blocked screen; no row at 0),
 * Replay tour (icons.replayTour: the guided tour from step 1), Sign out, Delete account (icons.deleteAccount, `error`), 32px above the bottom. When it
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
  const replayTour = useReplayTour();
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

        {/* The foot rests at the bottom when everything fits (margin-top: auto in the frame). */}
        <View style={{ marginTop: 'auto', paddingTop: space[6] }}>
          <AppearanceRow appearance={m.appearance} />
          <SettingRow
            label={m.signInMethod.label}
            caption={m.signInMethod.caption}
            {...(m.signInMethod.mark === 'email' ? { icon: icons.signInEmail } : { glyph: m.signInMethod.mark })}
          />
          {m.blocked.count ? (
            <SettingRow icon={icons.block} label={m.blocked.label} value={m.blocked.count} chevron onPress={m.blocked.open} />
          ) : null}
          <SettingRow icon={icons.replayTour} label={replayTour.label} onPress={replayTour.replay} />
          <SettingRow icon={icons.signOut} label={m.signOutLabel} onPress={m.signOut} />
          <SettingRow icon={icons.deleteAccount} danger label={m.deleteAccountLabel} onPress={m.openDeleteAccount} />
        </View>
      </ScrollView>

      {popup.mounted === 'avatar' ? <AvatarPickerPopup visible={popup.visible} onClose={m.closePopup} /> : null}
      {popup.mounted === 'sentence' ? <EditSentencePopup visible={popup.visible} onClose={m.closePopup} /> : null}
      {popup.mounted === 'addTag' ? <ProfileAddTag visible={popup.visible} onClose={m.closePopup} /> : null}
      {popup.mounted === 'deleteAccount' ? <DeleteAccountPopup visible={popup.visible} onClose={m.closePopup} /> : null}
    </Screen>
  );
}

/** "What people can come to you for", "Your tags": body-strong, 24px above, 8px below. */
function SectionTitle({ text }: { text: string }) {
  const theme = useTheme();
  return (
    <Text variant="bodyStrong" style={{ marginTop: theme.space[6], marginBottom: theme.space[2] }}>
      {text}
    </Text>
  );
}

/**
 * Appearance (not drawn; handoff F1): the first row of the foot, above the sign-in method.
 * The SettingRow look (1px `outline` top border, 12px vertical padding, 12px gap, 24px
 * icon, body text), then System / Light / Dark under the label, lined up with it. A tap
 * changes the theme at once, with no confirm. The label row is hidden from screen
 * readers: the control carries the same name.
 */
function AppearanceRow({ appearance }: { appearance: MyProfileModel['appearance'] }) {
  const theme = useTheme();
  return (
    <View
      style={{
        paddingVertical: theme.space[3],
        gap: theme.space[2],
        borderTopWidth: 1,
        borderTopColor: theme.colors.outline,
      }}
    >
      <View aria-hidden style={{ flexDirection: 'row', alignItems: 'center', gap: theme.space[3] }}>
        <Icon icon={icons.appearance} />
        <Text variant="body">{appearance.label}</Text>
      </View>
      <View style={{ marginLeft: theme.icon.size.md + theme.space[3] }}>
        <SegmentedControl
          kind="choice"
          accessibilityLabel={appearance.label}
          segments={appearance.segments}
          value={appearance.value}
          onChange={appearance.select}
        />
      </View>
    </View>
  );
}

/** Add a tag (44): the colleague's popup with the profile's hook, mounted only while open. */
function ProfileAddTag({ visible, onClose }: { visible: boolean; onClose: () => void }) {
  const m = useProfileAddTag({ onClose });
  return <AddTagPopup visible={visible} m={m} onClose={onClose} />;
}
