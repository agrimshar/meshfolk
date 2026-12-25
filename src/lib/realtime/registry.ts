// Who handles what arrives live. A new feature is one file (types.ts says what it returns) and
// one line here.
import { accounts } from './accounts';
import { chats } from './chats';
import { codes } from './codes';
import { connections } from './connections';
import { introductions } from './introductions';
import { nextStep } from './nextStep';
import type { LiveDomain } from './types';

export const liveDomains: readonly LiveDomain[] = [connections, codes, introductions, chats, accounts, nextStep];
