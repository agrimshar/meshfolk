import { describe, expect, it } from 'vitest';

import { ApiError } from './api';
import { CODE_EXPIRED, NOT_SENT_LINE, OFFLINE_LINE, describeError, errorCode, errorText, isRetryable } from './errors';

describe('errors', () => {
  it('reads the code of an ApiError and of a plain { code } object', () => {
    expect(errorCode(new ApiError('not_allowed'))).toBe('not_allowed');
    expect(errorCode({ code: 'rate_limited' })).toBe('rate_limited');
    expect(errorCode(new Error('boom'))).toBe('unknown');
  });

  it('retries only what may work later', () => {
    expect(isRetryable(new ApiError('network'))).toBe(true);
    expect(isRetryable(new ApiError('unknown'))).toBe(true);
    expect(isRetryable(new ApiError('not_allowed'))).toBe(false);
    expect(isRetryable(new ApiError('invalid_input'))).toBe(false);
  });

  it('shows "That code has expired" for any failed scan (frame 48)', () => {
    expect(describeError(new ApiError('not_allowed'), 'scan')).toEqual(CODE_EXPIRED);
    expect(describeError(new ApiError('invalid_input'), 'scan')).toEqual(CODE_EXPIRED);
  });

  it('always shows the frame 49 line for a message', () => {
    for (const code of ['network', 'not_allowed', 'rate_limited', 'unknown'] as const) {
      expect(errorText(new ApiError(code), 'message')).toBe(NOT_SENT_LINE);
    }
  });

  it('says offline for a network failure', () => {
    expect(errorText(new ApiError('network'), 'ask')).toBe(OFFLINE_LINE);
  });

  it('has its own line for a block over the daily limit, about my own blocks only', () => {
    const line = errorText(new ApiError('rate_limited'), 'block');
    expect(line).toBe('Too many blocks today. Try again later.');
    expect(line).not.toMatch(/already|exist|told|they|them|his|her/i);
    expect(errorText(new ApiError('rate_limited'), 'report')).toBe("You've sent a lot of reports this hour. Try again later.");
  });

  it('never tells whether a person or a request exists', () => {
    const lines = (['answer', 'ask', 'chat', 'person', 'load'] as const).map((c) =>
      errorText(new ApiError('not_allowed'), c),
    );
    for (const line of lines) {
      expect(line).not.toMatch(/blocked|exist|deleted|not found|declined|rejected|expired/i);
    }
  });
});
