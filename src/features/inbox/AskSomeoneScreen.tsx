import { useLocalSearchParams } from 'expo-router';
import { View } from 'react-native';

import { Button, EmptyState, Screen, ScreenHeader, ScreenState, Text, usePopupSwitch } from '@/components';
import { AskPopup } from '@/features/network/popups/AskPopup';
import { isRouteId } from '@/lib/routes';
import { useTheme } from '@/theme';

import { PeoplePicker } from './PeoplePicker';
import { useSomeone } from './useSomeone';

/**
 * "Who else could help?" Route: app/ask.tsx, over the tabs. After an ask that closed (?from=<ask>)
 * its words come along and the person I asked is left out; from the empty Inbox it starts without
 * words. Those who may be able to help stand first. One tap opens the Ask popup. When nobody can be
 * asked right now, "Keep looking" stands under them, so an ask never ends here.
 */
export function AskSomeoneScreen() {
  const { from, words } = useLocalSearchParams<{ from?: string; words?: string }>();
  const { space } = useTheme();
  const m = useSomeone({ from: isRouteId(from) ? from : undefined, kept: words === 'kept' });
  const popup = usePopupSwitch(m.target, (t) => t.mutual.id);
  const myWords = m.words ? (
    <Text
      variant="body"
      color="onSurfaceVariant"
      numberOfLines={3}
      accessibilityLabel={`${m.copy.words}. ${m.words}`}
      style={{ marginTop: space[3], marginHorizontal: space[2] }}
    >
      {m.words}
    </Text>
  ) : null;
  return (
    <Screen top={56} padX={16} keyboard>
      <ScreenHeader kind="back-title" title={m.title} titleVariant="screenTitle" backLabel={m.copy.back} onBack={m.back} />
      {m.status === 'ready' ? null : myWords}
      {m.status === 'loading' ? <ScreenState state="loading" foot="none" /> : null}
      {m.status === 'error' ? <ScreenState state="error" message={m.error} onRetry={m.retry} foot="none" /> : null}
      {m.status === 'empty' ? (
        <EmptyState
          scene="alone"
          title={m.copy.empty.title}
          body={m.copy.empty.body}
          primaryAction={{ label: m.copy.empty.action, onPress: m.meet }}
          bottomPadding={space[14]}
        />
      ) : null}
      {m.status === 'ready' ? (
        <PeoplePicker
          lead={myWords}
          sections={m.sections}
          query={m.query}
          setQuery={m.setQuery}
          placeholder={m.copy.placeholder}
          placeholderShort={m.copy.placeholderShort}
          searchLabel={m.copy.searchLabel}
          noMatch={m.noMatch}
          found={m.found}
          footer={
            <View style={{ gap: space[4], marginTop: space[4] }}>
              {m.privateLine ? (
                <Text variant="bodySmall" color="onSurfaceVariant">
                  {m.privateLine}
                </Text>
              ) : null}
              {m.wayOn ? (
                <>
                  <Text variant="body">{m.wayOn.line}</Text>
                  <Button label={m.wayOn.label} loading={m.wayOn.pending} onPress={m.wayOn.onPress} style={{ alignSelf: 'flex-start' }} />
                </>
              ) : null}
            </View>
          }
          onPick={m.pick}
        />
      ) : null}
      {popup.mounted ? <AskPopup key={popup.mounted.mutual.id} visible={popup.visible} target={popup.mounted} onClose={m.close} /> : null}
    </Screen>
  );
}
