// The `ai` function's rules, run in process against a stubbed OpenRouter (a fake fetch).
// ai.test.ts runs the same code inside the real edge runtime.
import { describe, expect, it } from 'vitest';
import { normalizeTag as appNormalizeTag, isTagValid } from '../../src/lib/tagRule.ts';
import {
  handle,
  LIMITS,
  normalizeTag,
  parseRequest,
  promptFor,
  TIMEOUT_MS,
  unfence,
  type AiRequest,
  type Deps,
} from '../../supabase/functions/ai/core.ts';

interface Call {
  url: string;
  init: RequestInit;
  body: { model: string; messages: { role: string; content: string }[]; response_format: unknown };
}

/** A fake OpenRouter: `reply` gives the assistant message content, or a Response. */
function stub(reply: (call: Call) => string | Response | Promise<string | Response>) {
  const calls: Call[] = [];
  const fakeFetch = (async (url: string, init: RequestInit) => {
    const call: Call = { url, init, body: JSON.parse(String(init.body)) };
    calls.push(call);
    const out = await reply(call);
    if (out instanceof Response) return out;
    return new Response(JSON.stringify({ choices: [{ message: { role: 'assistant', content: out } }] }), {
      status: 200,
      headers: { 'content-type': 'application/json' },
    });
  }) as unknown as typeof fetch;
  return { fetch: fakeFetch, calls };
}

function deps(
  fetchImpl: typeof fetch,
  extra: Partial<Deps['model']> & { networkTags?: Deps['networkTags']; allowCall?: Deps['allowCall'] } = {},
): Deps {
  const { networkTags, allowCall, ...model } = extra;
  return {
    model: { apiKey: 'test-key', model: 'test/model', baseUrl: 'http://fake.test/api/v1', fetch: fetchImpl, timeoutMs: TIMEOUT_MS, ...model },
    allowCall: allowCall ?? (async () => true),
    networkTags: networkTags ?? (async () => ['angel-investing', 'fundraising', 'product-design']),
  };
}

const bio: AiRequest = { action: 'tags_from_bio', sentence: 'I help founders with pitch decks.' };
const ask: AiRequest = { action: 'tags_from_ask', ask: 'I need help raising a seed round' };
const intro: AiRequest = { action: 'draft_intro', ask: 'I need help raising a seed round', mutual_first_name: 'Sam' };
const vouch: AiRequest = { action: 'draft_vouch', ask: 'I need help raising a seed round', requester_first_name: 'Agrim', target_first_name: 'Priya' };
const speech: AiRequest = { action: 'bio_from_speech', transcript: 'um so I help founders with uh pitch decks and fundraising' };
const asks: AiRequest = { action: 'suggest_asks', mutual_first_name: 'Sam', tags: ['fundraising', 'venture-capital'], sentence: 'I build data pipelines.' };

describe('input limits', () => {
  it('accepts each action at its limits and collapses white space', () => {
    expect(parseRequest({ action: 'tags_from_bio', sentence: '  a\n\tb  ' })).toEqual({ action: 'tags_from_bio', sentence: 'a b' });
    expect(parseRequest({ action: 'tags_from_bio', sentence: 'x'.repeat(LIMITS.sentence) })).not.toBeNull();
    expect(parseRequest({ action: 'tags_from_ask', ask: 'x'.repeat(LIMITS.ask) })).not.toBeNull();
    expect(parseRequest({ ...intro, mutual_first_name: 'x'.repeat(LIMITS.firstName) })).not.toBeNull();
    expect(parseRequest(vouch)).toEqual(vouch);
  });

  it('rejects what is over a limit, empty, the wrong type, or unknown', () => {
    for (const body of [
      null, [], 'tags_from_bio', {}, { action: 'other' },
      { action: 'tags_from_bio', sentence: 'x'.repeat(LIMITS.sentence + 1) },
      { action: 'tags_from_bio', sentence: '   ' },
      { action: 'tags_from_bio', sentence: 42 },
      { action: 'tags_from_ask', ask: 'x'.repeat(LIMITS.ask + 1) },
      { action: 'tags_from_ask' },
      { ...intro, mutual_first_name: 'x'.repeat(LIMITS.firstName + 1) },
      { action: 'draft_intro', ask: 'help' },
      { ...vouch, target_first_name: '' },
      { action: 'draft_vouch', ask: 'help', requester_first_name: 'A' },
    ]) {
      expect(parseRequest(body), JSON.stringify(body)).toBeNull();
    }
  });
});

