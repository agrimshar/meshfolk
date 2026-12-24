import { View } from 'react-native';

import {
  AddChip,
  Avatar,
  avatarSizes,
  ChipRow,
  EditCard,
  heading,
  icons,
  LinkButton,
  ListRow,
  ListSection,
  Screen,
  ScreenHeader,
  StatusText,
  TagChip,
  Text,
  useChipFocus,
  useFrameInsets,
  usePopupSwitch,
} from '@/components';
import { useTheme } from '@/theme';

import { ProfileScroll } from '../ProfileScroll';
import { AddTagPopup } from '../popups/AddTagPopup';
import { AvatarPickerPopup } from '../popups/AvatarPickerPopup';
import { EditSentencePopup } from '../popups/EditSentencePopup';

import { useMyProfileScreen, useProfileAddTag } from './hooks';

/** Paper band (frame 2.5): the torn edge crosses the avatar at 69% of its height from its top. The ring is the page colour round the avatar. */
const RING = 5;
const TEAR_AT = 0.69;

/**
 * Your profile (14-Tags, 62-TagsDark; popups 43 to 45). Route: app/profile.tsx, outside the
 * tabs (no tab bar). It is about you and nothing else: what people see, and one row to Settings.
 *
 * <Screen top 56, padX 16> holding one <ProfileScroll>: the torn PaperBand, the top bar
 * ("Your profile", plain Back) and the column move together, nothing stays at the top. The column:
 * avatar (xl) in a 5px ring of the page colour, "Change avatar", the serif name 12px under it (so
 * the name never lies on the button's target), "What people can come to you for" and the sentence
 * card, "Your tags" with removable chips and the dashed Add (gone at 12 tags), the line of a failed
 * removal, and at the foot the Settings row. A chip that goes is said, and leaves the keyboard's
 * focus on the next one. When it all fits the foot rests at the bottom; on a
 * small phone everything scrolls.
 *
 * Every edit shows at once (the hooks write the cache first). The three edits are popups,
 * one at a time (usePopupSwitch); each is mounted only while open, so a draft is forgotten on close.
 */
export function MyProfileScreen() {
  const theme = useTheme();
  const m = useMyProfileScreen();
  const popup = usePopupSwitch(m.popup);
  const { space } = theme;
  const { ref: chips, next: focusNext } = useChipFocus();
  const frame = useFrameInsets();
  // The top bar is 48 tall; the avatar's ring starts 16 under it.
  const tearY = frame.top(56) + space[12] + space[4] + RING + avatarSizes.xl * TEAR_AT;

  return (
    <Screen top={56} bottom={0}>
      <ProfileScroll
        tearY={tearY}
        header={<ScreenHeader kind="topbar" title={m.title} onBack={m.back} />}
        contentContainerStyle={{ flexGrow: 1, paddingBottom: space[8] }}
      >
        <View style={{ alignItems: 'center', marginTop: space[4] }}>
          <View style={{ padding: RING, backgroundColor: theme.colors.surface, borderRadius: theme.radius.pill }}>
            <Avatar face={m.face} size="xl" />
          </View>
          <LinkButton icon={icons.changeAvatar} label={m.changeAvatarLabel} onPress={m.openAvatar} />
          <Text variant="profileName" align="center" {...heading(2)} style={{ marginTop: space[3] }}>
            {m.name}
          </Text>
        </View>

        <SectionTitle text={m.sentenceLabel} />
        <EditCard text={m.sentence.text} onPress={m.openSentence} />

        <SectionTitle text={m.tagsLabel} />
        <View ref={chips}>
          <ChipRow>
            {m.tags.map((t, i) => (
              <TagChip
                key={t.tag}
                tag={t.tag}
                tone="outline"
                onRemove={() => {
                  focusNext(i);
                  t.remove();
                }}
              />
            ))}
            {m.canAddTag ? <AddChip onPress={m.openAddTag} /> : null}
          </ChipRow>
          <StatusText spokenOnly>{m.said}</StatusText>
        </View>
        <StatusText tone="danger" style={{ marginTop: space[2] }}>
          {m.error}
        </StatusText>

        {/* The foot rests at the bottom when everything fits (margin-top: auto in the frame). */}
        <View style={{ marginTop: 'auto', paddingTop: space[8] }}>
          <ListSection>
            <ListRow icon={icons.settings} label={m.settings.label} sub={m.settings.caption} chevron onPress={m.settings.open} />
          </ListSection>
        </View>
      </ProfileScroll>

      {popup.mounted === 'avatar' ? <AvatarPickerPopup visible={popup.visible} onClose={m.closePopup} /> : null}
      {popup.mounted === 'sentence' ? <EditSentencePopup visible={popup.visible} onClose={m.closePopup} /> : null}
      {popup.mounted === 'addTag' ? <ProfileAddTag visible={popup.visible} onClose={m.closePopup} /> : null}
    </Screen>
  );
}

/** "What people can come to you for", "Your tags": as "Come to Sam for" on somebody's page. */
function SectionTitle({ text }: { text: string }) {
  const { space } = useTheme();
  return (
    <Text variant="sectionHead" {...heading(2)} style={{ marginTop: space[8], marginBottom: space[2] }}>
      {text}
    </Text>
  );
}

/** Add a tag (44): the shared popup with the profile's hook, mounted only while open. */
function ProfileAddTag({ visible, onClose }: { visible: boolean; onClose: () => void }) {
  const m = useProfileAddTag({ onClose });
  return <AddTagPopup visible={visible} m={m} onClose={onClose} />;
}
