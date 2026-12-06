// Text rules of voice input (fixes handoff F5). Pure, so they are unit tested (text.test.ts).

/** The most a transcript holds when it goes to the AI: bio_from_speech takes at most 1,000 characters. */
export const MAX_TRANSCRIPT = 1000;

/** One line: runs of white space (line breaks too) become one space, and the ends are trimmed. */
function oneLine(text: string): string {
  return text.replace(/\s+/g, ' ').trim();
}

/**
 * The text on one line, cut to at most `max` UTF-16 units at the last space, so no word is
 * cut in half. Used for the sentence (120, the fallback when the AI does not answer) and for
 * the AI's input (1,000). A first word longer than `max` is cut inside the word, never
 * between the two halves of an emoji. Commas, semicolons, colons and hyphens left at the end
 * of a cut are dropped.
 */
export function cutAtWord(text: string, max: number): string {
  const line = oneLine(text);
  if (line.length <= max) return line;
  const head = line.slice(0, max + 1);
  const space = head.lastIndexOf(' ');
  let cut = space > 0 ? head.slice(0, space) : line.slice(0, max);
  if (/[\uD800-\uDBFF]$/.test(cut)) cut = cut.slice(0, -1);
  return cut.replace(/[\s,;:-]+$/, '');
}

/**
 * The whole transcript from its parts, in order: the finished parts, then the part still
 * being heard. Each part is put on one line and joined with one space. A part that starts
 * with everything before it (Safari and iOS can send the whole text again as one part)
 * replaces it, and a part equal to the one before it is dropped, so nothing is doubled.
 */
export function joinTranscript(parts: readonly string[]): string {
  let out = '';
  let last = '';
  for (const raw of parts) {
    const part = oneLine(raw);
    if (!part) continue;
    const lower = part.toLowerCase();
    if (!out) out = part;
    else if (lower.startsWith(out.toLowerCase())) out = part;
    else if (lower !== last) out = `${out} ${part}`;
    last = lower;
  }
  return out;
}
