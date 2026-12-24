import { useState } from 'react';
import { View } from 'react-native';

import { Button, ChipRow, Field, Text, useTitleFocus } from '@/components';
import { useTheme } from '@/theme';

import { PickChip } from './PickChip';
import { SentenceBubble } from './SentenceBubble';
import { StepHead } from './StepHead';
import { StepScreen } from './StepScreen';
import { useOnlyWhileDue, useSentenceStep } from './useSentenceStep';

/**
 * What people can come to you for (03-OnbBio). Route: app/(onboarding)/sentence.tsx.
 *
 * Tap first, type second: a few topics write the sentence in the person's own bubble, and the
 * words can be changed, typed or said (the mic hides where there is none). "Later" in the corner
 * leaves, and the line under it says where it waits; Continue with nothing chosen says what to do.
 */
export function SentenceScreen() {
  const theme = useTheme();
  const m = useSentenceStep();
  useOnlyWhileDue();
  const title = useTitleFocus();
  // Words from the mic arrive at the end: keep it in view until the person types again.
  const [heard, setHeard] = useState(false);
  if (m.speech.busy && !heard) setHeard(true);
  return (
    <StepScreen
      end
      follow={m.speech.busy ? 'listening' : heard ? 'heard' : null}
      error={m.error}
      foot={<Button block label={m.continueLabel} loading={m.speech.busy} onPress={m.next} />}
    >
      <StepHead steps={m.steps} end={<Button variant="text" size="sm" label={m.laterLabel} onPress={m.later} />} />
      <Text variant="caption" color="onSurfaceVariant" align="right">
        {m.waits}
      </Text>
      <Text variant="display" accessibilityRole="header" style={{ marginTop: theme.space[4] }} {...title}>
        {m.title}
      </Text>
      <View role="group" aria-label={m.chipsLabel} style={{ marginTop: theme.space[4] }}>
        <ChipRow>
          {m.topics.map((t) => (
            <PickChip key={t.tag} label={t.label} picked={t.picked} onToggle={t.toggle} />
          ))}
        </ChipRow>
      </View>
      <View style={{ marginTop: theme.space[6] }}>
        <SentenceBubble face={m.face}>
          <Field
            multiline
            rows={3}
            value={m.value}
            onChangeText={(text) => {
              setHeard(false);
              m.setValue(text);
            }}
            accessibilityLabel={m.fieldLabel}
            placeholder={m.placeholder}
            hint={m.hint}
            maxLength={m.maxLength}
            autoCapitalize="sentences"
            speech={m.speech}
          />
        </SentenceBubble>
      </View>
    </StepScreen>
  );
}
