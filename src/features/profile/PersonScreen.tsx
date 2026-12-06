import { useLocalSearchParams } from 'expo-router';
import { useState, type ReactNode } from 'react';
import { StyleSheet, View } from 'react-native';

import {
  Avatar,
  avatarSizes,
  Button,
  ChipRow,
  IconButton,
  icons,
  NoteCard,
  PaperBand,
  Screen,
  TagChip,
  Text,
  useFrameInsets,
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
import { ProfileScroll } from './ProfileScroll';
import { ProfileLoading, ProfileProblem } from './states';

/** Frame 2.4: the avatar (hero, 128) sits in a 5px ring of the page colour; the torn edge crosses it at 69% of its height from its top. */
const RING = 5;
const TEAR_AT = 0.69;
/** The intro note card's three discs (frame 2.4): 36px, 2px border, each 12px over the one before. */
const DISC = 36;
const DISC_OVERLAP = 12;
/** The two buttons share the row 1 to 1.15 (PersonSheet.html). */
const ASK_FLEX = 1.15;

/**
 * Connection profile of a met contact (11-PersonSheet, 12-PersonFromPeople,
 * 60-PersonSheetDark; menu 38, report 39, block 40). Route: app/person/[id].tsx, outside
 * the tabs (no tab bar). An introduced contact's id goes on to /intro/<id> (usePerson).
 *
 * <Screen top 56, bottom 40, padX 16>: the torn PaperBand (in every state), glass Back and
 * More, which move with the scrolling column in one <ProfileScroll> (nothing stays at the
 * top; owner, 2026-12-06). The column (their avatar, hero
 * size, in a ring of the page colour; the serif name, "Met in person, Nov 12", their tags
 * with shared ones filled, "Come to Sam for" with their sentence in an outlined card when
 * they have one, "Sam can introduce you" (an outlined card with three decorative discs)), then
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
  const { space } = useTheme();
  const frame = useFrameInsets();
  // The head is 48 tall; the avatar's ring starts 4 under it.
  const tearY = frame.top(56) + space[12] + space[1] + RING + avatarSizes.hero * TEAR_AT;
  const header = <Header m={m} showMore={m.status === 'ready' && m.person !== null} />;

  let body: ReactNode;
  if (m.status === 'ready' && m.person) {
    body = <PersonBody m={m} person={m.person} tearY={tearY} header={header} onAsked={setRequestId} />;
  } else if (m.status === 'unavailable' || m.status === 'error') {
    body = (
      <Still tearY={tearY} header={header}>
        <ProfileProblem text={m.error ?? ''} onRetry={m.status === 'error' ? m.retry : undefined} />
      </Still>
    );
  } else {
    // Loading, or an introduced contact on its way to /intro/<id>.
    body = (
      <Still tearY={tearY} header={header}>
        <ProfileLoading />
      </Still>
    );
  }

  return (
    <Screen top={56} bottom={40}>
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

/** A state that does not scroll (loading, not available): the band and the head at rest, then the state. */
function Still({ tearY, header, children }: { tearY: number; header: ReactNode; children: ReactNode }) {
  return (
    <>
      <PaperBand tearY={tearY} />
      {header}
      {children}
    </>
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

function PersonBody({
  m,
  person,
  tearY,
  header,
  onAsked,
}: {
  m: PersonModel;
  person: PersonVM;
  tearY: number;
  header: ReactNode;
  onAsked: (requestId: string) => void;
}) {
  const theme = useTheme();
  const { space } = theme;
  return (
    <>
      <ProfileScroll tearY={tearY} header={header}>
        <View
          style={{
            alignSelf: 'center',
            marginTop: space[1],
            padding: RING,
            backgroundColor: theme.colors.surface,
            borderRadius: theme.radius.pill,
          }}
        >
          <Avatar face={person.face} size="hero" />
        </View>
        <View style={{ marginTop: space[6], marginHorizontal: space[2], paddingBottom: space[4] }}>
          <Text variant="profileName" accessibilityRole="header">
            {person.firstName}
          </Text>
          <Text variant="bodySmall" color="onSurfaceVariant" style={{ marginTop: space[1] }}>
            {person.metLine}
          </Text>
          {person.tags.length > 0 ? (
            <ChipRow style={{ marginTop: space[4] }}>
              {person.tags.map((t) => (
                <TagChip key={t.tag} tag={t.tag} tone={t.tone} />
              ))}
            </ChipRow>
          ) : null}
        </View>
        {/* Not drawn in frames 11 and 12; frame 2.4 draws it as a titled card. A met contact's sentence is theirs to show. */}
        {person.bio ? (
          <>
            <Text variant="bodyStrong" style={{ marginTop: space[6], marginBottom: space[2], marginHorizontal: space[2] }}>
              {person.bioLabel}
            </Text>
            <View
              style={{
                padding: space[4],
                borderRadius: theme.radius.md,
                backgroundColor: theme.colors.surfaceContainer,
                boxShadow: `inset 0 0 0 1px ${theme.colors.outline}`,
              }}
            >
              <Text variant="body">{person.bio}</Text>
            </View>
          </>
        ) : null}
        {person.canIntroduce ? (
          <View style={{ marginTop: space[3], paddingBottom: space[4] }}>
            <NoteCard
              outlined
              leading={<Discs />}
              icon={icons.introduce}
              title={person.note.title}
              sub={person.note.sub}
            />
          </View>
        ) : null}
      </ProfileScroll>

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

/** Three overlapping discs (frame 2.4): decoration, no faces, no data. */
function Discs() {
  const { colors } = useTheme();
  const tones = [colors.tintPine, colors.tintFog, colors.tintTan];
  return (
    <View
      aria-hidden
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
      style={{ flexDirection: 'row' }}
    >
      {tones.map((fill, i) => (
        <View
          key={i}
          style={{
            width: DISC,
            height: DISC,
            borderRadius: DISC / 2,
            borderWidth: 2,
            borderColor: colors.surfaceContainer,
            backgroundColor: fill,
            marginLeft: i === 0 ? 0 : -DISC_OVERLAP,
          }}
        />
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  fill: { flex: 1 },
  head: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  actions: { flexDirection: 'row' },
});
