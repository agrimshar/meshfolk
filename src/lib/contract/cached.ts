// The saved query cache against today's schemas. After an app update a saved row can lack a
// field that a screen now reads; such a row is dropped on restore and fetched again.
//
// One line for each first word of a query key (src/lib/queryKeys.ts). A key without a line is
// dropped too: nothing unchecked is ever rendered. cached.test.ts fails until a new key has one.
//
// `null` keeps a key off the device: my live code (F21: it could show after it died), the next step
// (true only when it was asked for: it could name someone I blocked since), and what answers words as
// they are typed (searches, AI drafts and suggestions): one row for every text, stale by the next day.
import { chatDetail, chatList, messages } from './chats.ts';
import { fitsSchema } from './check.ts';
import { linkAsks, myLinkAskOrNone } from './connect.ts';
import { inboxIntroductions, introductions, openThanksList } from './introduce.ts';
import { story } from './memory.ts';
import { contactProfile, network } from './network.ts';
import { keptAsks } from './nextStep.ts';
import { notificationSettings } from './notifications.ts';
import { tags } from './people.ts';
import { myProfileOrNone } from './profile.ts';
import { askStatus, inbox, vouchCandidates } from './requests.ts';
import { blockedPeople } from './safety.ts';
import { list, object, type Schema } from './schema.ts';
import { listVersions } from './versions.ts';

/** Null: this key is never saved, so a saved row is never kept. */
type Cached = Schema<unknown> | null;

const cached: Record<string, Cached | ((key: readonly unknown[]) => Cached)> = {
  profile: (key) => (key[1] === 'me' ? myProfileOrNone : contactProfile),
  network,
  story,
  'qr-token': null,
  'link-asks': linkAsks,
  'my-link-ask': myLinkAskOrNone,
  search: null,
  'search-ai-tags': null,
  inbox,
  'past-requests': inbox,
  'inbox-introductions': inboxIntroductions,
  introductions,
  'open-thanks': openThanksList,
  'kept-asks': keptAsks,
  'next-step': null,
  'vouch-candidates': vouchCandidates,
  draft: null,
  'bio-tags': null,
  chats: chatList,
  conversation: chatDetail,
  // An infinite query: its page params are numbers, or null for the first page.
  messages: object({ pages: list(messages), pageParams: list(anything()) }),
  blocked: blockedPeople,
  'notification-settings': notificationSettings,
  'ask-status': askStatus,
  'ask-topics': tags,
  'suggested-asks': null,
  versions: listVersions,
};

function anything(): Schema<unknown> {
  return { expected: 'anything', read: (value) => value };
}

function schemaOf(queryKey: readonly unknown[]): Cached {
  const name = String(queryKey[0]);
  const entry = Object.hasOwn(cached, name) ? cached[name] : null;
  return typeof entry === 'function' ? entry(queryKey) : entry;
}

/** Whether the rows of this key are kept on the device at all. */
export function isKept(queryKey: readonly unknown[]): boolean {
  return schemaOf(queryKey) !== null;
}

/**
 * What a restored cache row may show: `data` as saved, or undefined when it does not fit the
 * schema of its key any more (drop the row). Never throws.
 */
export function parseCached(queryKey: readonly unknown[], data: unknown): unknown {
  const schema = schemaOf(queryKey);
  return schema && fitsSchema(schema, data) ? data : undefined;
}
