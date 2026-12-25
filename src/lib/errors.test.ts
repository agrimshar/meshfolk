import { describe, expect, it } from 'vitest';

import { ApiError } from './api';
import { CODE_EXPIRED, NOT_SENT_LINE, OFFLINE_LINE, SUSPENDED_LINE, describeError, errorCode, errorText, isRetryable } from './errors';
import { recentFailures, resetReports } from './report';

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

  it('does not retry a refusal, an action that is too old, or a mistake in the app', () => {
    expect(isRetryable(new ApiError('refused'))).toBe(false);
    expect(isRetryable(new ApiError('too_old'))).toBe(false);
    expect(isRetryable(new TypeError('x is not a function'))).toBe(false);
    // As saved with the queue.
    expect(isRetryable({ code: 'unknown' })).toBe(true);
  });

  it('says what happened to a refusal and to an answer that waited too long', () => {
    expect(errorText(new ApiError('refused'), 'load')).toBe("That didn't go through. Updating the app may help.");
    expect(errorText({ code: 'too_old' }, 'answer')).toBe("Your answer didn't send in time. This has closed.");
    expect(errorText({ code: 'too_old' }, 'message')).toBe(NOT_SENT_LINE);
    // The server says the same of an answer that arrived after its time.
    expect(errorText(new ApiError('too_late'), 'answer')).toBe("Your answer didn't send in time. This has closed.");
    expect(errorText({ code: 'too_late' }, 'answer')).toBe("Your answer didn't send in time. This has closed.");
    expect(isRetryable(new ApiError('too_late'))).toBe(false);
  });

  it('writes an unexpected failure down once, and not again for one saved with the queue', () => {
    resetReports();
    const error = new ApiError('unknown', { status: 503 });
    describeError(error, 'person');
    describeError(error, 'person');
    describeError({ code: 'unknown' }, 'answer');
    describeError(new ApiError('not_allowed'), 'answer');
    expect(recentFailures()).toMatchObject([{ code: 'unknown 503', where: 'action' }]);
  });

  it('shows "That code has expired" for any failed scan (frame 48)', () => {
    expect(describeError(new ApiError('not_allowed'), 'scan')).toEqual(CODE_EXPIRED);
    expect(describeError(new ApiError('invalid_input'), 'scan')).toEqual(CODE_EXPIRED);
  });

  it('shows the frame 49 line for a message, except for the two codes that are about me alone', () => {
    for (const code of ['network', 'not_allowed', 'rate_limited', 'invalid_input', 'refused', 'unknown'] as const) {
      expect(errorText(new ApiError(code), 'message')).toBe(NOT_SENT_LINE);
    }
    expect(errorText(new ApiError('text_not_allowed'), 'message')).toBe('Not sent. Please change the wording and try again.');
    expect(errorText(new ApiError('account_suspended'), 'message')).toBe(SUSPENDED_LINE);
  });

  it('asks for other words when the word filter refused them, also from the saved queue', () => {
    for (const context of ['ask', 'answer', 'name', 'sentence', 'profile'] as const) {
      expect(errorText({ code: 'text_not_allowed' }, context)).toBe('Please change the wording and try again.');
    }
    expect(isRetryable(new ApiError('text_not_allowed'))).toBe(false);
  });

  it('says that the account is suspended, wherever that comes up', () => {
    expect(errorText(new ApiError('account_suspended'), 'load')).toBe('Your account is suspended. You can still sign out or delete it.');
    expect(errorText(new ApiError('account_suspended'), 'scan')).toBe(SUSPENDED_LINE);
    expect(isRetryable(new ApiError('account_suspended'))).toBe(false);
  });

  it('says "try again" only when trying again can help', () => {
    const contexts = ['scan', 'answer', 'ask', 'introduce', 'thank', 'keep', 'chat', 'person', 'name', 'sentence', 'profile', 'report', 'block', 'account', 'export', 'load'] as const;
    for (const context of contexts) {
      for (const code of ['not_allowed', 'invalid_input', 'refused', 'too_late', 'too_old', 'account_suspended', 'unauthenticated', 'needs_profile'] as const) {
        expect(errorText(new ApiError(code), context), `${code} in ${context}`).not.toMatch(/try again/i);
      }
      expect(errorText(new ApiError('unknown'), context)).toMatch(/try again/i);
    }
    expect(errorText(new ApiError('rate_limited'), 'export')).toBe('You can download your data 5 times a day. Try again tomorrow.');
    expect(errorText(new ApiError('rate_limited'), 'name')).toBe('You changed your name 3 times in the last 30 days. You can again 30 days after the first of them.');
  });

  it('says offline for a network failure', () => {
    expect(errorText(new ApiError('network'), 'ask')).toBe(OFFLINE_LINE);
  });

  it('says when the next code comes after rate_limited (F21)', () => {
    expect(errorText(new ApiError('rate_limited'), 'code')).toBe('Too many new codes. Your next one is ready in a minute.');
  });

  it('has its own line for a block over the daily limit, about my own blocks only', () => {
    const line = errorText(new ApiError('rate_limited'), 'block');
    expect(line).toBe('Too many blocks today. Try again tomorrow.');
    expect(line).not.toMatch(/already|exist|told|they|them|his|her/i);
    expect(errorText(new ApiError('rate_limited'), 'report')).toBe("You've sent a lot of reports this hour. Try again in an hour.");
  });

  it('names each ask limit (fixes F24), about my own asks only', () => {
    expect(errorCode({ code: 'ask_daily_limit' })).toBe('ask_daily_limit');
    expect(errorText(new ApiError('ask_open'), 'ask')).toBe('You already asked. Your ask is still waiting.');
    expect(errorText(new ApiError('ask_cooldown'), 'ask')).toBe('You can ask again 12 hours after your last ask.');
    expect(errorText(new ApiError('ask_open_limit'), 'ask')).toBe("You're waiting on 5 asks. Stop waiting on one to ask again.");
    expect(errorText(new ApiError('ask_daily_limit'), 'ask')).toBe("You've reached today's limit. Try again tomorrow.");
    expect(isRetryable(new ApiError('ask_cooldown'))).toBe(false);
  });

  it('introducing two people has its own words for the shared limits, and one for a line that names the other', () => {
    expect(errorText(new ApiError('ask_open'), 'introduce')).toBe('You already introduced these two. It is still waiting.');
    expect(errorText(new ApiError('ask_open_limit'), 'introduce')).toMatch(/^You have 5 introductions waiting/);
    expect(errorText(new ApiError('ask_daily_limit'), 'introduce')).toBe("You've reached today's limit. Try again tomorrow.");
    expect(errorCode({ code: 'names_the_other' })).toBe('names_the_other');
    expect(errorText(new ApiError('names_the_other'), 'introduce')).toMatch(/^Leave out the other person's name/);
  });

  it('keeping an ask has its own words for the limit', () => {
    expect(errorText(new ApiError('ask_open_limit'), 'keep')).toBe("You're looking for 5 things already. Stop looking for one to start another.");
    expect(errorText(new ApiError('invalid_input'), 'keep')).toBe('Keep your ask under 500 characters.');
  });

  it('never tells whether a person or a request exists', () => {
    const lines = (['answer', 'ask', 'introduce', 'thank', 'chat', 'person', 'load'] as const).map((c) =>
      errorText(new ApiError('not_allowed'), c),
    );
    for (const line of lines) {
      expect(line).not.toMatch(/blocked|exist|deleted|not found|declined|rejected|expired/i);
    }
  });
});
