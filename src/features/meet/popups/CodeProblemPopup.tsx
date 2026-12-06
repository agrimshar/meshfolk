import { useState } from 'react';

import { Button, Popup, Text } from '@/components';
import { useTheme } from '@/theme';

/**
 * "That code has expired" (48), and the same popup on Meet after a /c/<token> link that did
 * not work. Scan also uses it, without a title, for a scan that failed for another reason
 * (offline, server error): the line says what happened and "Scan again" is the next step.
 *
 * The words come from the hook (useScanner().expired, useMeet().expired, useScanner().error).
 */
export type CodeProblemPopupProps = {
  visible: boolean;
  /** "That code has expired"; null for a failure the frames do not draw. */
  title: string | null;
  body: string;
  /** "Scan again". */
  actionLabel: string;
  onAction: () => void;
  onClose: () => void;
};

type Content = Pick<CodeProblemPopupProps, 'title' | 'body' | 'actionLabel'>;

export function CodeProblemPopup({ visible, title, body, actionLabel, onAction, onClose }: CodeProblemPopupProps) {
  const theme = useTheme();
  // The hook clears its words on close; keep the last ones while the popup plays its exit.
  const [shown, setShown] = useState<Content>({ title, body, actionLabel });
  if (visible && (shown.title !== title || shown.body !== body || shown.actionLabel !== actionLabel)) {
    setShown({ title, body, actionLabel });
  }

  return (
    <Popup
      visible={visible}
      onClose={onClose}
      title={shown.title ?? undefined}
      body={shown.title ? shown.body : undefined}
      actions={<Button label={shown.actionLabel} block onPress={onAction} />}
    >
      {shown.title ? null : (
        // No title: the line sits where the title would, clear of the close button (.mf-popup__title padding).
        <Text
          variant="body"
          color="onSurfaceVariant"
          accessibilityRole="alert"
          style={{ paddingRight: theme.space[8], marginBottom: theme.space[6] }}
        >
          {shown.body}
        </Text>
      )}
    </Popup>
  );
}
