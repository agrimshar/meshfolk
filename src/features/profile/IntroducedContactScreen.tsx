import { useLocalSearchParams } from 'expo-router';
import type { ReactNode } from 'react';
import { View } from 'react-native';

import {
  Avatar,
  avatarSizes,
  Button,
  ChipRow,
  icons,
  NoteCard,
  PaperBand,
  Screen,
  ScreenHeader,
  TagChip,
  Text,
  useFrameInsets,
} from '@/components';
import { useTheme } from '@/theme';

import { useIntroducedContact, type IntroducedContactModel, type IntroducedVM } from './hooks';
import { ProfileScroll } from './ProfileScroll';
import { ProfileLoading, ProfileProblem } from './states';

/** Frame 2.6: the torn edge crosses the avatar at 69% of its height from its top. */
const TEAR_AT = 0.69;

/**
 * Introduced contact, a weak tie (27-IntroProfile, 34-IntroPriya, 63-IntroProfileDark).
 * Route: app/intro/[id].tsx, outside the tabs (no tab bar). Opens from the group chat
 * header and from All people. A met contact's id goes on to /person/<id>
 * (useIntroducedContact).
 *
 * <Screen top 56, bottom 32, padX 16>: the torn PaperBand (in every state) and plain Back,
 * which move with the scrolling column in one <ProfileScroll> (nothing stays at the top;
 * owner, 2026-12-06). The column (the face with
 * the dashed ring, the serif name, "Introduced by Sam", their tags centred with shared
 * ones filled, "Not connected yet"), then "Open group chat" (the one filled button),
 * pinned to the bottom. No sentence: introduced contacts show name, face and tags only.
 * No button when I left that chat, and none until the full profile has loaded (the
 * network list does not carry the chat).
 *
 * Loading, not available and failed show only Back, so nothing about a person I may not
 * see is shown.
 */
export function IntroducedContactScreen() {
  const params = useLocalSearchParams<{ id: string }>();
  const id = (Array.isArray(params.id) ? params.id[0] : params.id) ?? '';
  const m = useIntroducedContact(id);
  const { space } = useTheme();
  const frame = useFrameInsets();
  // Back (48) and 8px above the avatar, then 69% of the avatar.
  const tearY = frame.top(56) + space[12] + space[2] + avatarSizes.xl * TEAR_AT;
  const header = <ScreenHeader kind="back-plain" onBack={m.back} />;

  let body: ReactNode;
  if (m.status === 'ready' && m.contact) {
    body = <ContactBody m={m} contact={m.contact} tearY={tearY} header={header} />;
  } else if (m.status === 'unavailable' || m.status === 'error') {
    body = (
      <Still tearY={tearY} header={header}>
        <ProfileProblem text={m.error ?? ''} onRetry={m.status === 'error' ? m.retry : undefined} />
      </Still>
    );
  } else {
    // Loading, or a met contact on its way to /person/<id>.
    body = (
      <Still tearY={tearY} header={header}>
        <ProfileLoading />
      </Still>
    );
  }

  return (
    <Screen top={56} bottom={32}>
      {body}
    </Screen>
  );
}

/** A state that does not scroll (loading, not available): the band and Back at rest, then the state. */
function Still({ tearY, header, children }: { tearY: number; header: ReactNode; children: ReactNode }) {
  return (
    <>
      <PaperBand tearY={tearY} />
      {header}
      {children}
    </>
  );
}

function ContactBody({
  m,
  contact,
  tearY,
  header,
}: {
  m: IntroducedContactModel;
  contact: IntroducedVM;
  tearY: number;
  header: ReactNode;
}) {
  const { space } = useTheme();
  return (
    <>
      <ProfileScroll tearY={tearY} header={header}>
        <View style={{ alignItems: 'center', marginTop: space[2] }}>
          <Avatar face={contact.face} size="xl" weakTie />
          <Text variant="profileName" align="center" accessibilityRole="header" style={{ marginTop: space[4] }}>
            {contact.firstName}
          </Text>
          {contact.introducedLine ? (
            <Text variant="bodySmall" color="onSurfaceVariant" align="center" style={{ marginTop: space[1] }}>
              {contact.introducedLine}
            </Text>
          ) : null}
          {contact.tags.length > 0 ? (
            <ChipRow align="center" style={{ marginTop: space[4] }}>
              {contact.tags.map((t) => (
                <TagChip key={t.tag} tag={t.tag} tone={t.tone} />
              ))}
            </ChipRow>
          ) : null}
        </View>
        <View style={{ marginTop: space[6], paddingBottom: space[4] }}>
          <NoteCard outlined icon={icons.notConnected} title={contact.note.title} sub={contact.note.sub} />
        </View>
      </ProfileScroll>
      {contact.openChatLabel ? (
        <Button
          label={contact.openChatLabel}
          icon={icons.message}
          block
          onPress={m.openChat}
          style={{ marginTop: space[4] }}
        />
      ) : null}
    </>
  );
}
