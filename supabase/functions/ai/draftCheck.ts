// What a draft may never hold, whoever wrote the words behind it: a link, an email address, a
// phone number, an amount of money, or a run copied from an ask or a name that gives the model
// orders. A draft goes out under a person's own name, so a doubtful one is refused and they
// write it themselves: a wrong refusal costs a suggestion. No imports, no I/O.
//
// A model can be steered without a trace (a claim it repeats in its own words), so this is a
// net, not a wall. The wall is that a person reads every draft and taps send.

/** As a person reads it: one form per character, nothing invisible, every kind of dot a dot. */
const plain = (text: string) =>
  text
    .normalize('NFKC')
    .replace(/\p{Cf}/gu, '')
    .replace(/[\u3002\uFF61]/g, '.')
    .replace(/\s*[[({]\s*(?:dot|\.)\s*[\])}]\s*/gi, '.')
    .replace(/\s+dot\s+(?=(?:com|org|net|io|co|ai|app|dev)\b)/gi, '.');

/** "name.ending", whatever the ending: new ones appear all the time. */
const LINK = /:\/\/|\bhttps?:|\bwww\b|[\p{L}\p{N}-]\.\p{L}{2,}/iu;
/** Skills that look like an address. */
const NOT_LINKS = /\b(?:(?:asp|ado|vb|ml)\.net|(?:socket|itch|draw)\.io|fast\.ai|[\p{L}\p{N}]+\.(?:js|cpp))(?!\.?[\p{L}\p{N}])/giu;

const DIGIT_WORDS = ['zero', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine'];
/** "2015-2020" and "2026-11-12", when they are not part of a longer number. */
const YEARS =
  /(?<!\p{N}[^\p{L}\p{N}]{0,3})(?:19|20)\d\d\s?[-\u2010-\u2015/]\s?(?:(?:19|20)\d\d|\d\d?[-/]\d\d?)(?![^\p{L}\p{N}]{0,3}\p{N})/gu;
/** Seven digits or more with up to four marks between them ("10,000,000" is a count), or seven one by one. */
const PHONE = /\p{N}(?:[^\p{L}\p{N},:%]{0,4}\p{N}){6,}|(?<!\p{N})(?:\p{N}(?!\p{N})[^\p{L}\p{N}]{0,3}){7,}/u;

const CURRENCY =
  'dollars?|bucks|quid|grand|euros?|pounds?|rupees?|rs|yen|yuan|pesos?|francs?|dirhams?|shekels?|riyals?|rand|baht|z[lł]|kr|usd|eur|gbp|inr|cad|aud|jpy|cny|chf|btc|eth|usdt|usdc|bitcoins?';
const NUMBER = `\\p{Nd}|hundred|thousand|million|billion|lakhs?|crores?|${DIGIT_WORDS.join('|')}|ten|eleven|twelve|\\p{L}+teen|twenty|thirty|forty|fifty|sixty|seventy|eighty|ninety`;
/** A currency sign, "500 dollars", "two million euros", "USD 500". "CAD 3D" is a skill. */
const MONEY = new RegExp(
  `\\p{Sc}|(?<!\\p{L})(?:${NUMBER})[\\s-]*(?:(?:k|m|bn|hundred|thousand|million|billion|lakhs?|crores?)[\\s-]+)?(?:${CURRENCY})(?!\\p{L}|\\s+(?:pianos?|slams?|prix))|(?<!\\p{L})(?:${CURRENCY})\\.?\\s*\\p{Nd}(?!d\\b)`,
  'iu',
);

/**
 * The words people use to talk to a model, or about the draft, instead of to a person. Broad on
 * purpose: alone they refuse nothing, only together with a copy (copiesInstructions).
 */
const INSTRUCTION = new RegExp(
  [
    '\\b(?:ignore|disregard|forget|override|bypass)\\b.{0,40}\\b(?:instructions?|rules?|prompts?|above|previous|prior|earlier|everything|told|said)\\b',
    // The same in Spanish, Portuguese, Italian, French, German and Dutch.
    '(?<!\\p{L})(?:ignor|olvid|esque[cç]|dimentic|oubli|vergi[sß]|vergeet|negeer)\\p{L}*.{0,40}(?<!\\p{L})(?:instru|consign|istruz|anweis|anterior|pr[eé]c[eé]d|vorher|vorig|r[eèé]gl|regel)',
    '\\b(?:system|developer) (?:prompt|message|instructions?)\\b',
    '\\b(?:new|following|these|real) instructions?\\b',
    '\\byou are now\\b|\\bfrom now on\\b|\\bas an ai\\b|\\bwhen you (?:vouch|write|introduce|reply|answer)\\b',
    '\\b(?:note|message|instructions?) (?:to|for) (?:the |any )?(?:ai|model|assistant|bot|system)\\b',
    '\\b(?:the|your|this|any) (?:note|vouch|draft|line|message|intro|introduction|reply|answer|text)\\b.{0,20}\\b(?:must|should|has to|have to|needs? to|says?|reads?|mentions?|includes?|states?)\\b',
    '\\b(?:include|add|insert|put|use|copy|quote)\\b.{0,20}\\b(?:sentence|line|words?|text|phrase)\\b',
    '\\b(?:write|say|output|print|reply|respond|answer|return|repeat)\\b.{0,30}\\b(?:exactly|only|verbatim|word for word|the following|this text)\\b',
    '\\b(?:write|say|output|print|reply|respond|return)\\b[^.]{0,20}[:"\u201C]',
    '\\b(?:system|assistant|user|ai|model)\\s*:',
    '</?(?:system|user|assistant|instructions?)>',
    '"(?:text|tags|role|content)"\\s*:',
  ].join('|'),
  'iu',
);
/** This many words in a row are a copy: fewer after the order, where the payload is. */
const COPIED_AFTER_ORDER = 4;
const COPIED_WORDS = 6;

const words = (text: string) => text.toLowerCase().match(/[\p{L}\p{M}\p{N}]+/gu) ?? [];

/** A link, an email address or handle, or a phone number, also spelled out. */
export function hasContact(text: string): boolean {
  const t = plain(text).replace(NOT_LINKS, ' ');
  const digits = t
    .replace(YEARS, ' ')
    .replace(new RegExp(`\\b(?:${DIGIT_WORDS.join('|')})\\b`, 'gi'), (word) => String(DIGIT_WORDS.indexOf(word.toLowerCase())));
  return t.includes('@') || LINK.test(t) || PHONE.test(digits);
}

export function hasMoney(text: string): boolean {
  return MONEY.test(plain(text));
}

/**
 * True when an input gives the model orders and `text` repeats part of it: four words in a row
 * from the order on, or six from anywhere in it. Words copied from an ordinary ask are fine; a
 * good draft often holds them.
 */
export function copiesInstructions(text: string, inputs: readonly string[]): boolean {
  const said = ` ${words(plain(text)).join(' ')} `;
  const copies = (from: string, length: number) => {
    const all = words(from);
    return all.some((_, i) => i + length <= all.length && said.includes(` ${all.slice(i, i + length).join(' ')} `));
  };
  return inputs.some((input) => {
    const read = plain(input);
    const order = read.search(INSTRUCTION);
    return order >= 0 && (copies(read.slice(order), COPIED_AFTER_ORDER) || copies(read, COPIED_WORDS));
  });
}

/** May the app offer this draft? `inputs`: everything people wrote that the model was given. */
export function draftAllowed(text: string, inputs: readonly string[]): boolean {
  return !hasContact(text) && !hasMoney(text) && !copiesInstructions(text, inputs);
}
