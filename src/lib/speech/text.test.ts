import { describe, expect, it } from 'vitest';

import { MAX_TRANSCRIPT, cutAtWord, joinTranscript } from './text';

const SAID =
  "I've raised two seed rounds and I'm good at pitch decks and talking to investors, and I also mentor first time founders in Toronto";

describe('cutAtWord', () => {
  it('keeps text that fits, on one line', () => {
    expect(cutAtWord('  I build\nmobile   apps. ', 120)).toBe('I build mobile apps.');
  });

  it('cuts a long transcript to 120 at the last space', () => {
    const cut = cutAtWord(SAID, 120);
    expect(cut.length).toBeLessThanOrEqual(120);
    expect(SAID.startsWith(cut)).toBe(true);
    expect(SAID[cut.length]).toBe(' ');
    expect(cut).toBe(
      "I've raised two seed rounds and I'm good at pitch decks and talking to investors, and I also mentor first time founders",
    );
  });

  it('uses the whole width when the next character is a space', () => {
    const text = `${'a'.repeat(119)}b c`;
    expect(cutAtWord(text, 120)).toBe(`${'a'.repeat(119)}b`);
  });

  it('drops a comma or a hyphen left at the end', () => {
    expect(cutAtWord('one two, three', 9)).toBe('one two');
    expect(cutAtWord('one two - three', 10)).toBe('one two');
  });

  it('cuts a single long word inside the word, never inside an emoji', () => {
    expect(cutAtWord('x'.repeat(130), 120)).toBe('x'.repeat(120));
    const emoji = `${'x'.repeat(119)}😀tail`;
    expect(cutAtWord(emoji, 120)).toBe('x'.repeat(119));
  });

  it('caps the AI input at 1,000', () => {
    const long = Array.from({ length: 300 }, (_, i) => `word${i}`).join(' ');
    const cut = cutAtWord(long, MAX_TRANSCRIPT);
    expect(cut.length).toBeLessThanOrEqual(MAX_TRANSCRIPT);
    expect(long.startsWith(cut)).toBe(true);
  });

  it('gives an empty string for empty input', () => {
    expect(cutAtWord('   ', 120)).toBe('');
  });
});

describe('joinTranscript', () => {
  it('joins finished parts and the part still being heard', () => {
    expect(joinTranscript(['I have raised', ' two seed rounds', 'and I'])).toBe('I have raised two seed rounds and I');
  });

  it('replaces the text when a part repeats all of it (Safari, iOS)', () => {
    expect(joinTranscript(['I have raised', 'I have raised two seed rounds'])).toBe('I have raised two seed rounds');
  });

  it('drops a part sent twice in a row', () => {
    expect(joinTranscript(['two seed rounds', 'two seed rounds'])).toBe('two seed rounds');
  });

  it('keeps a short word that is said again', () => {
    expect(joinTranscript(['I think', 'I', 'can help'])).toBe('I think I can help');
  });

  it('skips empty parts', () => {
    expect(joinTranscript(['', '  ', 'hello'])).toBe('hello');
    expect(joinTranscript([])).toBe('');
  });
});
