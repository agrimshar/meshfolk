import { describe, expect, it } from 'vitest';

import type { NextStep } from '@/lib/api.types';

import { stepVM } from './stepModel';

const now = new Date(2026, 11, 24, 9, 0);
const sam = { id: '1', first_name: 'Sam', avatar: 1 };
const priya = { id: '2', first_name: 'Priya', avatar: 2 };
const dev = { id: '3', first_name: 'Dev', avatar: 3 };
const step = (s: NextStep) => stepVM(s, now);

describe('stepVM', () => {
  it('says what happened, and one thing to do about it', () => {
    expect(step({ kind: 'link_ask', ref: 'a', person: { first_name: 'Nora', avatar: 4 } })).toMatchObject({
      title: 'Nora scanned your code', action: 'Answer', go: { to: 'scanned', id: 'a' },
    });
    const opened = { kind: 'opened', ref: 'c', person: priya, conversation_id: 'chat' } as const;
    expect(step({ ...opened, other: sam })).toMatchObject({
      title: 'Sam introduced you to Priya', action: 'Say hello', face: 2, go: { to: 'place', href: '/chat/chat' },
    });
    // Whoever introduced us is not in my network any more.
    expect(step({ ...opened, other: null })?.title).toBe('You were introduced to Priya');
    expect(step({ kind: 'thanks', ref: 'c', person: sam, other: priya, conversation_id: 'c' })).toMatchObject({
      title: 'Sam introduced you to Priya', action: 'Thank Sam', face: 1, go: { to: 'thank' },
    });
  });

  it('says "may" about a find: matching words is not knowing', () => {
    const found = { kind: 'ask_found', ref: 'f', person: sam, ask_id: 'k' } as const;
    expect(step({ ...found, direct: true })?.title).toBe('Sam may be able to help');
    expect(step({ ...found, direct: false })?.title).toBe('Sam may now know someone');
  });

  it('never tells what an ask says, or who an offer is about', () => {
    expect(step({ kind: 'answer_ask', ref: 'r', person: dev, request_id: 'r' })?.title).toBe('Dev asked you for help');
    expect(step({ kind: 'answer_offer', ref: 'r', person: dev, request_id: null })?.title).toBe('Dev wants to introduce you');
  });

  it('one card for everybody I met yesterday', () => {
    const met = (people: (typeof sam)[], ref = '2026-12-23') => step({ kind: 'met', ref, people });
    expect(met([priya])).toMatchObject({ title: 'You met Priya yesterday', face: 2, go: { href: '/person/2?write=1' } });
    expect(met([priya, sam])).toMatchObject({ title: 'You met Priya and Sam yesterday', face: null, go: { href: '/network/people' } });
    expect(met([priya, sam, dev])?.title).toBe('You met Priya and 2 others yesterday');
    expect(met([priya], '2026-12-20')?.title).toBe('You met Priya on Dec\u00a020');
    expect(met([])).toBeNull();
  });

  it('my ask has closed: the same words for every ending, without the ask', () => {
    const vm = step({ kind: 'ask_closed', ref: 'r', message: 'Who has fixed an old wooden boat?', tags: ['boats'] });
    expect(vm).toEqual({ kind: 'ask_closed', ref: 'r', face: null, title: 'Your ask has closed', action: 'See the ask', go: { to: 'asked', id: 'r' } });
  });

  it('cuts two long names sooner, so what happened stays readable beside them', () => {
    const [long, longer] = [{ ...sam, first_name: 'Maximiliana-Josephina' }, { ...priya, first_name: 'Bartholomew-James' }];
    const opened = { kind: 'opened', ref: 'c', person: longer, conversation_id: 'chat' } as const;
    expect(step({ ...opened, other: long })?.title).toBe('Maximiliana… introduced you to Bartholomew…');
    expect(step({ kind: 'met', ref: '2026-12-23', people: [long, longer] })?.title).toBe('You met Maximiliana… and Bartholomew… yesterday');
    // The thank-you itself has the whole names.
    expect(step({ kind: 'thanks', ref: 'c', person: long, other: longer, conversation_id: 'c' })?.go).toMatchObject({ thanks: { introducer: long, other: longer } });
  });

  it('cuts a very long name, and shows nothing for a kind it does not know', () => {
    const long = { ...sam, first_name: 'Maximiliano-Alexander-Bartholomew' };
    expect(step({ kind: 'answer_ask', ref: 'r', person: long, request_id: 'r' })?.title).toBe('Maximiliano-Alexa… asked you for help');
    expect(step({ kind: 'dance', ref: 'x' } as unknown as NextStep)).toBeNull();
  });
});
