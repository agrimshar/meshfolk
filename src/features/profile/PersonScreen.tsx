import { useLocalSearchParams } from 'expo-router';
import { useState, type ReactNode } from 'react';
import { ScrollView, StyleSheet, View } from 'react-native';

import {
  Button,
  ChipRow,
  Figure,
  IconButton,
  icons,
  NoteCard,
  Screen,
  TagChip,
  Text,
  usePopupSwitch,
} from '@/components';
import { RequestPopup } from '@/features/inbox/popups/RequestPopup';
import { AskButton } from '@/features/network/AskButton';
import { AskPopup } from '@/features/network/popups/AskPopup';
import { BlockConfirmPopup } from '@/features/safety/popups/BlockConfirmPopup';
import { RemoveConnectionPopup } from '@/features/safety/popups/RemoveConnectionPopup';
import { ReportPopup } from '@/features/safety/popups/ReportPopup';
import { useTheme } from '@/theme';

import { usePerson, type PersonModel, type PersonVM } from './hooks';
import { ProfileMenuPopup } from './popups/ProfileMenuPopup';
import { ProfileLoading, ProfileProblem } from './states';

/** PersonSheet.html: the letter scene is 220 tall; 20px between it and the name, and above the note card. */
const FIGURE_HEIGHT = 220;
const NAME_TOP = 20;
const NOTE_TOP = 20;
/** The two buttons share the row 1 to 1.15 (PersonSheet.html). */
const ASK_FLEX = 1.15;

/**
 * Connection profile of a met contact (11-PersonSheet, 12-PersonFromPeople,
 * 60-PersonSheetDark; menu 38, report 39, block 40). Route: app/person/[id].tsx, outside
 * the tabs (no tab bar). An introduced contact's id goes on to /intro/<id> (usePerson).
 *
 * <Screen top 56, bottom 40, padX 16>: glass Back and More, then a scrolling column (the
 * letter scene, the serif name, "Met in person, Nov 12", their sentence when they have
 * one, their tags with shared ones filled, "Sam can introduce you" (a flat card, F19)), then
 * Message (tonal) and "Ask Sam for help" (the one filled button), pinned to the bottom so
 * they stay in reach on a small phone. When Sam cannot introduce me (person.canIntroduce
 * false: Sam removed me from his network, F20) there is no card and no Ask button, and
 * Message fills the row.
 *
 * Loading, not available and failed show only Back, so nothing about a person I may not
 * see is shown. Popups (menu, Ask, Remove, Report, Block) go one at a time through
 * usePopupSwitch. Blocks, removals and reports are silent; after a block (also Done on
 * "Report sent" with "Also block") or a removal the hook closes this screen.
 */
export function PersonScreen() {
  const params = useLocalSearchParams<{ id: string }>();
  const id = (Array.isArray(params.id) ? params.id[0] : params.id) ?? '';
  const m = usePerson(id);
  const popup = usePopupSwitch(m.popup);
  // The request popup of the "Asked" button (fixes F24, F25): its own state, one at a time
  // with the others because only the Asked button opens it.
  const [requestId, setRequestId] = useState<string | null>(null);
  const request = usePopupSwitch(requestId);

  let body: ReactNode;
  if (m.status === 'ready' && m.person) {
    body = <PersonBody m={m} person={m.person} onAsked={setRequestId} />;
  } else if (m.status === 'unavailable' || m.status === 'error') {
    body = <ProfileProblem text={m.error ?? ''} onRetry={m.status === 'error' ? m.retry : undefined} />;
  } else {
    // Loading, or an introduced contact on its way to /intro/<id>.
    body = <ProfileLoading />;
  }

  return (
    <Screen top={56} bottom={40}>
      <Header m={m} showMore={m.status === 'ready' && m.person !== null} />
      {body}

      {popup.mounted === 'menu' ? (
        <ProfileMenuPopup visible={popup.visible} menu={m.menu} onClose={m.closePopup} />
      ) : null}
      {popup.mounted === 'ask' ? (
        <AskPopup visible={popup.visible} target={m.askTarget} onClose={m.closePopup} />
      ) : null}
      {popup.mounted === 'report' ? (
        <ReportPopup
          visible={popup.visible}
          person={m.safetyPerson}
          onClose={m.closePopup}
          onBlocked={m.onBlocked}
        />
      ) : null}
      {popup.mounted === 'remove' ? (
        <RemoveConnectionPopup
          visible={popup.visible}
          person={m.safetyPerson}
          onClose={m.closePopup}
          onRemoved={m.onRemoved}
        />
      ) : null}
      {popup.mounted === 'block' ? (
        <BlockConfirmPopup
          visible={popup.visible}
          person={m.safetyPerson}
          onClose={m.closePopup}
          onBlocked={m.onBlocked}
        />
      ) : null}
      {request.mounted ? (
        <RequestPopup
          key={request.mounted}
          visible={request.visible}
          requestId={request.mounted}
          onClose={() => setRequestId(null)}
        />
      ) : null}
    </Screen>
  );
}

