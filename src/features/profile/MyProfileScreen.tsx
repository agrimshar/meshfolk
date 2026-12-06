import { View } from 'react-native';
import Animated, { useAnimatedScrollHandler, useSharedValue } from 'react-native-reanimated';

import {
  AddChip,
  Avatar,
  avatarSizes,
  ChipRow,
  EditCard,
  icons,
  LinkButton,
  PaperBand,
  Screen,
  ScreenHeader,
  SegmentedControl,
  SettingRow,
  TagChip,
  Text,
  useFrameInsets,
  usePopupSwitch,
} from '@/components';
import { useReplayTour } from '@/features/tour/hooks';
import { useTheme } from '@/theme';

import { useMyProfileScreen, useProfileAddTag } from './hooks';
import { AddTagPopup } from './popups/AddTagPopup';
import { AvatarPickerPopup } from './popups/AvatarPickerPopup';
import { DeleteAccountPopup } from './popups/DeleteAccountPopup';
import { EditSentencePopup } from './popups/EditSentencePopup';

/** Paper band (frame 2.5): the torn edge crosses the avatar at 69% of its height from its top. The ring is the page colour round the avatar. */
const RING = 5;
const TEAR_AT = 0.69;
/** Appearance segments: the icon before each label (frame 2.5). */
const appearanceIcons = {
  light: icons.appearanceLight,
  dark: icons.appearanceDark,
  system: icons.appearanceSystem,
} as const;

/**
 * Your profile (14-Tags, 62-TagsDark; popups 43 to 45). Route: app/profile.tsx, outside the
 * tabs (no tab bar).
 *
 * <Screen top 56, padX 16>: the torn PaperBand (first child, moves with the scroll), the top
 * bar ("Your profile", plain Back), then a scrolling column: avatar (xl) in a 5px ring of
 * the page colour, "Change avatar", the serif name, "What people can come to you
 * for" and the sentence card, "Your tags" with removable chips and the dashed Add (gone
 * at 12 tags), the error line of a failed removal, "Appearance" with the full width
 * Light / Dark / System control (an icon before each label), and at the foot, in this order
 * (fixes F4, F7; every row has the 24px icon column, so the labels line up): the sign-in method with its mark (the Google G, the Apple mark, or icons.signInEmail),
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
  const frame = useFrameInsets();
  const scrollY = useSharedValue(0);
  const onScroll = useAnimatedScrollHandler((e) => {
    scrollY.value = e.contentOffset.y;
  });
  const clipY = frame.top(56) + space[12];
  const tearY = clipY + space[4] + RING + avatarSizes.xl * TEAR_AT;
  const appearanceSegments = m.appearance.segments.map((s) => ({ ...s, icon: appearanceIcons[s.key] }));

  return (
    <Screen top={56} bottom={0}>
      <PaperBand tearY={tearY} clipY={clipY} scrollY={scrollY} />
      <ScreenHeader kind="topbar" title={m.title} onBack={m.back} />
      <Animated.ScrollView
        onScroll={onScroll}
        scrollEventThrottle={16}
        style={{ flex: 1 }}
        contentContainerStyle={{ flexGrow: 1, paddingBottom: space[8] }}
        showsVerticalScrollIndicator={false}
        keyboardShouldPersistTaps="handled"
      >
        <View style={{ alignItems: 'center', marginTop: space[4] }}>
          <View style={{ padding: RING, backgroundColor: theme.colors.surface, borderRadius: theme.radius.pill }}>
            <Avatar face={m.face} size="xl" />
          </View>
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

        <SectionTitle text={m.appearance.label} />
        <SegmentedControl
          kind="choice"
          accessibilityLabel={m.appearance.label}
          segments={appearanceSegments}
          value={m.appearance.value}
          onChange={m.appearance.select}
        />

        {/* The foot rests at the bottom when everything fits (margin-top: auto in the frame). */}
        <View style={{ marginTop: 'auto', paddingTop: space[6] }}>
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
      </Animated.ScrollView>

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

/** Add a tag (44): the colleague's popup with the profile's hook, mounted only while open. */
function ProfileAddTag({ visible, onClose }: { visible: boolean; onClose: () => void }) {
  const m = useProfileAddTag({ onClose });
  return <AddTagPopup visible={visible} m={m} onClose={onClose} />;
}
