import { useRef, useState } from 'react';
import { View } from 'react-native';

import { Avatar, AvatarStack, Card, CoveredFace, PersonRow, SectionLabel, useTitleFocus, type TitleFocus } from '@/components';
import { useTheme } from '@/theme';

import { sentences } from '../inbox/model';
import { OfferCard } from './OfferCard';
import type { OfferVM, UnderwayRowVM } from './offerModel';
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
                <PersonRow
                  key={offer.id}
                  first={index === 0}
                  leading={<Avatar face={offer.introducer.face} />}
                  title={offer.title}
                  // Two from the same person differ only in the words.
                  subtitle={offer.note}
                  trailing="chevron"
                  accessibilityLabel={sentences([offer.title, offer.note, offer.answerBy ?? ''])}
                  onPress={() => {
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

/** The ones I said yes to, and the ones I made. They only wait, so nothing opens. */
export function OffersUnderway() {
  const { toMeet, made } = useOffersUnderway();
  return (
    <>
      <Underway title={offerCopy.toMeet} rows={toMeet} />
      <Underway title={offerCopy.youIntroduced} rows={made} />
    </>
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

function Underway({ title, rows }: { title: string; rows: readonly UnderwayRowVM[] }) {
  if (rows.length === 0) return null;
  return (
    <View>
      <SectionLabel text={title} spacing="list" />
      <Card padding="rows">
        {rows.map((row, index) => (
          <PersonRow
            key={row.id}
            first={index === 0}
            leading={row.faces.length > 0 ? <AvatarStack faces={row.faces} /> : <CoveredFace size="md" />}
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
