import { View } from 'react-native';

import { Button, IntroChain, JoinedFaces, Popup, StatusText, Text } from '@/components';
import { useTheme } from '@/theme';

import { useRequestPopup } from '../useRequestPopup';

export type RequestPopupProps = {
  visible: boolean;
  requestId: string;
  onClose: () => void;
};

/**
 * One of my own asks, opened from its row in Inbox or in Past requests, or from the "Asked" pill
 * of a person. My words, whole, and the next step for how it stands:
 * - waiting: "Stop waiting", then a confirm in the same popup;
 * - a yes: "Open chat";
 * - closed, however it ended: "Ask someone else" (the words come along) and "Keep looking".
 */
export function RequestPopup({ visible, requestId, onClose }: RequestPopupProps) {
  const theme = useTheme();
  const m = useRequestPopup({ requestId, onClose });
  const { copy, request } = m;

  if (m.step === 'confirm') {
    return (
      <Popup
        visible={visible}
        onClose={onClose}
        title={copy.confirmTitle}
        body={copy.confirmBody}
        showClose={false}
        dismissable={!m.cancelling}
        focusKey="confirm"
        error={m.error}
        actions={
          <>
            <Button label={copy.confirm} variant="ink" block loading={m.cancelling} onPress={m.confirmCancel} />
            <Button label={copy.keep} variant="text" block disabled={m.cancelling} onPress={m.keep} />
          </>
        }
      />
    );
  }

  return (
    <Popup
      visible={visible}
      onClose={onClose}
      title={m.title}
      titleSize="lg"
      header={
        request?.target ? (
          <JoinedFaces
            first={{ face: m.myFace, name: '' }}
            second={{ face: request.target.face, name: request.target.firstName }}
            seed={requestId}
            style={{ marginBottom: theme.space[4] }}
          />
        ) : request ? (
          <IntroChain myFace={m.myFace} mutualFace={request.mutual.face} mutualName={request.mutual.firstName} asked />
        ) : undefined
      }
      focusKey="view"
      actions={
        m.actions.length > 0 ? (
          <>
            {m.actions.map((action, i) => (
              <Button key={action.label} label={action.label} variant={action.variant ?? (i === 0 ? 'primary' : 'text')} block onPress={action.onPress} />
            ))}
          </>
        ) : undefined
      }
    >
      {request ? (
        <View style={{ marginTop: theme.space[2], marginBottom: theme.space[6], gap: theme.space[3] }}>
          <Text variant="body">{request.ask}</Text>
          {request.line ? (
            <Text variant="label" color="onSurfaceVariant">
              {request.line}
            </Text>
          ) : null}
        </View>
      ) : (
        <View style={{ height: theme.space[14] }}>
          <StatusText spokenOnly>Loading</StatusText>
        </View>
      )}
    </Popup>
  );
}
