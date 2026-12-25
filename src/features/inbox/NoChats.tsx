import { Avatar, Button, Card, Figure, heading, PersonRow, StatusText, TabScrollView, Text } from '@/components';
import { useTheme } from '@/theme';

import type { ChatsSegmentModel } from './useChatsSegment';

/** Smaller than an empty state's own picture: the people are what matters here. */
const FIGURE = 112;

/**
 * No chats yet, and people I have met (not drawn): the coffee scene, "No chats yet", what fills
 * this list, then the last few people I met, each with "Say hello", which opens our chat. No button
 * is filled: every one of them is as good as the next. A chat that did not open says so at the top
 * of the list.
 */
export function NoChats({ title, body, people, error }: NonNullable<ChatsSegmentModel['empty']>) {
  const { space } = useTheme();
  return (
    <TabScrollView>
      <Figure scene="coffee" height={FIGURE} style={{ alignSelf: 'center', marginTop: space[6] }} />
      <Text variant="screenTitle" align="center" {...heading(2)} style={{ marginTop: space[4] }}>
        {title}
      </Text>
      <Text variant="emptyBody" color="onSurfaceVariant" align="center" style={{ marginTop: space[2], paddingHorizontal: space[6] }}>
        {body}
      </Text>
      {error ? (
        <StatusText tone="danger" align="center" style={{ marginTop: space[4] }}>
          {error}
        </StatusText>
      ) : null}
      <Card padding="rows" style={{ marginTop: space[6] }}>
        {people.map((p, i) => (
          <PersonRow
            key={p.id}
            first={i === 0}
            leading={<Avatar face={p.face} />}
            title={p.firstName}
            trailing={
              <Button
                label={p.buttonLabel}
                accessibilityLabel={p.accessibilityLabel}
                variant="tonal"
                size="sm"
                loading={p.opening}
                onPress={p.open}
              />
            }
          />
        ))}
      </Card>
    </TabScrollView>
  );
}
