import { useLocalSearchParams } from 'expo-router';
import type { ReactNode } from 'react';
import { ScrollView, View } from 'react-native';

import { Avatar, Button, ChipRow, icons, NoteCard, Screen, ScreenHeader, TagChip, Text } from '@/components';
import { useTheme } from '@/theme';

import { useIntroducedContact, type IntroducedContactModel, type IntroducedVM } from './hooks';
import { ProfileLoading, ProfileProblem } from './states';

/**
 * Introduced contact, a weak tie (27-IntroProfile, 34-IntroPriya, 63-IntroProfileDark).
 * Route: app/intro/[id].tsx, outside the tabs (no tab bar). Opens from the group chat
 * header and from All people. A met contact's id goes on to /person/<id>
 * (useIntroducedContact).
 *
 * <Screen top 56, bottom 32, padX 16>: plain Back, then a scrolling column (the face with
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

  let body: ReactNode;
  if (m.status === 'ready' && m.contact) {
    body = <ContactBody m={m} contact={m.contact} />;
  } else if (m.status === 'unavailable' || m.status === 'error') {
    body = <ProfileProblem text={m.error ?? ''} onRetry={m.status === 'error' ? m.retry : undefined} />;
  } else {
    // Loading, or a met contact on its way to /person/<id>.
    body = <ProfileLoading />;
  }

  return (
    <Screen top={56} bottom={32}>
      <ScreenHeader kind="back-plain" onBack={m.back} />
      {body}
    </Screen>
  );
}

function ContactBody({ m, contact }: { m: IntroducedContactModel; contact: IntroducedVM }) {
  const theme = useTheme();
  const { space } = theme;
  return (
    <>
      <ScrollView style={{ flex: 1 }} showsVerticalScrollIndicator={false}>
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
          <NoteCard icon={icons.notConnected} title={contact.note.title} sub={contact.note.sub} />
        </View>
      </ScrollView>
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
