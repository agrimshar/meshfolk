import { View } from 'react-native';

import { formatTagLine } from '@/lib/tags';
import { useTheme } from '@/theme';

import { Avatar } from './Avatar';
import { Button } from './Button';
import { NoteBlock } from './NoteBlock';
import { PersonRow } from './PersonRow';
import { Text } from './Text';
import { ToggleButton } from './ToggleButton';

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
 * role 'mutual' (Sam, 22; fixes F26: up to 3 people):
 * - Avatar: the requester's face. Title "{requester} asks for an introduction". Meta,
 *   always: "Only you see who you might pick".
 * - Then one compact PersonRow per candidate (first has no divider): Avatar, first name,
 *   formatTagLine(tags), trailing <ToggleButton label "Vouch"> (filled while picked),
 *   label "Vouch for {candidate}". Calls onToggle(candidate.id); the hook keeps `picked`
 *   (at most 3; a 4th tap shows the toast "Pick up to 3").
 * - Actions, a column, 8px gap, 16px above: Button primary block `vouchLabel` ("Vouch for
 *   Agrim", "Vouch for Agrim (2)"), disabled until someone is picked, light haptic; it
 *   calls onVouch(), which opens the Vouch confirm. Then Button tonal block "Pass" (opens
 *   the Pass confirm). No candidates: only Pass.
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
      /** The candidates picked so far, by id (fixes F26). */
      picked: readonly string[];
      onToggle: (candidateId: string) => void;
      /** "Vouch for Agrim", or "Vouch for Agrim (2)" with more than one picked. */
      vouchLabel: string;
      /** Opens the Vouch confirm for everyone picked. */
      onVouch: () => void;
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
                <ToggleButton
                  label="Vouch"
                  checked={props.picked.includes(candidate.id)}
                  accessibilityLabel={`Vouch for ${candidate.firstName}`}
                  onToggle={() => props.onToggle(candidate.id)}
                />
              }
            />
          ))}
          <View style={{ gap: theme.space[2], marginTop: theme.space[4] }}>
            {props.candidates.length > 0 ? (
              <Button label={props.vouchLabel} block disabled={props.picked.length === 0} onPress={props.onVouch} />
            ) : null}
            <Button label="Pass" variant="tonal" block onPress={props.onPass} />
          </View>
        </>
      )}
    </View>
  );
}
