import { useEffect, useRef, type ReactNode } from 'react';
import { Platform, StyleSheet, useWindowDimensions, View, type ScrollViewInstance } from 'react-native';

import {
  Avatar,
  avatarSizes,
  Button,
  ButtonRow,
  ChipRow,
  heading,
  IconButton,
  icons,
  InlineNote,
  PaperBand,
  Screen,
  ScreenState,
  Skeleton,
  SkeletonLine,
  StatusText,
  TagChip,
  Text,
  Timeline,
  useFrameInsets,
  usePopupSwitch,
  useTitleFocus,
} from '@/components';
import { RequestPopup } from '@/features/inbox/popups/RequestPopup';
import { IntroduceEntry } from '@/features/introduce/IntroduceEntry';
import { AskPopup } from '@/features/network/popups/AskPopup';
import { BlockConfirmPopup } from '@/features/safety/popups/BlockConfirmPopup';
import { RemoveConnectionPopup } from '@/features/safety/popups/RemoveConnectionPopup';
import { ReportPopup } from '@/features/safety/popups/ReportPopup';
import { useFontScale, useTheme } from '@/theme';

import type { PersonVM } from './personModel';
import { ProfileMenuPopup } from './popups/ProfileMenuPopup';
import { ProfileScroll } from './ProfileScroll';
import { useKeyboardUp } from './useKeyboardUp';
import { useMoreBelow } from './useMoreBelow';
import type { PersonPageModel } from './usePerson';

/** The face sits in a 5px ring of the page colour; the torn edge crosses it at 69% of its height. */
const RING = 5;
const TEAR_AT = 0.69;
/** Under this window height (a phone on its side, Android's keyboard on the web) pinned buttons would cover the page. */
const SHORT_WINDOW = 480;
/** "Message" and "Ask for help" are equally wide. A longer label ("Asked, waiting", "Open group chat") takes the room it needs. */
const EVEN_LABEL = 12;

/**
 * The page of someone in my network, for both kinds (PersonScreen, IntroducedContactScreen).
 *
 * One sheet that scrolls as a whole: their face on the torn band, their name, what they can help
 * with, then my side of it: the line only I see, and the days we share on a thread. For somebody I
 * have not met the thread comes first, because it says how to connect fully. Everything starts at
 * one left edge, 24px in, with the words of the slip and of the thread at theirs; only the face is
 * centred.
 *
 * The buttons stay at the foot in reach of a thumb, under a hairline while the sheet goes on
 * below them (as a popup's do). They stand at the end of the sheet instead at large text and in a
 * short window, where they would cover it, and make room while the keyboard is up.
 *
 * The thread draws itself once when the page opens, and on to the new day when the two meet again.
 * `write`: an empty private line stands open, since that is what they pressed.
 */
export function PersonPage({ m, write = false }: { m: PersonPageModel; write?: boolean }) {
  const { space } = useTheme();
  const frame = useFrameInsets();
  const popup = usePopupSwitch(m.popup);
  // Back and More (48), then the face in its ring, 4px down.
  const tearY = frame.top(56) + space[12] + space[1] + RING + avatarSizes.hero * TEAR_AT;
  const header = <Header m={m} />;
  const failed = m.status === 'unavailable' || m.status === 'error' ? m.status : null;

  return (
    <Screen top={56}>
      {m.person ? (
        <Sheet m={m} person={m.person} write={write} tearY={tearY} header={header} />
      ) : (
        // The band belongs to a face: without one the drawing stands on the paper, as on every other page.
        <>
          {failed ? null : <PaperBand tearY={tearY} />}
          {header}
          {failed ? (
            <ScreenState state={failed} message={m.error} onRetry={failed === 'error' ? m.retry : undefined} onBack={m.back} foot="none" />
          ) : (
            <ScreenState state="loading" shape="profile" foot="none" />
          )}
        </>
      )}

      {popup.mounted === 'menu' ? <ProfileMenuPopup visible={popup.visible} menu={m.menu} onClose={m.closePopup} /> : null}
      {popup.mounted === 'ask' ? <AskPopup visible={popup.visible} target={m.askTarget} onClose={m.closePopup} /> : null}
      {popup.mounted === 'request' && m.requestId ? (
        <RequestPopup visible={popup.visible} requestId={m.requestId} onClose={m.closePopup} />
      ) : null}
      {popup.mounted === 'report' ? (
        <ReportPopup visible={popup.visible} person={m.safetyPerson} onClose={m.closePopup} onBlocked={m.leave} />
      ) : null}
      {popup.mounted === 'remove' ? (
        <RemoveConnectionPopup visible={popup.visible} person={m.safetyPerson} onClose={m.closePopup} onRemoved={m.leave} />
      ) : null}
      {popup.mounted === 'block' ? (
        <BlockConfirmPopup visible={popup.visible} person={m.safetyPerson} onClose={m.closePopup} onBlocked={m.leave} />
      ) : null}
    </Screen>
  );
}

function Header({ m }: { m: PersonPageModel }) {
  return (
    <View style={styles.head}>
      <IconButton icon={icons.back} accessibilityLabel={m.copy.back} onPress={m.back} />
      {m.person ? <IconButton icon={icons.more} accessibilityLabel={m.copy.more} onPress={m.openMenu} /> : null}
    </View>
  );
}

