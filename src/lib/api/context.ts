// What every api module shares: the client, errors, and unwrap(), which checks each answer
// against its schema in src/lib/contract.
import type { Session, SupabaseClient } from '@supabase/supabase-js';

import type { ApiErrorCode } from '../api.types.ts';
import { checkAnswer, ContractError } from '../contract/check.ts';
import type { ObjectSchema, Schema, Uuid } from '../contract/schema.ts';
import type { Database } from '../database.types.ts';

export type MeshfolkClient = SupabaseClient<Database>;

// ---------------------------------------------------------------------------
// Errors
// ---------------------------------------------------------------------------

export class ApiError extends Error {
  readonly code: ApiErrorCode;
  /** The HTTP status, when the code alone does not say what happened (refused, unknown). */
  readonly status?: number;

  constructor(code: ApiErrorCode, options?: { cause?: unknown; status?: number }) {
    super(code, options);
    this.name = 'ApiError';
    this.code = code;
    this.status = options?.status;
  }
}

export function isApiError(value: unknown): value is ApiError {
  return value instanceof ApiError;
}

// The codes the database raises as the exception message (supabase/migrations).
const SERVER_CODES: ReadonlySet<string> = new Set<ApiErrorCode>([
  'unauthenticated',
  'needs_profile',
  'account_suspended',
  'invalid_input',
  'rate_limited',
  'not_allowed',
  'text_not_allowed',
  'ask_open',
  'ask_cooldown',
  'ask_open_limit',
  'ask_daily_limit',
  'names_the_other',
]);

// Postgres errors caused by the caller's own input (too long, bad uuid, check constraint).
const INPUT_SQLSTATES: ReadonlySet<string> = new Set([
  '22001', // string_data_right_truncation
  '22003', // numeric_value_out_of_range
  '22P02', // invalid_text_representation (a malformed uuid)
  '22023', // invalid_parameter_value
  '23502', // not_null_violation
  '23514', // check_violation
]);

/** The parts of a Postgres or PostgREST error that decide the code. */
export interface ErrorLike {
  message?: string;
  code?: string;
  /** What the database adds to a code that older builds know: 'too_late' beside not_allowed. */
  hint?: string | null;
}

/** A 4xx answers the same way every time, except 408 (timeout) and 429 (the gateway is busy). */
function isRefusal(status: number): boolean {
  return status >= 400 && status < 500 && status !== 408 && status !== 429;
}

/** The ApiError for a failed response: its body and its HTTP status (0: no response). */
export function toApiError(error: ErrorLike, status: number): ApiError {
  const message = error.message ?? '';
  if (SERVER_CODES.has(message)) {
    const late = message === 'not_allowed' && error.hint === 'too_late';
    return new ApiError(late ? 'too_late' : (message as ApiErrorCode), { cause: error });
  }
  const code = error.code ?? '';
  // 42501 is "permission denied": no execute grant for a signed-out caller (401), or an RLS
  // check that failed for a signed-in one (403).
  if (code === '42501') {
    return new ApiError(status === 401 ? 'unauthenticated' : 'not_allowed', { cause: error });
  }
  if (code.startsWith('PGRST30') || status === 401) {
    return new ApiError('unauthenticated', { cause: error });
  }
  if (INPUT_SQLSTATES.has(code)) {
    return new ApiError('invalid_input', { cause: error });
  }
  if (status === 0) {
    return new ApiError('network', { cause: error });
  }
  return new ApiError(isRefusal(status) ? 'refused' : 'unknown', { cause: error, status });
}

// ---------------------------------------------------------------------------
// Answers
// ---------------------------------------------------------------------------

/** checkAnswer(), with a broken contract as ApiError('unknown') (development and tests only). */
export function check<T>(answer: string, schema: Schema<T>, data: unknown): { value: T; fits: boolean } {
  try {
    return checkAnswer(answer, schema, data);
  } catch (cause) {
    if (cause instanceof ContractError) throw new ApiError('unknown', { cause });
    throw cause;
  }
}

interface PostgrestLikeResponse {
  data: unknown;
  error: ErrorLike | null;
  status: number;
}

/** Awaits a call and returns its checked answer. `answer` names it in errors and reports. */
export async function unwrap<T>(
  answer: string,
  schema: Schema<T>,
  request: PromiseLike<PostgrestLikeResponse>,
): Promise<T> {
  let response: PostgrestLikeResponse;
  try {
    response = await request;
  } catch (cause) {
    throw new ApiError('network', { cause });
  }
  if (response.error) {
    throw toApiError(response.error, response.status);
  }
  return check(answer, schema, response.data).value;
}

/** The select list of a table the app reads itself: exactly the schema's fields. */
export function columnsOf(schema: ObjectSchema<Record<string, Schema<unknown>>>): string {
  return Object.keys(schema.fields).join(', ');
}

/** 1 to 100 rows, 50 when not asked. */
export function clampLimit(limit: number | undefined): number {
  if (limit === undefined) return 50;
  return Math.min(100, Math.max(1, Math.floor(limit)));
}

// ---------------------------------------------------------------------------
// The context each module gets
// ---------------------------------------------------------------------------

export interface ApiContext {
  client: MeshfolkClient;
  /** My stored session, with a token that works now; unauthenticated without one, network when there is no such token. */
  session: () => Promise<Session>;
  /** My user id from the stored session; unauthenticated without one. */
  myUserId: () => Promise<Uuid>;
}

/**
 * `renewed` (the app: src/lib/sessionKeeper.ts) resolves when the stored token can be used, and
 * rejects when there is none to be had now. Without it the client sees to its token itself.
 */
export function createContext(client: MeshfolkClient, renewed?: () => Promise<void>): ApiContext {
  const session = async () => {
    const { data } = await Promise.resolve(renewed?.())
      .then(() => client.auth.getSession())
      .catch((cause: unknown) => {
        // No connection, or a phone that cannot open its session now. Nobody is signed out by it.
        throw new ApiError('network', { cause });
      });
    if (!data.session) throw new ApiError('unauthenticated');
    return data.session;
  };
  return { client, session, myUserId: async () => (await session()).user.id };
}
