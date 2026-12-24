import { View } from 'react-native';

import { useFontScale, useTheme } from '@/theme';

import { Avatar } from './Avatar';
import { Button, ButtonRow } from './Button';
import { CardGround } from './ground';
import { heading } from './heading';
import { JoinedFaces } from './JoinedFaces';
import { StatusText } from './StatusText';
import { Text } from './Text';

/**
 * One request that needs my answer, whole, in Inbox. A card on the paper: `surface-container`,
 * `radius-lg`, padding 24. The asker never sees it (their asks are AskedRow).
 *
 * role 'mutual': somebody asks me.
 * - Head: <Avatar size="md">, then the title "Agrim asks you" (<Text variant="heading">, a heading
 *   for screen readers) over `answerBy` ("Answer by Thursday", bodySmall). At large text the face
 *   stands above them.
 * - The ask, whole, as <Text variant="body">.
 * - "Introduce someone", primary, across the card. Under it "I can help" and "Pass", tonal, side by
 *   side (ButtonRow: one under the other at large text). One filled button at every width.
 *
 * role 'target': somebody wants me to meet a person.
 * - The two of them, joined by a thread (JoinedFaces with names), then the title "Sam wants you to
 *   meet Agrim" (label).
 * - Sam's note comes first and is the largest text of the card: serif (popupTitle) up to 90
 *   characters, sectionHead beyond, so a long note stays a note. Then what Agrim wrote, quieter,
 *   under "Agrim wrote", and `answerBy`.
 * - "Not now" (tonal) and "Meet Agrim" (primary), in a ButtonRow.
 *
 * `sending` spins the button whose answer is on its way and holds the others. `queued` stands in
 * place of the buttons once the answer waits for the network.
 */
export type RequestPerson = { id: string; firstName: string; face: number };

export type RequestCardProps = {
  id: string;
  title: string;
  answerBy: string | null;
  ask: string;
  sending: 'accept' | 'help' | null;
  queued: string | null;
} & (
  | { role: 'mutual'; requester: RequestPerson; onIntroduce: () => void; onHelp: () => void; onPass: () => void }
  | { role: 'target'; mutual: RequestPerson; requester: RequestPerson; note: string; onMeet: () => void; onNotNow: () => void }
);

/** Longer than this, a note in the serif fills a small phone by itself. */
const LARGE_NOTE = 90;

export function RequestCard(props: RequestCardProps) {
  const theme = useTheme();
  const { space } = theme;
  return (
    <View style={{ padding: space[6], borderRadius: theme.radius.lg, backgroundColor: theme.colors.surfaceContainer }}>
      <CardGround>{props.role === 'mutual' ? <AskedOfMe {...props} /> : <SomeoneToMeet {...props} />}</CardGround>
    </View>
  );
}

function AskedOfMe(props: Extract<RequestCardProps, { role: 'mutual' }>) {
  const { space, layout } = useTheme();
  const large = useFontScale() >= layout.largeText;
  return (
    <>
      <View style={large ? { gap: space[2], alignItems: 'flex-start' } : { flexDirection: 'row', alignItems: 'center', gap: space[3] }}>
        <Avatar face={props.requester.face} size="md" />
        <View style={large ? null : { flex: 1, minWidth: 0 }}>
          <Text variant="heading" {...heading(3)}>
            {props.title}
          </Text>
          <AnswerBy line={props.answerBy} />
        </View>
      </View>
      <Text variant="body" style={{ marginVertical: space[4] }}>
        {props.ask}
      </Text>
      {props.queued ? (
        <StatusText variant="body">{props.queued}</StatusText>
      ) : (
        <View style={{ gap: space[2] }}>
          <Button label="Introduce someone" block disabled={props.sending !== null} onPress={props.onIntroduce} />
          <ButtonRow>
            <Button
              label="I can help"
              variant="tonal"
              block
              loading={props.sending === 'help'}
              onPress={props.onHelp}
              style={{ flex: 1 }}
            />
            <Button label="Pass" variant="tonal" block disabled={props.sending !== null} onPress={props.onPass} style={{ flex: 1 }} />
          </ButtonRow>
        </View>
      )}
    </>
  );
}

function SomeoneToMeet(props: Extract<RequestCardProps, { role: 'target' }>) {
  const { space } = useTheme();
  const { mutual, requester } = props;
  return (
    <>
      <View style={{ alignItems: 'center' }}>
        <JoinedFaces
          first={{ face: mutual.face, name: mutual.firstName }}
          second={{ face: requester.face, name: requester.firstName }}
          seed={props.id}
          names
        />
      </View>
      <Text variant="label" color="onSurfaceVariant" {...heading(3)} style={{ marginTop: space[5] }}>
        {props.title}
      </Text>
      <Text variant={props.note.length <= LARGE_NOTE ? 'popupTitle' : 'sectionHead'} style={{ marginTop: space[1] }}>
        {props.note}
      </Text>
      <Text variant="label" color="onSurfaceVariant" style={{ marginTop: space[5] }}>
        {`${requester.firstName} wrote`}
      </Text>
      <Text variant="body" style={{ marginTop: space[1] }}>
        {props.ask}
      </Text>
      {props.queued ? (
        <StatusText variant="body" style={{ marginTop: space[5] }}>
          {props.queued}
        </StatusText>
      ) : (
        <>
          <ButtonRow style={{ marginTop: space[5] }}>
            <Button label="Not now" variant="tonal" block disabled={props.sending !== null} onPress={props.onNotNow} style={{ flex: 1 }} />
            <Button
              label={`Meet ${requester.firstName}`}
              block
              haptic
              loading={props.sending === 'accept'}
              onPress={props.onMeet}
              style={{ flex: 1 }}
            />
          </ButtonRow>
          <View style={{ marginTop: space[3], alignItems: 'center' }}>
            <AnswerBy line={props.answerBy} />
          </View>
        </>
      )}
    </>
  );
}

function AnswerBy({ line }: { line: string | null }) {
  return line ? (
    <Text variant="bodySmall" color="onSurfaceVariant">
      {line}
    </Text>
  ) : null;
}