describe('bio_from_speech and suggest_asks input (fixes F5, F23)', () => {
  it('accepts each at its limits; the sentence is optional', () => {
    expect(parseRequest({ action: 'bio_from_speech', transcript: 'x'.repeat(LIMITS.transcript) })).not.toBeNull();
    expect(parseRequest({ action: 'bio_from_speech', transcript: ' a\n b ' })).toEqual({ action: 'bio_from_speech', transcript: 'a b' });
    expect(parseRequest(asks)).toEqual(asks);
    const tags = Array.from({ length: LIMITS.topicsMax }, (_, i) => `topic-${i}`);
    expect(parseRequest({ action: 'suggest_asks', mutual_first_name: 'Sam', tags })).toEqual({ action: 'suggest_asks', mutual_first_name: 'Sam', tags, sentence: null });
    for (const sentence of [null, '', '   ']) {
      expect(parseRequest({ action: 'suggest_asks', mutual_first_name: 'Sam', tags: ['x'], sentence })).toMatchObject({ sentence: null });
    }
  });

  it('rejects what is over a limit, empty, the wrong type, or not a stored tag', () => {
    for (const body of [
      { action: 'bio_from_speech', transcript: 'x'.repeat(LIMITS.transcript + 1) },
      { action: 'bio_from_speech', transcript: '  ' },
      { action: 'bio_from_speech' },
      { action: 'suggest_asks', mutual_first_name: 'Sam', tags: [] },
      { action: 'suggest_asks', mutual_first_name: 'Sam', tags: Array.from({ length: LIMITS.topicsMax + 1 }, (_, i) => `t-${i}`) },
      { action: 'suggest_asks', mutual_first_name: 'Sam', tags: ['Fundraising'] },
      { action: 'suggest_asks', mutual_first_name: 'Sam', tags: ['a', 'a'] },
      { action: 'suggest_asks', mutual_first_name: 'Sam', tags: [42] },
      { action: 'suggest_asks', mutual_first_name: 'Sam', tags: 'fundraising' },
      { action: 'suggest_asks', mutual_first_name: '', tags: ['x'] },
      { action: 'suggest_asks', mutual_first_name: 'Sam', tags: ['x'], sentence: 'x'.repeat(LIMITS.sentence + 1) },
      { action: 'suggest_asks', mutual_first_name: 'Sam', tags: ['x'], sentence: 42 },
    ]) {
      expect(parseRequest(body), JSON.stringify(body)).toBeNull();
    }
  });

  it('sends the transcript, or the first name, the tags and my sentence; nothing else', () => {
    expect(promptFor(speech)[1].content).toBe('um so I help founders with uh pitch decks and fundraising');
    const [system, user] = promptFor(asks);
    expect(system.content).toContain('Sam');
    expect(system.content).toContain('Topics: ["fundraising","venture-capital"]');
    expect(user.content).toBe('I build data pipelines.');
    expect(promptFor({ ...asks, sentence: null } as AiRequest)[1].content).toBe('No sentence.');
    expect(Object.keys(asks).sort()).toEqual(['action', 'mutual_first_name', 'sentence', 'tags']);
  });

  it('bio_from_speech: a cleaned bio of at most 120 characters, with checked tags that may be empty', async () => {
    const fake = stub(() => '{"bio":"  I help founders with pitch decks and fundraising.\\u0000 ","tags":["Pitch Decks","fundraising","x!y"]}');
    expect(await handle(speech, deps(fake.fetch))).toEqual({
      status: 'ok',
      bio: 'I help founders with pitch decks and fundraising.',
      tags: ['pitch-decks', 'fundraising'],
    });
    const noTags = stub(() => '{"bio":"I help founders."}');
    expect(await handle(speech, deps(noTags.fetch))).toEqual({ status: 'ok', bio: 'I help founders.', tags: [] });
    for (const reply of ['{"bio":""}', JSON.stringify({ bio: 'x'.repeat(LIMITS.sentence + 1), tags: ['a'] }), '{"text":"I help founders."}', '{"bio":42}']) {
      const bad = stub(() => reply);
      expect(await handle(speech, deps(bad.fetch)), reply).toEqual({ status: 'unavailable' });
    }
  });

  it('suggest_asks: 1 to 3 cleaned asks of at most 60 characters, repeats dropped', async () => {
    const fake = stub(() => JSON.stringify({
      asks: ['Someone who has raised a seed round', 'someone who has raised a seed round', 'x'.repeat(LIMITS.suggestedAsk + 1), '', 42, 'A VC who reads pitch decks', 'Someone in fintech', 'A fourth one'],
    }));
    expect(await handle(asks, deps(fake.fetch))).toEqual({
      status: 'ok',
      asks: ['Someone who has raised a seed round', 'A VC who reads pitch decks', 'Someone in fintech'],
    });
    for (const reply of ['{"asks":[]}', '{"asks":["   "]}', '{"asks":"one"}', '{"text":"one"}']) {
      const bad = stub(() => reply);
      expect(await handle(asks, deps(bad.fetch)), reply).toEqual({ status: 'unavailable' });
    }
  });
});

