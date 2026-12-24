import { useIsFocused } from 'expo-router';
import { useEffect, useRef } from 'react';
import { View } from 'react-native';

import { Avatar, Button, Field, heading, ScreenState, Text, type TextInputRef } from '@/components';
import { useTheme } from '@/theme';

import { pairCopy } from './pairModel';
import { Page } from './Page';
import { usePair, type PairLine, type PairParams } from './usePair';

/**
 * One line to each. What to leave out stands above the fields, before a word is written; the example
 * is their placeholder. A line that is missing or names the other person is said under its own field
 * when the person goes on, and that field gets the focus. So is what only the server sees in the
 * words: "Ask them both" comes back here with it.
 */
export function WriteStep(pair: PairParams) {
  const { space } = useTheme();
  const m = usePair(pair, 'write');
  const fields = useRef(new Map<string, TextInputRef>());
  const here = useIsFocused();
  const { refusedLine } = m;
  useEffect(() => {
    if (here && refusedLine) fields.current.get(refusedLine)?.focus();
  }, [here, refusedLine]);
  if (m.status !== 'ready') return <Waiting m={m} />;

  const next = () => {
    const { missing } = m.check();
    if (missing) fields.current.get(missing)?.focus();
  };
  return (
    <Page
      title={pairCopy.write}
      focusTitle={!refusedLine}
      backLabel={pairCopy.back}
      onBack={m.back}
      error={m.wordsError}
      foot={<Button label={pairCopy.check} block onPress={next} />}
    >
      <View style={{ marginHorizontal: space[2] }}>
        <Text variant="body" color="onSurfaceVariant" style={{ marginTop: space[3] }}>
          {pairCopy.hint}
        </Text>
        {m.lines.map((line) => (
          <View key={line.id} style={{ marginTop: space[6] }}>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: space[3], marginBottom: space[3] }}>
              <Avatar face={line.face} />
              <Text variant="sectionHead" {...heading(2)} style={{ flex: 1 }}>
                {pairCopy.to(line.firstName)}
              </Text>
            </View>
            <Field
              ref={(node) => {
                if (node) fields.current.set(line.id, node);
                else fields.current.delete(line.id);
              }}
              accessibilityLabel={pairCopy.fieldLabel(line.firstName)}
              placeholder={pairCopy.example}
              value={line.text}
              onChangeText={line.set}
              multiline
              rows={2}
              maxLength={m.maxLength}
              error={line.error}
            />
            {line.same ? <SameLine line={line} same={line.same} onDone={() => fields.current.get(line.id)?.focus()} /> : null}
          </View>
        ))}
      </View>
    </Page>
  );
}

/** Takes my other line over. It is gone then, so the focus goes to the field it filled. */
function SameLine({ line, same, onDone }: { line: PairLine; same: NonNullable<PairLine['same']>; onDone: () => void }) {
  const { space } = useTheme();
  return (
    <Button
      label={same.label}
      variant="text"
      size="sm"
      onPress={() => {
        same.onPress();
        onDone();
      }}
      style={{ alignSelf: 'flex-start', marginLeft: -space[2], marginTop: line.error ? space[2] : space[1] }}
    />
  );
}

/** Loading, failed, or one of the two is not somebody I met. */
export function Waiting({ m }: { m: ReturnType<typeof usePair> }) {
  return (
    <Page title={pairCopy.fallbackTitle} backLabel={pairCopy.back} onBack={m.back}>
      {m.status === 'loading' ? <ScreenState state="loading" shape="card" foot="none" /> : null}
      {m.status === 'error' ? <ScreenState state="error" message={m.error} onRetry={m.retry} foot="none" /> : null}
      {m.status === 'gone' ? <ScreenState state="unavailable" message={m.error} onBack={m.back} foot="none" /> : null}
    </Page>
  );
}
