import { useEffect } from 'react';
import { Keyboard, View } from 'react-native';
import Animated, {
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withRepeat,
  withSequence,
  withTiming,
} from 'react-native-reanimated';

import {
  Avatar,
  Button,
  Card,
  ChipRow,
  EmptyState,
  Icon,
  IconCaption,
  icons,
  PersonRow,
  SectionLabel,
  TabScrollView,
  TagChip,
  Text,
} from '@/components';
import { useTheme } from '@/theme';

import { AskButton } from './AskButton';
import type { AskTarget, NetworkSearchModel } from './hooks';
import { DelayedSpinner, ErrorState } from './states';

/** SearchDirect.html: the results card sits 20px under the chips (no token for 20). */
const CARD_TOP = 20;
/**
 * The refining state (fixes handoff F8): matched chips shimmer between these opacities
 * while AI may still add tags (with Reduce Motion they hold at the lower one). They never
 * reach 1 while refining, so "still refining" stays readable in a screenshot.
 */
const REFINING_OPACITY = 0.5;
const REFINING_PEAK = 0.85;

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
 *
 * The Ask pill follows my limits (fixes F24, <AskButton where="search">): "Ask Sam",
 * an outlined "Asked" while my request to Sam is open (onAsked opens the request popup),
 * or "Ask again at 9:40", disabled, during the 12-hour cooldown.
 */
export function SearchResults({
  search,
  onAsk,
  onAsked,
}: {
  search: NetworkSearchModel;
  onAsk: (target: AskTarget) => void;
  onAsked: (requestId: string) => void;
}) {
  const theme = useTheme();
  const { through, direct, copy } = search;
  const hasRows = through.length > 0 || direct.length > 0;

  const chips =
    search.chips.length > 0 || search.refining ? (
      <MatchedChips chips={search.chips} refining={search.refining} refiningLabel={copy.refining} />
    ) : null;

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
                    // "Ask again at 12:40" on a 320px phone: the pill moves under the text (F24).
                    wrapTrailing
                    accessibilityLabel={row.accessibilityLabel}
                    trailing={
                      <AskButton
                        mutual={row.mutual}
                        where="search"
                        onAsk={() => {
                          Keyboard.dismiss();
                          onAsk(row.askTarget);
                        }}
                        onAsked={(requestId) => {
                          Keyboard.dismiss();
                          onAsked(requestId);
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
                    // Beside the Message pill a 320px phone leaves about 78px: "Introduced by Sam" wraps rather than
                    // end in "…". Tags stay on one line with "…", as SearchDirect.html draws Sam's row.
                    subtitleLines={row.weakTie ? 2 : 1}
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
 * (fixes handoff F8) the chips shimmer (opacity 0.5 to 0.85 and back, one cycle per
 * theme.motion.durations.typingLoop; Reduce Motion: they hold at 0.5) and, after them, a
 * small icons.ai (18px, accent) with "Refining" (captionStrong, on-surface-variant) shows,
 * also with no chips yet. When the refined tags are in, the chips come back to full over
 * the standard 240ms (120ms with Reduce Motion) and "Refining" goes. The results under
 * them stay usable all along.
 */
function MatchedChips({
  chips,
  refining,
  refiningLabel,
}: {
  chips: NetworkSearchModel['chips'];
  refining: boolean;
  refiningLabel: string;
}) {
  const theme = useTheme();
  const reduceMotion = useReducedMotion();
  const opacity = useSharedValue(refining ? REFINING_OPACITY : 1);
  useEffect(() => {
    const { durations, easings } = theme.motion;
    if (refining && !reduceMotion) {
      const half = { duration: durations.typingLoop / 2, easing: easings.fade };
      opacity.set(withRepeat(withSequence(withTiming(REFINING_PEAK, half), withTiming(REFINING_OPACITY, half)), -1));
      return;
    }
    opacity.set(
      withTiming(refining ? REFINING_OPACITY : 1, {
        duration: reduceMotion ? durations.reduced : durations.standard,
        easing: easings.standard,
      }),
    );
  }, [refining, reduceMotion, opacity, theme.motion]);
  const style = useAnimatedStyle(() => ({ opacity: opacity.get() }));

  return (
    <View
      style={{
        marginTop: theme.space[3],
        marginHorizontal: theme.space[1],
        flexDirection: 'row',
        flexWrap: 'wrap',
        alignItems: 'center',
        gap: theme.space[2],
      }}
      accessibilityState={{ busy: refining }}
      // react-native-web drops `busy` from accessibilityState; set the attribute directly.
      aria-busy={refining || undefined}
    >
      {chips.length > 0 ? (
        <Animated.View style={[{ flexShrink: 1 }, style]}>
          <ChipRow>
            {chips.map((chip) => (
              <TagChip key={chip.tag} tag={chip.tag} tone="match" />
            ))}
          </ChipRow>
        </Animated.View>
      ) : null}
      {refining ? (
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: theme.space[1], minHeight: 36 }}>
          <Icon icon={icons.ai} size="sm" color="accent" />
          <Text variant="captionStrong" color="onSurfaceVariant">
            {refiningLabel}
          </Text>
        </View>
      ) : null}
    </View>
  );
}
