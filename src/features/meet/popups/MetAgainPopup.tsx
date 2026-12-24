import { Avatar, Button, Popup, Text } from '@/components';
import { useTheme } from '@/theme';

import type { MeetPopup } from '../useMeetPopups';

/**
 * Good to see you again: on both phones, after a scan or a bump of someone I know already. Their
 * face, the day we last met, "Done" (filled) and "Message". A second time on one day records
 * nothing: then the title is "You're already connected with Priya" and there is no day.
 *
 * The other person may be looking at this screen: nothing private, nothing about other people.
 */
export function MetAgainPopup({ popup, visible }: { popup: Extract<MeetPopup, { kind: 'again' }>; visible: boolean }) {
  const theme = useTheme();
  const { person, message, close } = popup;
  return (
    <Popup
      visible={visible}
      onClose={close}
      dismissable={!message.pending}
      title={person.title}
      header={<Avatar face={person.face} size="lg" style={{ alignSelf: 'center', marginTop: theme.space[2], marginBottom: theme.space[4] }} />}
      error={message.error}
      actions={
        <>
          <Button label={person.doneLabel} block onPress={close} />
          <Button
            label={person.messageLabel}
            accessibilityLabel={person.messageAccessibilityLabel}
            variant="text"
            block
            loading={message.pending}
            onPress={message.onPress}
          />
        </>
      }
    >
      <Text variant="body" color="onSurfaceVariant" style={{ marginTop: theme.space[2], marginBottom: theme.space[6] }}>
        {person.line}
      </Text>
    </Popup>
  );
}
