import { View } from 'react-native';

import { Avatar, Button, Field, JoinedFaces, Popup, Text } from '@/components';
import { useTheme } from '@/theme';

import type { IntroduceModel, IntroNote } from '../usePick';

/**
 * "Introduce Agrim to Priya?" The two of them, what each will see, my note (drafted, to edit or to
 * send as it is), and the one filled button. With several people each note has its face and name.
 * "Add another" goes back to the list with everyone picked. The notes are not focused on open: the
 * keyboard would cover the button.
 */
export function IntroducePopup({ m }: { m: IntroduceModel }) {
  const theme = useTheme();
  const { space } = theme;
  const only = m.notes.length === 1 ? m.notes[0] : null;
  return (
    <Popup
      visible={m.open}
      onClose={m.close}
      title={m.title}
      // "Remove" goes away with its person: focus goes back to the start.
      focusKey={m.notes.map((n) => n.id).join()}
      header={
        only ? (
          <JoinedFaces
            first={{ face: m.requester.face, name: m.requester.firstName }}
            second={{ face: only.face, name: only.firstName }}
            seed={only.id}
            size="md"
            style={{ marginBottom: space[4] }}
          />
        ) : undefined
      }
      actions={
        <>
          <Button label={m.confirmLabel} block haptic disabled={!m.canConfirm} onPress={m.confirm} />
          {m.another ? <Button label={m.another.label} variant="tonal" block onPress={m.another.onPress} /> : null}
        </>
      }
    >
      <Text variant="body" color="onSurfaceVariant" style={{ marginTop: space[2] }}>
        {m.body}
      </Text>
      <View style={{ marginTop: space[5], marginBottom: space[6], gap: space[5] }}>
        {m.notes.map((n) => (
          <Note key={n.id} n={n} named={!only} maxLength={m.maxLength} />
        ))}
      </View>
    </Popup>
  );
}

function Note({ n, named, maxLength }: { n: IntroNote; named: boolean; maxLength: number }) {
  const { space } = useTheme();
  return (
    <View style={{ gap: space[2] }}>
      {named ? (
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: space[2] }}>
          <View
            // The field's own label names the person; the face and the name are for the eye.
            aria-hidden
            accessibilityElementsHidden
            importantForAccessibility="no-hide-descendants"
            style={{
              flex: 1,
              flexDirection: 'row',
              alignItems: 'center',
              gap: space[2],
            }}
          >
            <Avatar face={n.face} size="sm" />
            <Text variant="bodyStrong" style={{ flexShrink: 1 }}>
              {n.firstName}
            </Text>
          </View>
          {n.remove ? (
            <Button label="Remove" variant="text" size="sm" accessibilityLabel={n.remove.label} onPress={n.remove.onPress} />
          ) : null}
        </View>
      ) : null}
      <Field
        variant="draft"
        drafted={n.drafted}
        value={n.note}
        onChangeText={n.setNote}
        accessibilityLabel={n.fieldLabel}
        maxLength={maxLength}
        multiline
        rows={2}
        autoCapitalize="sentences"
      />
    </View>
  );
}
