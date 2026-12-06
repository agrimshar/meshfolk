import { useEffect } from 'react';
import { Keyboard, View } from 'react-native';
import Animated, { useAnimatedStyle, useReducedMotion, useSharedValue, withTiming } from 'react-native-reanimated';

import {
  Avatar,
  Button,
  Card,
  ChipRow,
  EmptyState,
  IconCaption,
  icons,
  PersonRow,
  SectionLabel,
  TabScrollView,
  TagChip,
  Text,
} from '@/components';
import { useTheme } from '@/theme';

import type { AskTarget, NetworkSearchModel } from './hooks';
import { DelayedSpinner, ErrorState } from './states';

/** SearchDirect.html: the results card sits 20px under the chips (no token for 20). */
const CARD_TOP = 20;
/** The refining state: matched chips dim to this while AI may still add tags. */
const REFINING_OPACITY = 0.5;

/**
 * Search results, in place of the bloom (10-SearchDirect, 19-SearchIntro, 53-SearchDirectDark).
 *
 * Under the search bar: the matched tags as chips, then one card with "Through your
 * connections" (mutual's name, "1 person can help", a filled "Ask Sam" pill) and "Already
 * connected" (name, tags, an outlined "Message" pill), then the private caption. It all
 * scrolls between the search bar and the bottom of the screen, under the tab bar.
 *
 * Only what the hook gives is drawn: a second-hop person is the count line, never a name,
 * face or tag.
 */
export function SearchResults({ search, onAsk }: { search: NetworkSearchModel; onAsk: (target: AskTarget) => void }) {
  const theme = useTheme();
  const { through, direct, copy } = search;
  const hasRows = through.length > 0 || direct.length > 0;

  const chips =
    search.chips.length > 0 ? <MatchedChips chips={search.chips} refining={search.refining} /> : null;

  if (search.status === 'error') {
    return (
      <>
        {chips}
        <ErrorState text={search.error ?? ''} onRetry={search.retry} />
      </>
    );
  }

  if (search.noResults) {
    return (
      <>
        {chips}
        <EmptyState title={search.noResults.title} body={search.noResults.body} />
      </>
    );
  }

  return (
    <TabScrollView keyboardDismissMode="on-drag" automaticallyAdjustKeyboardInsets>
      {chips}
      {hasRows ? (
        <>
          <Card padding="search" style={{ marginTop: CARD_TOP }}>
            {through.length > 0 ? (
              <>
                <SectionLabel text={copy.throughLabel} spacing="cardFirst" />
                {through.map((row, index) => (
                  <PersonRow
                    key={row.key}
                    first={index === 0}
                    leading={<Avatar face={row.mutual.face} />}
                    title={row.title}
                    subtitle={row.subtitle}
                    // Never wraps at 390 (decision 24); on a narrower phone the count wraps rather than lose "can help".
                    subtitleOneLine={false}
                    accessibilityLabel={row.accessibilityLabel}
                    trailing={
                      <Button
                        label={row.askLabel}
                        size="sm"
                        haptic
                        onPress={() => {
                          Keyboard.dismiss();
                          onAsk(row.askTarget);
                        }}
                      />
                    }
                  />
                ))}
              </>
            ) : null}
            {direct.length > 0 ? (
              <>
                <SectionLabel text={copy.directLabel} spacing={through.length > 0 ? 'card' : 'cardFirst'} />
                {direct.map((row, index) => (
                  <PersonRow
                    key={row.id}
                    first={index === 0}
                    leading={<Avatar face={row.face} weakTie={row.weakTie} />}
                    title={row.firstName}
                    subtitle={row.subtitle}
                    accessibilityLabel={row.accessibilityLabel}
                    // The face and name open the person; the Message pill is its own button.
                    onPressMain={() => {
                      Keyboard.dismiss();
                      search.openPerson(row.href);
                    }}
                    trailing={
                      <Button
                        label={row.messageLabel}
                        size="sm"
                        variant="outline"
                        loading={search.messagePendingId === row.id}
                        accessibilityLabel={`${row.messageLabel} ${row.firstName}`}
                        onPress={() => {
                          Keyboard.dismiss();
                          search.message(row.id);
                        }}
                      />
                    }
                  />
                ))}
              </>
            ) : null}
          </Card>
          {search.messageError ? (
            // Not drawn: a Message pill could not open the chat (as on the Connection profile).
            <Text
              variant="caption"
              color="error"
              align="center"
              accessibilityRole="alert"
              style={{ marginTop: theme.space[3], marginHorizontal: theme.space[2] }}
            >
              {search.messageError}
            </Text>
          ) : null}
          <IconCaption icon={icons.private} text={copy.privacyCaption} />
        </>
      ) : (
        // The first answer is on its way (or AI is still refining an empty one).
        <View style={{ marginTop: CARD_TOP, alignItems: 'center' }}>
          <DelayedSpinner />
        </View>
      )}
    </TabScrollView>
  );
}

/**
 * The matched tags (.mf-chips, tone match), 12px under the search bar. While AI refines
 * they dim to half and come back over the standard 240ms when the refined tags are in
 * (120ms with Reduce Motion). The results under them stay usable all along.
 */
function MatchedChips({ chips, refining }: { chips: NetworkSearchModel['chips']; refining: boolean }) {
  const theme = useTheme();
  const reduceMotion = useReducedMotion();
  const opacity = useSharedValue(refining ? REFINING_OPACITY : 1);
  useEffect(() => {
    opacity.set(
      withTiming(refining ? REFINING_OPACITY : 1, {
        duration: reduceMotion ? theme.motion.durations.reduced : theme.motion.durations.standard,
        easing: theme.motion.easings.standard,
      }),
    );
  }, [refining, reduceMotion, opacity, theme.motion]);
  const style = useAnimatedStyle(() => ({ opacity: opacity.get() }));

  return (
    <Animated.View
      style={[{ marginTop: theme.space[3], marginHorizontal: theme.space[1] }, style]}
      accessibilityState={{ busy: refining }}
      // react-native-web drops `busy` from accessibilityState; set the attribute directly.
      aria-busy={refining || undefined}
    >
      <ChipRow>
        {chips.map((chip) => (
          <TagChip key={chip.tag} tag={chip.tag} tone="match" />
        ))}
      </ChipRow>
    </Animated.View>
  );
}