describe('no key or no model: a clean "unavailable", and no call out', () => {
  it.each([bio, ask, intro, vouch, speech, asks])('$action', async (request) => {
    const fake = stub(() => '{}');
    expect(await handle(request, deps(fake.fetch, { apiKey: undefined }))).toEqual({ status: 'unavailable' });
    expect(await handle(request, deps(fake.fetch, { model: undefined }))).toEqual({ status: 'unavailable' });
    expect(fake.calls).toEqual([]);
  });
});

describe('the per person limit (ai_allow_call), before any model call', () => {
  it.each([bio, ask, intro, vouch, speech, asks])('$action: refused or failing gives "unavailable" and no call out', async (request) => {
    const fake = stub(() => '{"tags":["fundraising"],"text":"Hi Sam."}');
    let asked = 0;
    const refuse = async () => { asked += 1; return false; };
    const broken = async (): Promise<boolean> => { asked += 1; throw new Error('database down'); };
    expect(await handle(request, deps(fake.fetch, { allowCall: refuse }))).toEqual({ status: 'unavailable' });
    expect(await handle(request, deps(fake.fetch, { allowCall: broken }))).toEqual({ status: 'unavailable' });
    expect(asked).toBe(2);
    expect(fake.calls).toEqual([]);
  });

  it('is not asked (and counts nothing) when AI is switched off', async () => {
    const fake = stub(() => '{}');
    let asked = 0;
    const count = async () => { asked += 1; return true; };
    expect(await handle(bio, deps(fake.fetch, { apiKey: undefined, allowCall: count }))).toEqual({ status: 'unavailable' });
    expect(asked).toBe(0);
  });
});

describe('the call', () => {
  it('asks the model from config for a JSON object, with the key as a bearer token', async () => {
    const fake = stub(() => '{"tags":["pitch-decks"]}');
    await handle(bio, deps(fake.fetch, { model: 'google/gemini-2.5-flash-lite' }));
    const [call] = fake.calls;
    expect(call.url).toBe('http://fake.test/api/v1/chat/completions');
    expect((call.init.headers as Record<string, string>).authorization).toBe('Bearer test-key');
    expect(call.body.model).toBe('google/gemini-2.5-flash-lite');
    expect(call.body.response_format).toEqual({ type: 'json_object' });
    expect(call.init.signal).toBeInstanceOf(AbortSignal);
  });

  it('sends first names and tags only', () => {
    const text = (r: AiRequest, tags?: string[]) => JSON.stringify(promptFor(r, tags));
    expect(text(intro)).toContain('Sam');
    expect(text(vouch)).toContain('Agrim');
    expect(text(vouch)).toContain('Priya');
    expect(promptFor(ask, ['fundraising'])[0].content).toContain('List: ["fundraising"]');
    // The prompt has no slots for ids, emails, bios or who knows whom: only the request fields.
    expect(Object.keys(intro).sort()).toEqual(['action', 'ask', 'mutual_first_name']);
    expect(Object.keys(vouch).sort()).toEqual(['action', 'ask', 'requester_first_name', 'target_first_name']);
  });
});