/** .mf-profile-head: glass Back (a chevron, as drawn) and glass More, space-between. */
function Header({ m, showMore }: { m: PersonModel; showMore: boolean }) {
  return (
    <View style={styles.head}>
      <IconButton icon={icons.backChevron} accessibilityLabel={m.backLabel} onPress={m.back} />
      {showMore ? <IconButton icon={icons.more} accessibilityLabel={m.moreLabel} onPress={m.openMenu} /> : null}
    </View>
  );
}

function PersonBody({ m, person, onAsked }: { m: PersonModel; person: PersonVM; onAsked: (requestId: string) => void }) {
  const theme = useTheme();
  const { space } = theme;
  return (
    <>
      <ScrollView style={styles.fill} showsVerticalScrollIndicator={false}>
        <Figure scene="letter" height={FIGURE_HEIGHT} style={{ alignSelf: 'center', marginTop: space[1] }} />
        <View style={{ marginTop: NAME_TOP, marginHorizontal: space[2], paddingBottom: space[4] }}>
          <Text variant="profileName" accessibilityRole="header">
            {person.firstName}
          </Text>
          <Text variant="bodySmall" color="onSurfaceVariant" style={{ marginTop: space[1] }}>
            {person.metLine}
          </Text>
          {/* Not drawn (frames 11 and 12 show a Sam without one); a met contact's sentence is theirs to show. */}
          {person.bio ? (
            <Text variant="body" style={{ marginTop: space[3] }}>
              {person.bio}
            </Text>
          ) : null}
          {person.tags.length > 0 ? (
            <ChipRow style={{ marginTop: space[4] }}>
              {person.tags.map((t) => (
                <TagChip key={t.tag} tag={t.tag} tone={t.tone} />
              ))}
            </ChipRow>
          ) : null}
          {person.canIntroduce ? (
            <View style={{ marginTop: NOTE_TOP }}>
              <NoteCard icon={icons.introduce} title={person.note.title} sub={person.note.sub} />
            </View>
          ) : null}
        </View>
      </ScrollView>

      {m.messageError ? (
        <Text
          variant="caption"
          color="error"
          align="center"
          accessibilityRole="alert"
          style={{ marginBottom: space[2] }}
        >
          {m.messageError}
        </Text>
      ) : null}
      <View style={[styles.actions, { gap: space[2], marginTop: space[4] }]}>
        <Button
          variant="tonal"
          icon={icons.message}
          label={person.messageLabel}
          loading={m.messagePending}
          onPress={m.message}
          style={styles.fill}
        />
        {/* Fixes F24: "Ask Sam for help", an outlined "Asked" (opens the request popup) or "Ask again at 9:40". */}
        {person.canIntroduce && m.askTarget ? (
          <AskButton
            mutual={{ id: m.askTarget.mutual.id, firstName: person.firstName }}
            where="profile"
            onAsk={m.openAsk}
            onAsked={onAsked}
            style={{ flex: ASK_FLEX }}
          />
        ) : null}
      </View>
    </>
  );
}

const styles = StyleSheet.create({
  fill: { flex: 1 },
  head: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  actions: { flexDirection: 'row' },
});
