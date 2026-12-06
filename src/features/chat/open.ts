// Open my direct chat with a contact (met or introduced), creating it if missing. Used by
// the search Message pill (10), a profile's Message button (11), Say hello (17) and the
// Introduced contact screen.
import { useState } from 'react';

import { api } from '@/lib/backend';
import { errorText } from '@/lib/errors';
import { nav, routes } from '@/lib/nav';

/** Open the chat and go to it. Returns an error line, or null on success. */
export async function openDirectChat(contactId: string, before?: () => void): Promise<string | null> {
  try {
    const conversationId = await api.openDirectChat(contactId);
    before?.();
    nav.push(routes.chat(conversationId));
    return null;
  } catch (error) {
    return errorText(error, 'chat');
  }
}

export type OpenChatModel = {
  /** Opens the chat with this contact. `before` runs first (close a popup before navigating). */
  open: (contactId: string, before?: () => void) => void;
  /** The contact whose chat is opening (spinner on that button), or null. */
  pendingId: string | null;
  /** The line when the last open failed, or null. Cleared by the next open() or clearError(). */
  error: string | null;
  clearError: () => void;
};

export function useOpenDirectChat(): OpenChatModel {
  const [pendingId, setPendingId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  return {
    pendingId,
    error,
    clearError: () => setError(null),
    open: (contactId, before) => {
      if (pendingId) return;
      setPendingId(contactId);
      setError(null);
      void openDirectChat(contactId, before).then((e) => {
        setPendingId(null);
        setError(e);
      });
    },
  };
}