describe('output validation', () => {
  it('tags_from_bio: normalises, drops malformed and duplicate tags, keeps at most 6', async () => {
    const fake = stub(() => JSON.stringify({
      tags: ['Pitch Decks', 'pitch_decks', 'storytelling', 42, '', '💡', 'no!pe', 'x'.repeat(31), 'a', 'b', 'c', 'd', 'e'],
    }));
    expect(await handle(bio, deps(fake.fetch))).toEqual({ status: 'ok', tags: ['pitch-decks', 'storytelling', 'a', 'b', 'c', 'd'] });
  });

  it('tags_from_bio: tags in scripts with combining marks keep their marks; an emoji makes a tag malformed', async () => {
    const fake = stub(() => JSON.stringify({ tags: ['विकास', 'Việt Nam'.normalize('NFD'), 'design ❤️', '💡', 'עִבְרִית', 'क्षेत्र'] }));
    expect(await handle(bio, deps(fake.fetch))).toEqual({ status: 'ok', tags: ['विकास', 'việt-nam', 'עִבְרִית', 'क्षेत्र'] });
  });

  it('tags_from_ask: a network tag with marks is picked as stored', async () => {
    const fake = stub(() => '{"tags":["विकास","vikas","क्षेत्र "]}');
    const networkTags = async () => ['विकास', 'क्षेत्र', 'design'];
    expect(await handle(ask, deps(fake.fetch, { networkTags }))).toEqual({ status: 'ok', tags: ['विकास', 'क्षेत्र'] });
  });

  it('tags_from_ask: tags that do not exist in my network are rejected', async () => {
    const fake = stub(() => '{"tags":["fundraising","crypto","Angel Investing","seed-rounds"]}');
    expect(await handle(ask, deps(fake.fetch))).toEqual({ status: 'ok', tags: ['fundraising', 'angel-investing'] });
    // The model saw the list it may pick from.
    expect(fake.calls[0].body.messages[0].content).toContain('["angel-investing","fundraising","product-design"]');
  });

  it('tags_from_ask: nothing fits gives an empty list, not an error', async () => {
    const fake = stub(() => '{"tags":["crypto"]}');
    expect(await handle(ask, deps(fake.fetch))).toEqual({ status: 'ok', tags: [] });
  });

  it('tags_from_ask: an empty network list answers [] without calling the model', async () => {
    const fake = stub(() => '{"tags":["fundraising"]}');
    expect(await handle(ask, deps(fake.fetch, { networkTags: async () => [] }))).toEqual({ status: 'ok', tags: [] });
    expect(fake.calls).toEqual([]);
  });

  it('tags_from_ask: the network list failing gives unavailable', async () => {
    const fake = stub(() => '{"tags":["fundraising"]}');
    const failing = async () => { throw new Error('db down'); };
    expect(await handle(ask, deps(fake.fetch, { networkTags: failing }))).toEqual({ status: 'unavailable' });
  });

  it('drafts: trimmed text within the limit', async () => {
    const fake = stub(() => '{"text":"  Hi Sam, could you introduce me to someone who knows fundraising?  "}');
    expect(await handle(intro, deps(fake.fetch))).toEqual({ status: 'ok', text: 'Hi Sam, could you introduce me to someone who knows fundraising?' });
    const long = stub(() => JSON.stringify({ text: 'x'.repeat(LIMITS.draftIntro + 1) }));
    expect(await handle(intro, deps(long.fetch))).toEqual({ status: 'unavailable' });
    const longVouch = stub(() => JSON.stringify({ text: 'x'.repeat(LIMITS.draftVouch + 1) }));
    expect(await handle(vouch, deps(longVouch.fetch))).toEqual({ status: 'unavailable' });
    const okVouch = stub(() => '{"text":"Agrim is careful and kind."}');
    expect(await handle(vouch, deps(okVouch.fetch))).toEqual({ status: 'ok', text: 'Agrim is careful and kind.' });
  });

  it('drafts: control and bidi characters are removed (Postgres refuses U+0000); a draft of nothing else is refused', async () => {
    const fake = stub(() => JSON.stringify({ text: 'Hi Sam,\u0000 could you\u202E introduce me\u0007 to a\u2066 founder?\u0085' }));
    expect(await handle(intro, deps(fake.fetch))).toEqual({ status: 'ok', text: 'Hi Sam, could you introduce me to a founder?' });
    const nothing = stub(() => JSON.stringify({ text: '\u0000\u202E\u0007' }));
    expect(await handle(intro, deps(nothing.fetch))).toEqual({ status: 'unavailable' });
    // Line breaks are white space, so the words on either side stay apart.
    const lines = stub(() => JSON.stringify({ text: 'Agrim is kind.\nYou two should talk.' }));
    expect(await handle(vouch, deps(lines.fetch))).toEqual({ status: 'ok', text: 'Agrim is kind. You two should talk.' });
    // The same rule for what the app sends.
    expect(parseRequest({ action: 'tags_from_bio', sentence: 'data\u0000 pipelines' })).toEqual({ action: 'tags_from_bio', sentence: 'data pipelines' });
    expect(parseRequest({ action: 'tags_from_bio', sentence: '\u0000\u202E' })).toBeNull();
  });

  it('anything that is not the right JSON object gives unavailable', async () => {
    const bad: (string | Response)[] = [
      'Sure! Here are your tags: design', // prose, not JSON
      '["design"]', // JSON, but not an object
      '{"tags":"design"}', // wrong field type
      '{"labels":["design"]}', // wrong field
      '{"tags":[]}', // tags_from_bio must give at least one
      new Response('upstream error', { status: 502 }),
      new Response('not json', { status: 200 }),
      new Response(JSON.stringify({ choices: [] }), { status: 200 }),
    ];
    for (const reply of bad) {
      const fake = stub(() => (reply instanceof Response ? reply.clone() : reply));
      expect(await handle(bio, deps(fake.fetch)), String(reply)).toEqual({ status: 'unavailable' });
    }
    const textBad = stub(() => '{"text":42}');
    expect(await handle(intro, deps(textBad.fetch))).toEqual({ status: 'unavailable' });
    const thrown = (async () => { throw new TypeError('fetch failed'); }) as unknown as typeof fetch;
    expect(await handle(intro, deps(thrown))).toEqual({ status: 'unavailable' });
  });

  it('normalizeTag follows the database tag rule', () => {
    expect(normalizeTag('  Angel  Investing ')).toBe('angel-investing');
    expect(normalizeTag('c++')).toBe('c++');
    expect(normalizeTag('-x-')).toBe('x');
    expect(normalizeTag('a--b')).toBe('a-b');
    expect(normalizeTag('#hash')).toBeNull();
    expect(normalizeTag('x'.repeat(31))).toBeNull();
    expect(normalizeTag('💡')).toBeNull();
    expect(normalizeTag(42)).toBeNull();
  });
});

