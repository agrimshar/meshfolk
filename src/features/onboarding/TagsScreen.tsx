import { Platform, ScrollView, View } from 'react-native';

import {
  AddChip,
  Button,
  ChipRow,
  Figure,
  IconButton,
  icons,
  Screen,
  TagChip,
  Text,
  usePopupSwitch,
} from '@/components';
import { AddTagPopup } from '@/features/profile/popups/AddTagPopup';
import { useTheme } from '@/theme';

import { useOnboardingAddTag, useTagsStep } from './hooks';

/**
 * Onboarding step 3 (04-OnbTags). Route: app/(onboarding)/tags.tsx. Saving the profile row flips the gate to ready, which opens Meet.
 *
 * Back and "Step 3 of 3", the binoculars figure, the headline, the drafted tags as
 * removable chips with the Add chip, a caption, then "Looks right" pinned to the foot
 * (with the save error above it). The Add chip opens the Add a tag popup (frame 44).
 */
export function TagsScreen() {
  const theme = useTheme();
  const m = useTagsStep();
  const { mounted, visible } = usePopupSwitch(m.popup);

  return (
    <Screen top={56} bottom={40} padX={24} keyboard>
      <ScrollView
        style={{ flex: 1 }}
        contentContainerStyle={{ flexGrow: 1 }}
        keyboardShouldPersistTaps="handled"
        /* Web: see Screen (on-drag would blur the field on any scroll). */
        keyboardDismissMode={Platform.OS === 'web' ? 'none' : 'on-drag'}
        showsVerticalScrollIndicator={false}
      >
        <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
          <IconButton icon={icons.back} accessibilityLabel={m.backLabel} onPress={m.back} />
          <Text variant="label" color="onSurfaceVariant">
            {m.step}
          </Text>
        </View>
        <View style={{ marginTop: theme.space[4], alignItems: 'flex-start' }}>
          <Figure scene="binoculars" height={132} />
        </View>
        <Text variant="display" accessibilityRole="header" style={{ marginTop: theme.space[4] }}>
          {m.title}
        </Text>
        <View style={{ marginTop: theme.space[8] }}>
          <ChipRow>
            {m.tags.map((t) => (
              <TagChip key={t.tag} tag={t.tag} onRemove={t.remove} />
            ))}
            {m.canAddTag ? <AddChip onPress={m.openAddTag} /> : null}
          </ChipRow>
          <Text variant="caption" color="onSurfaceVariant" style={{ marginTop: theme.space[2] }}>
            {m.caption}
          </Text>
        </View>
      </ScrollView>
      <View style={{ marginTop: theme.space[4], gap: theme.space[3] }}>
        {m.error ? (
          <Text variant="caption" color="error" align="center" accessibilityRole="alert">
            {m.error}
          </Text>
        ) : null}
        <Button label={m.finishLabel} block disabled={!m.canFinish} loading={m.finishing} onPress={m.finish} />
      </View>
      {mounted === 'addTag' ? <OnboardingAddTag visible={visible} onClose={m.closePopup} /> : null}
    </Screen>
  );
}

/** Its own component, so the popup's typed text is forgotten each time the popup closes. */
function OnboardingAddTag({ visible, onClose }: { visible: boolean; onClose: () => void }) {
  const model = useOnboardingAddTag({ onClose });
  return <AddTagPopup visible={visible} m={model} onClose={onClose} />;
}
