// The first words of a chat: two short openers that only fill the composer, a wave that sends one
// line, and the first hello to somebody I have just met. Pure.
import type { ChatDetail, ConnectionKind, IsoDateTime, Message } from '@/lib/api.types';
import { DAY } from '@/lib/format';
import { formatTag } from '@/lib/tags';

import { midSentence } from '../network/askModel';

const WAVE = '👋';

export type Wave = {
  /** On the button: "Wave to Priya". */
  label: string;
  /** What it sends, as an ordinary message: "👋 Hi Priya". */
  text: string;
};

export type Starters = { openers: string[]; wave: Wave | null };

export function waveTo(name: string): Wave {
  return { label: `Wave to ${name}`, text: `${WAVE} Hi ${name}` };
}

export function isWave(body: string): boolean {
  return body.trimStart().startsWith(WAVE);
}

/** The ask that led to an introduction, as far as this phone knows it. */
export type Ask = { tags: readonly string[] };

/**
 * Two things to say first. The one who asked says what it is about; the one who said yes asks back.
 * Without an ask (somebody introduced us of their own accord) we have the introducer in common.
 */
export function openersFor(input: {
  role: 'requester' | 'target';
  /** Whom I was introduced to. */
  name: string;
  introducer: string | undefined;
  ask: Ask | null;
}): string[] {
  const { role, name, introducer, ask } = input;
  if (!ask) {
    return [
      introducer ? `Hi ${name}, how do you know ${introducer}?` : `Hi ${name}, good to meet you here.`,
      'What are you working on at the moment?',
    ];
  }
  const topic = ask.tags[0] ? midSentence(formatTag(ask.tags[0])) : null;
  if (role === 'requester') {
    return [
      topic ? `Hi ${name}, could I ask you about ${topic}?` : `Hi ${name}, can I tell you what I am looking for?`,
      'Do you have time for a short call this week?',
    ];
  }
  return [
    topic ? `Hi ${name}, what would you like to know about ${topic}?` : `Hi ${name}, how can I help?`,
    'When would suit you for a short call?',
  ];
}

type Written = Pick<Message, 'kind' | 'sender_id' | 'body'>;

/**
 * What an introduction chat offers before I have written: openers and a wave while the other person
 * has not written either; a wave back while a wave is all they sent; then nothing, since there is
 * something to answer. Never for the introducer, or when the other person left.
 */
export function introStarters(input: {
  detail: Pick<ChatDetail, 'me' | 'members'>;
  /** All messages of the chat. */
  messages: readonly Written[];
  myId: string | undefined;
  ask: Ask | null;
}): Starters | null {
  const { detail, messages, myId, ask } = input;
  const { role } = detail.me;
  if (role !== 'requester' && role !== 'target') return null;
  const other = detail.members.find((m) => m.role === (role === 'requester' ? 'target' : 'requester'));
  if (!other || other.left_at) return null;
  const written = messages.filter((m) => m.kind === 'text');
  if (written.some((m) => m.sender_id === myId)) return null;
  const theirs = written.filter((m) => m.sender_id === other.id);
  const wave = waveTo(other.first_name);
  if (theirs.length > 0) return theirs.every((m) => isWave(m.body)) ? { openers: [], wave } : null;
  const introducer = detail.members.find((m) => m.role === 'introducer')?.first_name;
  return { openers: openersFor({ role, name: other.first_name, introducer, ask }), wave };
}

/**
 * A direct chat that "I can help" opened: until one of us writes, the ask stands alone in it. Two
 * things to say next, for the one who can help and for the one who asked. Null in any other chat.
 * `messages`: newest first.
 */
export function helpStarters(messages: readonly Written[], myId: string | undefined): Starters | null {
  const [ask] = messages;
  if (ask?.kind !== 'intro') return null;
  return {
    openers:
      ask.sender_id === myId
        ? ['Thank you. When could we talk?', 'Thank you. A bit more about it:']
        : ['Happy to help. When could we talk?', 'Can you tell me a bit more about it?'],
    wave: null,
  };
}

/** Met this lately, the first message is about having met. */
const FRESH = 3 * DAY;

/**
 * An empty direct chat. With somebody I have just met the composer starts with the frame's words
 * (18); with anybody else there is a wave.
 */
export function firstHello(
  name: string,
  contact: { kind: ConnectionKind; connected_at: IsoDateTime } | undefined,
  now: Date = new Date(),
): { prefill: string; wave: Wave | null } {
  const justMet = contact?.kind === 'met' && now.getTime() - Date.parse(contact.connected_at) < FRESH;
  return justMet ? { prefill: `Hi ${name}, great to meet you!`, wave: null } : { prefill: '', wave: waveTo(name) };
}
