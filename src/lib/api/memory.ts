import { savedNote, story, type StoryFact } from '../contract/memory.ts';
import type { Uuid } from '../contract/schema.ts';
import { type ApiContext, unwrap } from './context.ts';

/** Remember people: my private line about someone, and our story. */
export function memoryApi({ client }: ApiContext) {
  return {
    /**
     * Onboarded. My private line about someone in my network, at most NOTE_MAX (280) characters.
     * '' deletes it. Returns the line as it is kept: trimmed, line breaks as spaces. Only I ever
     * see it, and it goes when they leave my network. Not in my network: not_allowed. Too long:
     * invalid_input. Safe to repeat. Never give it to the AI drafts.
     */
    async setNote(contactId: Uuid, body: string): Promise<string | null> {
      // Half an emoji (cut by a length limit) or a null character is not valid text for the
      // server, and its error would quote the line in a log. (With /u, only a half matches.)
      const clean = body.replace(/[\0\uD800-\uDFFF]/gu, '');
      return unwrap('set_note', savedNote, client.rpc('set_note', { p_contact: contactId, p_body: clean }));
    },

    /** Onboarded. The dated facts someone in my network and I share, oldest first. Not in my network: not_allowed. */
    async getStory(contactId: Uuid): Promise<StoryFact[]> {
      return unwrap('get_story', story, client.rpc('get_story', { p_contact: contactId }));
    },
  };
}
