import { useState } from 'react';

import { Button, Popup, StatusText } from '@/components';
import { useTheme } from '@/theme';

/**
 * Scan: "That code has expired" (48). Without a title for a scan that failed for another reason
 * (offline, server error): the line says what happened and "Scan again" is the next step. The
 * words come from useScanner().problem.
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
      accessibilityLabel={shown.body}
      body={shown.title ? shown.body : undefined}
      actions={<Button label={shown.actionLabel} block onPress={onAction} />}
    >
      {shown.title ? null : (
        // No title: the line sits where the title would, clear of the close button (.mf-popup__title padding).
        <StatusText variant="body" urgent style={{ paddingRight: theme.space[8], marginBottom: theme.space[6] }}>
          {shown.body}
        </StatusText>
      )}
    </Popup>
  );
}
