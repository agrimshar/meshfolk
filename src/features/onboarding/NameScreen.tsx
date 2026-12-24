import { useRef } from 'react';
import { View } from 'react-native';

import { Button, CheckRow, Field, StatusText, Text, useTitleFocus, type TextInputRef } from '@/components';
import { useTheme } from '@/theme';

import { MonsterPick } from './MonsterPick';
import { StepHead } from './StepHead';
import { StepScreen } from './StepScreen';
import { useNameStep } from './useNameStep';

/**
 * The name (02-OnbName). Route: app/(onboarding)/name.tsx.
 *
 * The monster a new person gets, the question, one field, Continue. For someone who scanned a code
 * this is all there is before "Connect": no steps are counted, one line says what comes next, and
 * the keyboard is up at once (the group around the field says the question to a screen reader).
 * There is no Back: the account exists. "Use another account" in the corner leaves it, and takes
 * the scanned code and the name along. Continue is never a dead button: it says what is missing and
 * goes there.
 */
export function NameScreen() {
  const theme = useTheme();
  const m = useNameStep();
  const title = useTitleFocus(undefined, !m.startInField);
  const field = useRef<TextInputRef>(null);
  const next = () => {
    if (!m.next()) field.current?.focus();
  };
  return (
    <StepScreen end error={m.error} foot={<Button block label={m.continueLabel} loading={m.saving} onPress={next} />}>
      <StepHead
        steps={m.steps}
        end={<Button variant="text" size="sm" label={m.anotherLabel} disabled={m.saving} onPress={m.another} />}
      />
      <View style={{ flexGrow: 1, justifyContent: 'center', paddingVertical: theme.space[2] }}>
        <MonsterPick face={m.face} label={m.faceLabel} spoken={m.faceSpoken} onNext={m.nextFace} />
      </View>
      <Text variant="display" accessibilityRole="header" {...title}>
        {m.title}
      </Text>
      {m.lead ? (
        <Text variant="body" color="onSurfaceVariant" style={{ marginTop: theme.space[2] }}>
          {m.lead}
        </Text>
      ) : null}
      <View role="group" aria-label={m.title} style={{ marginTop: theme.space[6] }}>
        <Field
          ref={field}
          autoFocus={m.startInField}
          value={m.value}
          onChangeText={m.setValue}
          accessibilityLabel={m.fieldLabel}
          placeholder={m.fieldLabel}
          hint={m.hint}
          error={m.fieldError}
          maxLength={m.maxLength}
          autoCapitalize="words"
          autoCorrect={false}
          autoComplete="given-name"
          textContentType="givenName"
          returnKeyType="next"
          submitBehavior="submit"
          onSubmitEditing={next}
        />
      </View>
      {m.adult ? (
        <View style={{ marginTop: theme.space[2] }}>
          <CheckRow label={m.adult.label} checked={m.adult.checked} onToggle={m.adult.toggle} />
          <StatusText tone="danger">{m.adult.error}</StatusText>
        </View>
      ) : null}
    </StepScreen>
  );
}
