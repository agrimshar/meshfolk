// What only the owner of meshfolk can say. Every public page reads it from here, so each fact is
// filled in once. A value in square brackets is not filled in yet: the pages show it as it is,
// `npm run export:web` lists it, and `node scripts/check-web-export.mjs --release` stops a
// release that still has one. Never guess a value.
export const owner = {
  /** Who runs meshfolk: a person's full name or a company. The same name as in both stores. */
  operator: '[Name of the operator]',
  /** The operator's postal address. */
  address: '[Postal address]',
  /** An inbox that a person reads, for help, privacy requests and reports from outside the app. */
  helpEmail: '[Help email address]',
  /** Who answers for child safety (Google Play asks for this contact as well). May be the same inbox. */
  childSafetyEmail: '[Child safety email address]',
  /** How soon somebody answers, in words that fit "We answer within ...": "3 days". */
  answersWithin: '[time to answer]',
  /** The country or state whose law the Terms follow. A lawyer should read both legal pages. */
  law: '[country or state]',
} as const;

/**
 * Days a copy of a report is kept, counted from the report. What private.keep_report() and
 * private.purge_kept_reports() do today. The length is the owner's choice: change it in a
 * migration and here together (owner.test.ts compares the two).
 */
export const reportCopyDays = 180;

/** Filled in by the owner, so it may be offered as a link. */
export function isFilledIn(value: string): boolean {
  return value.trim() !== '' && !/[[\]]/.test(value);
}

/** The facts still missing, by name. */
export function missingFacts(facts: Record<string, string> = owner): string[] {
  return Object.keys(facts).filter((key) => !isFilledIn(facts[key] ?? ''));
}