describe('an answer in one Markdown code fence', () => {
  const tags = '{"tags":["Pitch Decks","storytelling"]}';
  const fenced = (body: string) => '```json\n' + body + '\n```';

  it('is accepted when the fence holds the whole answer, with optional "json" and white space around', async () => {
    const good = [
      fenced(tags),
      '```\n' + tags + '\n```',
      ' \n\t' + fenced(tags) + '\n \t',
      '```json \t\n' + tags + '\n```',
      '```json\r\n' + tags + '\r\n```\r\n',
      '```json\n\n  ' + tags + '  \n\n```',
    ];
    for (const reply of good) {
      const fake = stub(() => reply);
      expect(await handle(bio, deps(fake.fetch)), JSON.stringify(reply)).toEqual({ status: 'ok', tags: ['pitch-decks', 'storytelling'] });
    }
    const draft = stub(() => fenced('{"text":"  Agrim is careful and kind.  "}'));
    expect(await handle(vouch, deps(draft.fetch))).toEqual({ status: 'ok', text: 'Agrim is careful and kind.' });
  });

  it('is refused in any looser shape', async () => {
    const bad = [
      'Here are your tags:\n' + fenced(tags), // prose before
      fenced(tags) + '\nHope this helps!', // prose after
      fenced(tags) + '\n' + fenced(tags), // two fences
      '```JSON\n' + tags + '\n```', // "json" only in lower case
      '```js\n' + tags + '\n```', // another language
      '```json5\n' + tags + '\n```',
      '~~~json\n' + tags + '\n~~~', // tildes
      '````json\n' + tags + '\n````', // four backticks
      '```json ' + tags + ' ```', // a fence on one line
      '```json\n' + tags + '```', // closing fence not on its own line
      '```json\n' + tags + '\n  ```', // closing fence indented
      '```json\n' + tags, // never closed
      tags + '\n```', // never opened
      '```json\n```', // empty
      ' ' + fenced(tags), // white space that JSON does not allow
      fenced('{"tags":["design"],"note":"```"}'), // a fence inside the body
    ];
    for (const reply of bad) {
      const fake = stub(() => reply);
      expect(await handle(bio, deps(fake.fetch)), JSON.stringify(reply)).toEqual({ status: 'unavailable' });
    }
  });

  it('is validated as strictly as plain JSON', async () => {
    for (const body of ['["design"]', '{"tags":"design"}', '{"labels":["design"]}', '{"tags":[]}', 'design', '']) {
      const fake = stub(() => fenced(body));
      expect(await handle(bio, deps(fake.fetch)), body).toEqual({ status: 'unavailable' });
    }
    const textBad = stub(() => fenced('{"text":42}'));
    expect(await handle(intro, deps(textBad.fetch))).toEqual({ status: 'unavailable' });
    const long = stub(() => fenced(JSON.stringify({ text: 'x'.repeat(LIMITS.draftIntro + 1) })));
    expect(await handle(intro, deps(long.fetch))).toEqual({ status: 'unavailable' });
    const refine = stub(() => fenced('{"tags":["crypto","fundraising"]}'));
    expect(await handle(ask, deps(refine.fetch))).toEqual({ status: 'ok', tags: ['fundraising'] });
  });

  it('unfence returns anything else unchanged', () => {
    expect(unfence(tags)).toBe(tags);
    expect(unfence(fenced(tags))).toBe(tags);
    expect(unfence('prose')).toBe('prose');
  });
});

