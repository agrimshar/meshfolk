import { useRef, useState } from 'react';
import { View } from 'react-native';

import { Card, CoveredFace, PersonRow, SectionLabel, useTitleFocus, type TitleFocus } from '@/components';
import { useTheme } from '@/theme';

import { sentences } from '../inbox/model';
import { RequestRow } from '../inbox/RequestRow';
import { OfferCard } from './OfferCard';
import type { OfferVM } from './offerModel';
import { offerCopy } from './offerModel';
import { OfferPopups } from './popups/OfferPopups';
import { useOffers, useOffersUnderway } from './useOffers';

/**
 * What I am offered, for the Requests segment of Inbox (RequestsSegment), with the last of "Needs an
 * answer": one card whole, the others as rows that open into it.
 *
 * `after`: a request that needs an answer stands whole above, under the same title. It has the
 * filled button; here everything starts folded and the answers stay quiet.
 * `scrollTo`: brings the card that a row just opened to the top of the list.
 */
export function OffersToAnswer({ after, scrollTo }: { after: boolean; scrollTo: (y: number) => void }) {
  const { space } = useTheme();
  const m = useOffers(after);
  const top = useRef(0);
  const justOpened = useRef(false);
  const [openedId, setOpenedId] = useState<string | null>(null);
  const titleFocus = useTitleFocus(openedId ?? undefined, openedId !== null && openedId === m.card?.id);
  const needs = m.card !== null || m.rows.length > 0;
  return (
    <>
      {needs ? (
        <View onLayout={(e) => (top.current = e.nativeEvent.layout.y)}>
          {after ? <View style={{ height: space[2] }} /> : <SectionLabel text={offerCopy.needsAnswer} spacing="list" />}
          {m.card ? (
            <View
              key={m.card.id}
              // Once it has its height: before that the list may be too short to scroll there.
              onLayout={() => {
                if (justOpened.current) scrollTo(top.current);
                justOpened.current = false;
              }}
            >
              <WholeCard offer={m.card} quiet={after} m={m} titleFocus={titleFocus} />
            </View>
          ) : null}
          {m.rows.length > 0 ? (
            <Card padding="rows" style={{ marginTop: m.card ? space[2] : 0 }}>
              {m.rows.map((offer, index) => (
                <RequestRow
                  key={offer.id}
                  first={index === 0}
                  face={offer.introducer.face}
                  title={offer.title}
                  // Two from the same person differ only in the words.
                  ask={offer.note}
                  line={offer.answerBy}
                  accessibilityLabel={sentences([offer.title, offer.note, offer.answerBy ?? ''])}
                  onOpen={() => {
                    justOpened.current = true;
                    setOpenedId(offer.id);
                    m.openRow(offer.id);
                  }}
                />
              ))}
            </Card>
          ) : null}
        </View>
      ) : null}
      <OfferPopups m={m} />
    </>
  );
}

/**
 * "Someone to meet": the ones I said yes to. They only wait, so nothing opens. Those I introduced
 * stand in "You introduced", with the ones I introduced for an ask (RequestsSegment).
 */
export function OffersUnderway() {
  const { toMeet } = useOffersUnderway();
  if (toMeet.length === 0) return null;
  return (
    <View>
      <SectionLabel text={offerCopy.toMeet} spacing="list" />
      <Card padding="rows">
        {toMeet.map((row, index) => (
          <PersonRow
            key={row.id}
            first={index === 0}
            // Who it is, nobody knows yet.
            leading={<CoveredFace size="md" />}
            title={row.title}
            subtitle={row.line}
            subtitleLines={2}
            accessibilityLabel={row.accessibilityLabel}
          />
        ))}
      </Card>
    </View>
  );
}

function WholeCard({ offer, quiet, m, titleFocus }: { offer: OfferVM; quiet: boolean; m: ReturnType<typeof useOffers>; titleFocus: TitleFocus }) {
  return (
    <OfferCard
      offer={offer}
      titleFocus={titleFocus}
      answer={{ quiet, onYes: () => m.yes(offer.id), onNotNow: () => m.open('notNow', offer), onMore: () => m.open('menu', offer) }}
    />
  );
}
