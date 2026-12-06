import { View } from 'react-native';

import { formatTagLine } from '@/lib/tags';
import { useTheme } from '@/theme';

import { Avatar } from './Avatar';
import { Button } from './Button';
import { NoteBlock } from './NoteBlock';
import { PersonRow } from './PersonRow';
import { Text } from './Text';

/**
 * One introduction request that needs an answer, as a full card in Inbox (.mf-req,
 * .mf-req__head, .mf-req__title, .mf-req__meta, .mf-req__ask, .mf-req__actions).
 * The requester never sees this card; their own requests are PersonRows with a
 * StatusPill. Only the newest request that needs an answer is a full card.
 *
 * Shape: `surface-container`, `radius-lg`, padding 24.
 * Head: a row, 12px gap, centred: <Avatar size="md"/>, then a column with the title as
 * <Text variant="heading"> and the meta line as <Text variant="caption" color="onSurfaceVariant">.
 * Ask: <Text variant="body">, 16px above and below.
 *
 * role 'target' (Priya, 24):
 * - Avatar: the mutual's face. Title "{mutual} vouches for {requester}". Meta: `sentAgo` ("2 min ago").
 * - Then <NoteBlock by="{mutual}'s note" text={note}/>.
 * - Actions row, 8px gap, 16px above, each button flex 1: Button tonal "Ignore" (opens
 *   the Ignore confirm), Button primary "Accept" with haptic (no confirm).
 *
 * role 'mutual' (Sam, 22):
 * - Avatar: the requester's face. Title "{requester} asks for an introduction". Meta,
 *   always: "Only you see who you might pick".
 * - Then one compact PersonRow per candidate (first has no divider): Avatar, first name,
 *   formatTagLine(tags), trailing Button sm primary "Vouch" with haptic, label
 *   "Vouch for {candidate}". Calls onVouch(candidate.id), which opens the Vouch confirm.
 * - Actions row, 16px above: Button tonal "Pass", flex 1 (opens the Pass confirm).
 *
 * `pending` dims nothing; it shows a spinner on the button whose answer is in flight.
 *
 * Used by: 22-Inbox, 23-VouchConfirm, 24-InboxPriya, 25-IgnoreConfirm, 30-InboxBusy,
 * 37-TipInbox, 50-Offline, 56-InboxPriyaDark.
 */
export type RequestPerson = { id: string; firstName: string; face: number };

export type RequestCardProps =
  | {
      role: 'target';
      mutual: RequestPerson;
      requester: Pick<RequestPerson, 'firstName'>;
      ask: string;
      note: string;
      sentAgo: string;
      onAccept: () => void;
      onIgnore: () => void;
      pending?: 'accept' | null;
    }
  | {
      role: 'mutual';
      requester: RequestPerson;
      ask: string;
      candidates: (RequestPerson & { tags: string[] })[];
      onVouch: (candidateId: string) => void;
      onPass: () => void;
    };

export function RequestCard(props: RequestCardProps) {
  const theme = useTheme();
  const target = props.role === 'target';
  const head = target
    ? {
        face: props.mutual.face,
        title: `${props.mutual.firstName} vouches for ${props.requester.firstName}`,
        meta: props.sentAgo,
      }
    : {
        face: props.requester.face,
        title: `${props.requester.firstName} asks for an introduction`,
        meta: 'Only you see who you might pick',
      };

  return (
    <View style={{ padding: theme.space[6], borderRadius: theme.radius.lg, backgroundColor: theme.colors.surfaceContainer }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: theme.space[3] }}>
        <Avatar face={head.face} size="md" />
        <View style={{ flex: 1, minWidth: 0 }}>
          <Text variant="heading">{head.title}</Text>
          <Text variant="caption" color="onSurfaceVariant">
            {head.meta}
          </Text>
        </View>
      </View>
      <Text variant="body" style={{ marginVertical: theme.space[4] }}>
        {props.ask}
      </Text>
      {props.role === 'target' ? (
        <>
          <NoteBlock by={`${props.mutual.firstName}'s note`} text={props.note} />
          <View style={{ flexDirection: 'row', gap: theme.space[2], marginTop: theme.space[4] }}>
            <Button label="Ignore" variant="tonal" onPress={props.onIgnore} style={{ flex: 1 }} />
            <Button
              label="Accept"
              haptic
              loading={props.pending === 'accept'}
              onPress={props.onAccept}
              style={{ flex: 1 }}
            />
          </View>
        </>
      ) : (
        <>
          {props.candidates.map((candidate, index) => (
            <PersonRow
              key={candidate.id}
              first={index === 0}
              compact
              leading={<Avatar face={candidate.face} size="md" />}
              title={candidate.firstName}
              subtitle={formatTagLine(candidate.tags)}
              // 22-Inbox draws the tag line on up to two lines (.mf-row__sub, no --one).
              subtitleOneLine={false}
              trailing={
                <Button
                  label="Vouch"
                  size="sm"
                  haptic
                  accessibilityLabel={`Vouch for ${candidate.firstName}`}
                  onPress={() => props.onVouch(candidate.id)}
                />
              }
            />
          ))}
          <View style={{ flexDirection: 'row', marginTop: theme.space[4] }}>
            <Button label="Pass" variant="tonal" onPress={props.onPass} style={{ flex: 1 }} />
          </View>
        </>
      )}
    </View>
  );
}
