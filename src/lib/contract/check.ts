// What happens when a server answer meets its schema.
//
// Development and tests: an answer that does not fit throws a ContractError (the api turns it
// into ApiError('unknown') with this as the cause), so a mismatch is found the day it is made.
// Production: the person keeps the answer as it came, and the break is handed to the reporter.
// Fields the schema does not name are dropped everywhere: an older app meets a newer server.
// The backend tests refuse them instead (configureContract), so a field nobody wrote down,
// or one that leaks something, fails a test.
import { droppedFields, type Issue, type Schema } from './schema.ts';

/** One answer that did not fit. Holds no value from the answer, so it is safe to send on. */
export interface ContractBreak {
  /** The server function, table or AI action: "get_inbox", "messages", "ai.draft_intro". */
  answer: string;
  issues: Issue[];
}

export class ContractError extends Error {
  readonly answer: string;
  readonly issues: Issue[];

  constructor({ answer, issues }: ContractBreak) {
    const shown = issues.slice(0, 5).map((i) => `${i.path || 'answer'}: expected ${i.expected}, got ${i.got}`);
    if (issues.length > shown.length) shown.push(`and ${issues.length - shown.length} more`);
    super(`${answer} does not match its schema in src/lib/contract. ${shown.join('; ')}`);
    this.name = 'ContractError';
    this.answer = answer;
    this.issues = issues;
  }
}

export interface ContractSettings {
  /** 'throw' in development, vitest and Node; 'report' in a production build. */
  onBreak: 'throw' | 'report';
  /** 'refuse' counts a field the schema does not name as a break. */
  unknownFields: 'drop' | 'refuse';
  /** Called once per run for each distinct break, before any throw. Null: nobody listens. */
  report: ((found: ContractBreak) => void) | null;
}

// Metro sets the global __DEV__; vitest and Node have none and count as development.
const isDev = (globalThis as { __DEV__?: boolean }).__DEV__ !== false;

const settings: ContractSettings = {
  onBreak: isDev ? 'throw' : 'report',
  unknownFields: 'drop',
  // The screens show one generic line, so say in the console what really happened.
  report: isDev ? (found) => console.warn(new ContractError(found).message) : null,
};
const reported = new Set<string>();

/** Change how breaks are handled. The app sets `report` (error reporting), tests the rest. */
export function configureContract(changes: Partial<ContractSettings>): void {
  Object.assign(settings, changes);
  reported.clear();
}

/**
 * The answer, checked: `value` without unknown fields, and whether it fits. When it does not,
 * `value` is the best there is (what fits is clean, the rest is as it came).
 */
export function checkAnswer<T>(answer: string, schema: Schema<T>, data: unknown): { value: T; fits: boolean } {
  const issues: Issue[] = [];
  const value = schema.read(data, '', issues);
  if (settings.unknownFields === 'refuse') issues.push(...droppedFields(data, value));
  if (issues.length === 0) return { value, fits: true };

  const found: ContractBreak = { answer, issues };
  const key = [answer, ...issues.map((i) => i.path.replace(/\d+/g, ''))].join(' ');
  if (!reported.has(key)) {
    reported.add(key);
    settings.report?.(found);
  }
  if (settings.onBreak === 'throw') throw new ContractError(found);
  return { value, fits: false };
}

/** Whether `data` still fits the schema. Never throws or reports: for data from this device. */
export function fitsSchema(schema: Schema<unknown>, data: unknown): boolean {
  const issues: Issue[] = [];
  schema.read(data, '', issues);
  return issues.length === 0;
}