function Sheet({ m, person, write, tearY, header }: { m: PersonPageModel; person: PersonVM; write: boolean; tearY: number; header: ReactNode }) {
  const { colors, layout, radius, space, stroke } = useTheme();
  const { height } = useWindowDimensions();
  const largeText = useFontScale() >= layout.largeText;
  const inSheet = largeText || height < SHORT_WINDOW;
  const scroll = useRef<ScrollViewInstance>(null);
  const noteY = useRef(0);
  const typing = useKeyboardUp() && m.popup === null;
  const { more, watch } = useMoreBelow(space[6]);

  // The line I write and its Save, above the keyboard.
  useEffect(() => {
    if (!typing) return undefined;
    // Next frame: the page has its new height by then, so there is room to scroll.
    const frame = requestAnimationFrame(() => scroll.current?.scrollTo({ y: noteY.current - space[6], animated: true }));
    return () => cancelAnimationFrame(frame);
  }, [typing, space]);

  // On the web <Screen> sees to it.
  const title = useTitleFocus('', Platform.OS !== 'web');

  const foot = m.actions.length > 0 ? (
    <View
      style={[
        { paddingTop: inSheet ? space[8] : space[3], paddingBottom: space[8] },
        inSheet
          ? null
          : { marginHorizontal: -space[4], paddingHorizontal: space[4], borderTopWidth: stroke.hairline, borderTopColor: more ? colors.outline : 'transparent' },
      ]}
    >
      <StatusText tone="danger" style={{ marginBottom: space[2] }}>
        {m.actionError}
      </StatusText>
      {m.askAgain ? (
        <Text variant="caption" color="onSurfaceVariant" align="center" accessibilityLabel={m.askAgain.label} style={{ marginBottom: space[3] }}>
          {m.askAgain.text}
        </Text>
      ) : null}
      <ButtonRow fit={m.actions.some((action) => action.label.length > EVEN_LABEL)}>
        {m.actions.map(({ look, ...action }, i) => (
          <Button
            key={i}
            {...action}
            variant={look === 'filled' ? 'primary' : look === 'done' ? 'text' : 'tonal'}
            icon={look === 'done' ? icons.accepted : undefined}
            block
            style={[styles.action, { paddingHorizontal: space[2] }]}
          />
        ))}
      </ButtonRow>
    </View>
  ) : null;

  const story = (
    <View style={{ marginTop: space[8], marginHorizontal: space[2] }}>
      <Text variant="sectionHead" style={{ marginBottom: space[4] }} {...heading(2)}>
        {m.story.title}
      </Text>
      <Timeline entries={m.story.entries} seed={person.id} accessibilityLabel={m.story.label} draw />
      {/* Its words under the words of the story: past the thread, less the button's own padding. */}
      {m.story.showAll ? <Button label={m.story.moreLabel} variant="text" size="sm" onPress={m.story.showAll} style={{ marginLeft: avatarSizes.sm + space[3] - space[4] }} /> : null}
    </View>
  );

  return (
    <>
      <ProfileScroll ref={scroll} watch={watch} tearY={tearY} header={header} contentContainerStyle={{ paddingBottom: foot && inSheet ? 0 : space[6] }}>
        <View
          style={{ alignSelf: 'center', marginTop: space[1], padding: RING, backgroundColor: colors.surface, borderRadius: radius.pill }}
        >
          <Avatar face={person.face} size="hero" weakTie={person.weakTie} />
        </View>

        <View style={{ marginTop: space[5], marginHorizontal: space[2] }}>
          <Text variant="hero" accessibilityRole="header" {...title}>
            {person.firstName}
          </Text>
          {person.introducedLine ? (
            <Text variant="bodySmall" color="onSurfaceVariant" style={{ marginTop: space[1] }}>
              {person.introducedLine}
            </Text>
          ) : null}
          {person.help ? (
            <View style={{ marginTop: space[5] }}>
              <Text variant="sectionHead" {...heading(2)}>
                {person.help.title}
              </Text>
              {person.help.sentence ? (
                <Text variant="body" style={{ marginTop: space[1] }}>
                  {person.help.sentence}
                </Text>
              ) : null}
              {person.help.waiting ? (
                <Skeleton label={`Loading what ${person.firstName} wrote`} style={{ marginTop: space[1] }}>
                  <SkeletonLine width="80%" />
                </Skeleton>
              ) : null}
              {person.help.tags.length > 0 ? (
                <ChipRow style={{ marginTop: space[3] }}>
                  {person.help.tags.map((t) => (
                    <TagChip key={t.tag} tag={t.tag} tone={t.tone} />
                  ))}
                </ChipRow>
              ) : null}
            </View>
          ) : null}
        </View>

        {person.weakTie ? story : null}
        <View style={{ marginTop: space[8], marginHorizontal: space[2] }} onLayout={(e) => (noteY.current = e.nativeEvent.layout.y)}>
          <InlineNote value={m.note.value} onSave={m.note.save} line={m.note.line} prompt={m.note.prompt} suggestion={m.note.suggestion} opened={write} />
        </View>
        {person.weakTie ? null : story}
        {person.weakTie ? null : <IntroduceEntry id={person.id} firstName={person.firstName} />}
        {inSheet ? foot : null}
      </ProfileScroll>
      {inSheet || typing ? null : foot}
    </>
  );
}

const styles = StyleSheet.create({
  head: { flexDirection: 'row', justifyContent: 'space-between' },
  action: { flexGrow: 1, flexShrink: 1 },
});
