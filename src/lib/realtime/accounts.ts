// Deleted accounts send no event of their own; an open group chat hears "read" and looks again.
// Mine, deleted on another device: a catch-up answers unauthenticated and the app signs out within
// a minute (index.ts). Someone else's: the network, Inbox and Chats lists change; the details of a
// chat on screen (its members, and when they last read it) are in no version, so every catch-up
// looks.
import { queryKeys } from '../queryKeys';
import type { LiveDomain } from './types';

export const accounts: LiveDomain = ({ client }) => ({
  onCatchUp: () => void client.invalidateQueries({ queryKey: queryKeys.conversationAll, refetchType: 'active' }),
});