describe('timeout', () => {
  it(`gives up after ${TIMEOUT_MS} ms and answers unavailable`, async () => {
    expect(TIMEOUT_MS).toBe(4000);
    const hanging = ((_url: string, init: RequestInit) =>
      new Promise((_resolve, reject) => {
        init.signal?.addEventListener('abort', () => reject(init.signal?.reason));
      })) as unknown as typeof fetch;
    const started = Date.now();
    expect(await handle(intro, deps(hanging))).toEqual({ status: 'unavailable' });
    const elapsed = Date.now() - started;
    expect(elapsed).toBeGreaterThanOrEqual(3900);
    expect(elapsed).toBeLessThan(5000);
  }, 10000);
});

describe('tag cleaning is the app\'s normalizeTag', () => {
  const mark = (cp: number) => String.fromCodePoint(cp);
  // Words a model may write in scripts with marks, and Latin typed decomposed: all well formed.
  const WELL_FORMED = [
    'विकास', 'क्षेत्र', 'वेब विकास', 'শিক্ষা', 'தமிழ்', 'ดนตรี', 'น้ำ', 'العَرَبِيَّة', 'עִבְרִית',
    'Việt Nam'.normalize('NFD'), 'Việt Nam', 'Développement Web', 'Cafe' + mark(0x301), 'ΣΟΦΊΑ', ' -c++- ',
  ];
  // What the app repairs (drops a character or cuts) and the function drops as malformed.
  const MALFORMED = [
    `${mark(0x93f)}क`, `${mark(0x301)}abc`, '💡 design', 'design ❤️', '1️⃣', '👩‍💻', 'a'.repeat(27) + 'विकास',
    'a'.repeat(29) + 'कि', 'a'.repeat(28) + 'क्ष', 'x'.repeat(31), '#hash', "Priya's email", '  ', '',
  ];

  it('gives the same result as the app for the same list, or drops a tag the app would have to repair', () => {
    for (const typed of WELL_FORMED) {
      expect(normalizeTag(typed), JSON.stringify(typed)).toBe(appNormalizeTag(typed));
      expect(appNormalizeTag(typed)).not.toBe('');
    }
    expect(normalizeTag('विकास')).toBe('विकास');
    expect(normalizeTag('Việt Nam'.normalize('NFD'))).toBe('việt-nam');
    for (const typed of MALFORMED) expect(normalizeTag(typed), JSON.stringify(typed)).toBeNull();
    // The app keeps what it can of the same text.
    expect(appNormalizeTag('a'.repeat(27) + 'विकास')).toBe('a'.repeat(27) + 'वि');
    expect(appNormalizeTag('design ❤️')).toBe('design');
  });

  it('on every code point, alone and after a letter: the app\'s result or nothing, and every valid NFC tag as it is', () => {
    const wrong: string[] = [];
    for (let cp = 0; cp <= 0x10ffff; cp += 1) {
      if (cp >= 0xd800 && cp <= 0xdfff) continue;
      for (const typed of [String.fromCodePoint(cp), `a${String.fromCodePoint(cp)}`]) {
        const tag = normalizeTag(typed);
        if (tag !== null && tag !== appNormalizeTag(typed)) wrong.push(`differs ${JSON.stringify(typed)}`);
        if (isTagValid(typed) && typed === typed.normalize('NFC') && tag !== typed) wrong.push(`dropped ${JSON.stringify(typed)}`);
      }
    }
    expect(wrong).toEqual([]);
  });
});
