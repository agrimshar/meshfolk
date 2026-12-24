import { useEffect } from 'react';
import { View } from 'react-native';

import { Button, Field, Icon, icons, StatusText, SuggestionChip, Text, Touchable } from '@/components';
import { useTheme } from '@/theme';

import { useFirstNote } from './hooks';

/**
 * The first line about somebody I met a moment ago, on the Connected popup. The two of us still
 * stand face to face, so it is one closed line, "Where did you meet?" with "Only you see this", and
 * it never opens, asks or takes focus by itself.
 *
 * A tap opens one short field with Save and Cancel under it, small enough that the popup's own
 * button stays in view above the keyboard. Return saves too, and so does whatever else ends the
 * writing: "Say hello", X, Back, the app left. Only Cancel throws the words away.
 *
 * For a few hours after, the same place is offered for the next person as a chip: one tap keeps it.
 * The chip does not name the place, and once a line is kept only "Saved" shows, because the other
 * person is looking at this screen.
 *
 * Nothing at all when I have written about them before. Works offline.
 */
export type FirstNoteProps = {
  contactId: string;
  /** Their first name. */
  name: string;
  /** The line is kept. */
  onDone?: () => void;
  /** The field opened or closed: a small popup can put its picture away meanwhile. */
  onOpenChange?: (open: boolean) => void;
};

export function FirstNote({ contactId, name, onDone, onOpenChange }: FirstNoteProps) {
  const { radius, space } = useTheme();
  const m = useFirstNote(contactId, onDone);

  useEffect(() => {
    onOpenChange?.(m.open && m.state !== 'saved');
    // Only when it changes, whatever the caller passes.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [m.open, m.state]);

  if (m.state === 'hidden') return null;
  if (m.state === 'saved') return <StatusText tone="positive">{m.copy.saved}</StatusText>;

  return (
    <View style={{ gap: space[2] }}>
      {m.open ? (
        <>
          <Field
            variant="line"
            autoFocus
            value={m.text}
            onChangeText={m.setText}
            maxLength={m.maxLength}
            placeholder={m.copy.placeholder}
            accessibilityLabel={`${m.copy.prompt} Your private line about ${name}`}
            returnKeyType="done"
            onSubmitEditing={m.save}
          />
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space[2] }}>
            <Button label={m.copy.save} accessibilityLabel="Save your private line" variant="tonal" size="sm" loading={m.state === 'saving'} disabled={!m.canSave} onPress={m.save} />
            <Button label={m.copy.cancel} variant="text" size="sm" disabled={m.state === 'saving'} onPress={m.cancel} />
          </View>
        </>
      ) : (
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', columnGap: space[2] }}>
          <Touchable
            onPress={m.start}
            feedback="quiet"
            accessibilityLabel={`${m.copy.prompt} ${m.copy.privacy}`}
            accessibilityHint="Writes a private line"
            style={{ flexGrow: 1, maxWidth: '100%', paddingVertical: space[1], borderRadius: radius.sm }}
          >
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: space[1.5] }}>
              <Text variant="label" style={{ flexShrink: 1 }}>
                {m.copy.prompt}
              </Text>
              <Icon icon={icons.edit} size="sm" color="onSurfaceVariant" />
            </View>
            <Text variant="caption" color="onSurfaceVariant">
              {m.copy.privacy}
            </Text>
          </Touchable>
          {m.samePlace ? <SuggestionChip label={m.copy.samePlace} onPress={m.samePlace} /> : null}
        </View>
      )}
      <StatusText tone="danger">{m.error}</StatusText>
    </View>
  );
}
