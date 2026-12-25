// Finds the web addresses in a text somebody wrote. Pure.
//
// Only what is plainly a web address becomes a link: http(s)://, www., or a bare name with a
// common ending ("figma.com/file/1"). Never one that can pass for another address:
// - a user name before the host ("https://bank.com@evil.com"), which reads as the wrong site;
// - a host with letters outside a to z, where one letter can look like another.
// Those stay plain words, which can still be copied. Nothing here fetches anything.

export type TextPart = {
  /** As written. The parts joined are the whole text. */
  text: string;
  /** Set on a link: the address a press opens, in full and in plain ASCII. */
  url?: string;
};

/** What a bare name may end in. With a path any two-letter ending counts too ("youtu.be/x"). */
const COMMON_ENDING = /\.(?:com|org|net|edu|gov|io|co|app|dev|ai)$/;
const COUNTRY_ENDING = /\.[a-z]{2}$/;

const HOST = /^(?:[a-z0-9](?:[a-z0-9-]*[a-z0-9])?\.)+(?:[a-z]{2,}|xn--[a-z0-9-]+)(?::\d{1,5})?$/;
const SCHEME = /https?:\/\//i;
const LEADING = /^[([{<"'“‘«*_~]+/;
/** An address ends here: quotes, brackets and backslashes, control, format and bidi characters. */
const STOP = /[<>"\\^`{|}\u0000-\u0020\u007f-\u00a0\u00ad\u200b-\u200f\u2028-\u202f\u2060-\u206f\ufeff\ufff0-\uffff]/;
/** Belongs to the sentence, not to the address. */
const TRAILING = /[.,;:!?'’”»…*_~]$/;

/** "Look at https://example.com/a." in three parts, the middle one with `url`. */
export function splitLinks(text: string): TextPart[] {
  const parts: TextPart[] = [];
  let done = 0;
  for (const word of text.matchAll(/\S+/g)) {
    const link = linkIn(word[0]);
    if (!link) continue;
    const start = word.index + link.start;
    if (start > done) parts.push({ text: text.slice(done, start) });
    done = start + link.shown.length;
    parts.push({ text: link.shown, url: link.url });
  }
  if (done < text.length || parts.length === 0) parts.push({ text: text.slice(done) });
  return parts;
}

/** The different addresses in a text, in order. */
export function linksIn(text: string): string[] {
  return [...new Set(splitLinks(text).flatMap((part) => part.url ?? []))];
}

/** "example.com" of "https://www.example.com:8080/a?b". */
export function linkHost(url: string): string {
  return url.replace(SCHEME, '').replace(/[/?#].*$/, '').replace(/:\d+$/, '').replace(/^www\./, '');
}

function linkIn(word: string): { start: number; shown: string; url: string } | null {
  const scheme = word.search(SCHEME);
  const start = scheme >= 0 ? scheme : (LEADING.exec(word)?.[0].length ?? 0);
  const shown = trimEnd(word.slice(start).split(STOP, 1)[0]);
  const [prefix = ''] = scheme >= 0 ? (SCHEME.exec(shown) ?? []) : [];
  const rest = shown.slice(prefix.length);
  const cut = rest.search(/[/?#]/);
  const host = (cut < 0 ? rest : rest.slice(0, cut)).toLowerCase();
  const path = cut < 0 ? '' : rest.slice(cut);
  if (!HOST.test(host)) return null;
  if (!prefix && !host.startsWith('www.')) {
    const name = host.replace(/:\d+$/, '');
    if (!COMMON_ENDING.test(name) && !(path.length > 1 && COUNTRY_ENDING.test(name))) return null;
  }
  const url = (prefix.toLowerCase() || 'https://') + host + path;
  return { start, shown, url: toAscii(url) };
}

/** Drops what ends the sentence. A closing bracket stays when the address opened it. */
function trimEnd(address: string): string {
  let end = address.length;
  for (;;) {
    const now = address.slice(0, end);
    const last = now.at(-1);
    const unopened = (last === ')' && count(now, '(') < count(now, ')')) || (last === ']' && count(now, '[') < count(now, ']'));
    if (!unopened && !TRAILING.test(now)) return now;
    end -= 1;
  }
}

const count = (text: string, char: string) => text.split(char).length - 1;

/** What the browser asks for: "K%C3%B6ln", so no letter in the shown address can turn it around. */
function toAscii(url: string): string {
  return Array.from(url, (char) => {
    if (char <= '~') return char;
    // Half of a broken pair has no encoding.
    return /^[\ud800-\udfff]$/.test(char) ? '%EF%BF%BD' : encodeURIComponent(char);
  }).join('');
}
