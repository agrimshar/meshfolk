import { useState } from 'react';
import { View } from 'react-native';

import { Avatar, Button, ConfirmPopup, EmptyState, heading, ScreenState, Text, usePopupSwitch } from '@/components';
import { RequestPopup } from '@/features/inbox/popups/RequestPopup';
import { wordsVariant } from '@/features/introduce/offerModel';
import { Page } from '@/features/introduce/Page';
import { useFontScale, useTheme } from '@/theme';

import { AskButton } from './AskButton';
import { useKeptAsks, type AskTarget } from './hooks';
import type { KeptAskVM, KeptFindVM } from './keptModel';
import { AskPopup } from './popups/AskPopup';
import { WriteDownPopup } from './popups/WriteDownPopup';

/**
 * "Still looking for": the asks I keep. Route: app/asks.tsx, over the tabs, from the search bar, a next
 * step or the toast after "Keep looking". For me alone: my own words large on the paper, until when, who may be able to
 * help by now with the way to ask them, and "Stop looking". Empty, a place to write the first one down.
 */
export function KeptAsksScreen() {
  const { space } = useTheme();
  const m = useKeptAsks();
  const [writing, setWriting] = useState(false);
  const [ask, setAsk] = useState<{ open: boolean; target: AskTarget | null }>({ open: false, target: null });
  const [requestId, setRequestId] = useState<string | null>(null);
  const request = usePopupSwitch(requestId);
  const { copy, stop } = m;
  // One size for all of them: that of the longest.
  const words = wordsVariant(m.rows.reduce((longest, row) => (row.words.length > longest.length ? row.words : longest), ''));
  const firstFind = m.rows.find((row) => row.found.length > 0)?.id;
  return (
    <Page
      title={copy.title}
      backLabel={copy.back}
      onBack={m.back}
    >
      {m.status === 'loading' ? <ScreenState state="loading" shape="words" foot="none" /> : null}
      {m.status === 'error' ? <ScreenState state="error" message={m.error} onRetry={m.retry} foot="none" /> : null}
      {m.status === 'empty' ? (
        <EmptyState
          scene="binoculars"
          title={copy.empty.title}
          body={copy.empty.body}
          primaryAction={{ label: copy.empty.write, onPress: () => setWriting(true) }}
          bottomPadding={space[14]}
        />
      ) : null}
      {m.rows.map((row, index) => (
        <KeptAsk
          key={row.id}
          row={row}
          first={index === 0}
          words={words}
          filled={row.id === firstFind}
          stopLabel={copy.stop}
          onStop={() => stop.ask(row.id)}
          onAsk={(target) => setAsk({ open: true, target })}
          onAsked={setRequestId}
        />
      ))}
      {m.status !== 'ready' ? null : m.full ? (
        <Text variant="bodySmall" color="onSurfaceVariant" style={{ marginHorizontal: space[2], marginTop: space[8] }}>
          {copy.full}
        </Text>
      ) : (
        <Button
          label={copy.another}
          variant="tonal"
          onPress={() => setWriting(true)}
          style={{ alignSelf: 'flex-start', marginHorizontal: space[2], marginTop: space[8] }}
        />
      )}
      <ConfirmPopup
        visible={stop.visible}
        onClose={stop.close}
        title={copy.confirm.title}
        body={copy.confirm.body}
        confirmLabel={copy.confirm.confirm}
        cancelLabel={copy.confirm.cancel}
        onConfirm={stop.confirm}
        loading={stop.pending}
        error={stop.error}
      />
      <WriteDownPopup visible={writing} onClose={() => setWriting(false)} />
      <AskPopup visible={ask.open} target={ask.target} onClose={() => setAsk((a) => ({ ...a, open: false }))} />
      {request.mounted ? (
        <RequestPopup key={request.mounted} visible={request.visible} requestId={request.mounted} onClose={() => setRequestId(null)} />
      ) : null}
    </Page>
  );
}

type Asking = { onAsk: (target: AskTarget) => void; onAsked: (requestId: string) => void };

function KeptAsk({
  row,
  first,
  words,
  filled,
  stopLabel,
  onStop,
  ...asking
}: {
  row: KeptAskVM;
  first: boolean;
  words: ReturnType<typeof wordsVariant>;
  /** The one filled button of the screen stands here. */
  filled: boolean;
  stopLabel: string;
  onStop: () => void;
} & Asking) {
  const { colors, space, stroke } = useTheme();
  return (
    <View
      style={{
        marginHorizontal: space[2],
        marginTop: space[4],
        paddingTop: first ? 0 : space[6],
        borderTopWidth: first ? 0 : stroke.hairline,
        borderTopColor: colors.outline,
      }}
    >
      <Text variant={words} {...heading(2)}>
        {row.words}
      </Text>
      <Text variant="bodySmall" color="onSurfaceVariant" style={{ marginTop: space[2] }}>
        {row.until}
      </Text>
      {row.found.map((find, index) => (
        <Find key={find.id} find={find} quiet={!filled || index > 0} {...asking} />
      ))}
      <Button
        label={stopLabel}
        variant="text"
        size="sm"
        accessibilityLabel={`${stopLabel}: ${row.words}`}
        onPress={onStop}
        style={{ marginLeft: -space[4], marginTop: space[1] }}
      />
    </View>
  );
}

/** "Sam may be able to help", and the way to ask with these words. */
function Find({ find, quiet, onAsk, onAsked }: { find: KeptFindVM; quiet: boolean } & Asking) {
  const { layout, space } = useTheme();
  const large = useFontScale() >= layout.largeText;
  return (
    <View style={{ flexDirection: large ? 'column' : 'row', gap: space[3], marginTop: space[4] }}>
      <Avatar face={find.face} />
      <View style={{ flex: large ? undefined : 1, minWidth: 0, gap: space[2] }}>
        <Text variant="bodyStrong">{find.line}</Text>
        <AskButton mutual={find} quiet={quiet} onAsk={() => onAsk(find.askTarget)} onAsked={onAsked} />
      </View>
    </View>
  );
}
