import { View } from 'react-native';

import { AddChip, Avatar, Button, ButtonRow, Card, ChipRow, StatusText, TagChip, Text, useChipFocus, usePopupSwitch, useTitleFocus } from '@/components';
import { AddTagPopup } from '@/features/profile/popups/AddTagPopup';
import { useFontScale, useTheme } from '@/theme';

import { StepHead } from './StepHead';
import { StepScreen } from './StepScreen';
import { useOnlyWhileDue } from './useSentenceStep';
import { useOnboardingAddTag, useTagsStep } from './useTagsStep';

/**
 * How people will find you (04-OnbTags). Route: app/(onboarding)/tags.tsx.
 *
 * The person as others will see them: face, name, sentence, tags. A tag leaves with one tap, more
 * wait under them for one tap, and Add opens the popup of frame 44 to type one. Once, for a
 * sentence in the person's own words, the question about AI; both answers are as good. A chip that
 * goes is said, and leaves the keyboard's focus on the next one.
 */
export function TagsScreen() {
  const theme = useTheme();
  // A long name needs the whole width then.
  const large = useFontScale() >= theme.layout.largeText;
  const m = useTagsStep();
  useOnlyWhileDue();
  const { ref: chips, next: focusNext } = useChipFocus();
  const title = useTitleFocus();
  const { mounted, visible } = usePopupSwitch(m.popup);
  return (
    <StepScreen error={m.error} foot={<Button block label={m.finishLabel} loading={m.finishing} onPress={m.finish} />}>
      <StepHead back={{ label: m.backLabel, onPress: m.back }} steps={m.steps} />
      <Text variant="display" accessibilityRole="header" style={{ marginTop: theme.space[4] }} {...title}>
        {m.title}
      </Text>
      <View style={[{ marginTop: theme.space[6], gap: theme.space[3] }, large ? null : { flexDirection: 'row', alignItems: 'center' }]}>
        <Avatar face={m.face} size="chain" />
        <Text variant="popupTitle" style={large ? null : { flex: 1 }}>
          {m.name}
        </Text>
      </View>
      <Text variant="body" style={{ marginTop: theme.space[3] }}>
        {m.sentence}
      </Text>
      <View ref={chips}>
        <ChipRow style={{ marginTop: theme.space[4] }}>
          {m.tags.map((t, i) => (
            <TagChip
              key={t.tag}
              tag={t.tag}
              onRemove={() => {
                focusNext(i);
                t.remove();
              }}
            />
          ))}
          {m.openAddTag ? <AddChip onPress={m.openAddTag} /> : null}
        </ChipRow>
        <StatusText spokenOnly>{m.said}</StatusText>
        <StatusText style={{ marginTop: theme.space[3] }}>{m.aiNote}</StatusText>
        {m.more.length > 0 ? (
          <View role="group" aria-label={m.moreLabel} style={{ marginTop: theme.space[6] }}>
            <Text variant="caption" color="onSurfaceVariant" style={{ marginBottom: theme.space[2] }}>
              {m.moreLabel}
            </Text>
            <ChipRow>
              {m.more.map((t, i) => (
                <TagChip
                  key={t.tag}
                  tag={t.tag}
                  tone="outline"
                  onPress={() => {
                    // After it: the tags with this one, Add, and the chips before it here.
                    focusNext(m.tags.length + 2 + i);
                    t.add();
                  }}
                />
              ))}
            </ChipRow>
          </View>
        ) : null}
      </View>
      {m.ai ? (
        <Card style={{ marginTop: theme.space[6], padding: theme.space[4] }}>
          <Text variant="bodyStrong">{m.ai.title}</Text>
          <Text variant="bodySmall" color="onSurfaceVariant" style={{ marginTop: theme.space[1] }}>
            {m.ai.question}
          </Text>
          <ButtonRow style={{ marginTop: theme.space[3] }}>
            <Button size="sm" variant="text" block style={{ flex: 1 }} label={m.ai.no.label} loading={m.ai.no.pending} onPress={m.ai.no.onPress} />
            <Button size="sm" variant="tonal" block style={{ flex: 1 }} label={m.ai.yes.label} loading={m.ai.yes.pending} onPress={m.ai.yes.onPress} />
          </ButtonRow>
        </Card>
      ) : null}
      {mounted === 'addTag' ? <OnboardingAddTag visible={visible} onClose={m.closePopup} /> : null}
    </StepScreen>
  );
}

/** Its own component, so the popup's typed text is forgotten each time the popup closes. */
function OnboardingAddTag({ visible, onClose }: { visible: boolean; onClose: () => void }) {
  const model = useOnboardingAddTag({ onClose });
  return <AddTagPopup visible={visible} m={model} onClose={onClose} />;
}
