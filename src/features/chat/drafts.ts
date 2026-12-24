// What I was writing, by chat, so leaving a chat for a moment loses nothing. In memory only: it is
// gone after a restart, and at sign-out (src/lib/store.ts).
import { createStore, useStore } from '@/lib/store';

const drafts = createStore<Readonly<Record<string, string>>>({});

/** Undefined until I touch the composer of this chat. */
export function useDraft(conversationId: string): string | undefined {
  return useStore(drafts)[conversationId];
}

export function setDraft(conversationId: string, text: string) {
  drafts.set((all) => ({ ...all, [conversationId]: text }));
}
