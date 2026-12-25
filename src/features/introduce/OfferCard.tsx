import { useWindowDimensions, View } from 'react-native';

import { Button, ButtonRow, CardGround, heading, IconButton, icons, JoinedFaces, StatusText, Text, type TitleFocus } from '@/components';
import { useFontScale, useTheme, type TextVariant } from '@/theme';

import { offerCopy, wordsVariant, type OfferVM } from './offerModel';

export type OfferCardProps = {
  offer: OfferVM;
  /** How large the words are. @default as they fit (wordsVariant) */
  words?: TextVariant;
  /** Without them the card only shows: what each will see, before I ask. */
  answer?: {
    onYes: () => void;
    onNotNow: () => void;
    onMore: () => void;
    /** Another card on the screen has the filled button. */
    quiet: boolean;
  };
  /** useTitleFocus(): the row that opened into this card is gone, so the focus comes here. */
  titleFocus?: TitleFocus;
};

/**
 * "Sam thinks you should meet someone." A card on the paper, like a request: Sam's face joined by the
 * thread to a face under paper (CoveredFace), Sam's words as its largest text, and the one rule that
 * matters now. Nothing on it hints at who the other one is, because the phone does not know.
 *
 * "Not now" and "I'm up for it" side by side, the day it closes under them. As on RequestCard a no is
 * always the tonal one; a yes is the outline one where another card has the filled button. More (Report) sits in the
 * corner.
 */
export function OfferCard({ offer, words = wordsVariant(offer.note), answer, titleFocus }: OfferCardProps) {
  const theme = useTheme();
  const { space } = theme;
  const { introducer } = offer;
  // Beside "More" in the corner there is no room for the large faces on a small phone.
  const compact = useWindowDimensions().width < theme.layout.compactWidth;
  // There, and at large text, a name under a face would break in the middle. The title says it.
  const largeText = useFontScale() >= theme.layout.largeText;
  return (
    <View style={{ padding: space[6], borderRadius: theme.radius.lg, backgroundColor: theme.colors.surfaceContainer }}>
      <CardGround>
        <View style={{ alignItems: 'center' }}>
          <JoinedFaces
            first={{ face: introducer.face, name: introducer.firstName }}
            second={{ face: null, name: offerCopy.someone }}
            seed={offer.id}
            size={compact ? 'md' : 'lg'}
            names={!compact && !largeText}
          />
        </View>
        <Text variant="label" color="onSurfaceVariant" {...heading(3)} {...titleFocus} style={{ marginTop: space[5] }}>
          {offer.title}
        </Text>
        <Text variant={words} style={{ marginTop: space[1] }}>
          {offer.note}
        </Text>
        <Text variant="bodySmall" color="onSurfaceVariant" style={{ marginTop: space[3] }}>
          {offerCopy.rule}
        </Text>
        {offer.queued ? (
          <StatusText variant="body" style={{ marginTop: space[5] }}>
            {offer.queued}
          </StatusText>
        ) : answer ? (
          <>
            <ButtonRow style={{ marginTop: space[5] }}>
              <Button
                label={offerCopy.no}
                variant="tonal"
                block
                disabled={offer.sending}
                onPress={answer.onNotNow}
                style={{ flex: 1 }}
              />
              <Button
                label={offerCopy.yes}
                variant={answer.quiet ? 'outline' : 'primary'}
                block
                haptic
                loading={offer.sending}
                onPress={answer.onYes}
                style={{ flex: 1 }}
              />
            </ButtonRow>
            {offer.answerBy ? (
              <Text variant="bodySmall" color="onSurfaceVariant" align="center" style={{ marginTop: space[3] }}>
                {offer.answerBy}
              </Text>
            ) : null}
          </>
        ) : null}
        {answer ? (
          <IconButton
            icon={icons.more}
            variant="plain"
            accessibilityLabel={`${offerCopy.more} about ${introducer.firstName}'s introduction`}
            onPress={answer.onMore}
            style={{ position: 'absolute', top: space[2], right: space[2] }}
          />
        ) : null}
      </CardGround>
    </View>
  );
}
