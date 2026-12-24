import type { ReactNode } from 'react';

import { Button } from './Button';
import { Popup } from './Popup';

export type ConfirmPopupProps = {
  visible: boolean;
  /** The way out: close button, scrim, cancel button. Does nothing else. */
  onClose: () => void;
  /** The question. "Ignore this introduction?", "Vouch for Agrim to Priya?", "Block Sam?" */
  title: string;
  /** What the other people will see, and "This cannot be undone." where true. */
  body: string;
  /** Repeats the verb from the title: "Ignore", "Vouch for Agrim", "Block", "Leave chat". Never "OK" or "Yes". */
  confirmLabel: string;
  onConfirm: () => void;
  /**
   * danger for what cannot be undone and takes something of your own away: Block, Leave chat,
   * Delete chat, Delete account. ink for an answer that closes a request: Ignore, Pass (no
   * alarm for saying no). primary for one that gives: Vouch, Connect. @default 'ink'
   */
  confirmVariant?: 'danger' | 'ink' | 'primary';
  /** The text button under it: "Keep it" (Ignore), "Not yet" (Vouch, Pass), "Cancel" (Block, Leave chat). */
  cancelLabel: string;
  /** Between the body and the buttons: the Vouch note draft field. */
  children?: ReactNode;
  /** Why the action did not go through, right above the buttons, announced. The popup stays open. */
  error?: string | null;
  /** Light haptic on confirm. Default: the Button rule (on for primary, off for the rest). */
  confirmHaptic?: boolean;
  /** The confirm is in flight: spinner on the confirm button, scrim and Android back stop closing. */
  loading?: boolean;
};

/**
 * A confirm popup (Popup README): only for actions that cannot be undone. Vouching,
 * passing, ignoring, blocking, leaving a group chat. Nothing else may put a popup
 * between a person and an action.
 *
 * Layout: title, body, optional children, then two stacked full-width buttons: the
 * action, then the way out as a text button. Enter presses only a `primary` confirm.
 *
 * @example
 * <ConfirmPopup visible={open} onClose={close} title="Ignore this introduction?"
 *   body="Agrim and Sam will only see that the request closed. This cannot be undone."
 *   confirmLabel="Ignore" cancelLabel="Keep it" onConfirm={ignore} />
 */
export function ConfirmPopup({
  visible,
  onClose,
  title,
  body,
  confirmLabel,
  onConfirm,
  confirmVariant = 'ink',
  cancelLabel,
  children,
  error,
  confirmHaptic,
  loading = false,
}: ConfirmPopupProps) {
  return (
    <Popup
      visible={visible}
      onClose={onClose}
      title={title}
      body={body}
      dismissable={!loading}
      error={error}
      actions={
        <>
          <Button
            label={confirmLabel}
            variant={confirmVariant}
            block
            haptic={confirmHaptic}
            loading={loading}
            onPress={onConfirm}
          />
          <Button label={cancelLabel} variant="text" block disabled={loading} onPress={onClose} />
        </>
      }
    >
      {children}
    </Popup>
  );
}
