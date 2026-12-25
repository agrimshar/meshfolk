import { afterEach, describe, expect, it, vi } from 'vitest';

import { ApiError } from './api';
import {
  failureCode,
  failureDetails,
  forgetReports,
  noteRoute,
  recentFailures,
  report,
  REPORTS_KEY,
  resetReports,
  routePattern,
  startReports,
  supportDetails,
} from './report';

const ID = '3f1c2a4e-8b7d-4c3a-9e2f-1a2b3c4d5e6f';

function memory(initial: Record<string, string> = {}) {
  const data = new Map(Object.entries(initial));
  return {
    data,
    getItem: (key: string) => Promise.resolve(data.get(key) ?? null),
    setItem: (key: string, value: string) => Promise.resolve(void data.set(key, value)),
    removeItem: (key: string) => Promise.resolve(void data.delete(key)),
  };
}

const written = () => new Promise((resolve) => setTimeout(resolve, 0));

afterEach(resetReports);

describe('what an entry says', () => {
  it('names the code, the status and the server code, never the message', () => {
    expect(failureCode(new ApiError('unknown', { status: 503, cause: { message: 'upstream: Priya' } }))).toBe('unknown 503');
    expect(failureCode(new ApiError('refused', { status: 400, cause: { message: 'ask_paused', code: 'P0001' } }))).toBe(
      'refused 400 ask_paused',
    );
    const duplicate = { code: '23505', message: 'Key (first_name)=(Priya) already exists.' };
    expect(failureCode(new ApiError('refused', { status: 409, cause: duplicate }))).toBe('refused 409 23505');
    expect(failureCode(new TypeError("Cannot read properties of 'Priya'"))).toBe('TypeError');
    expect(failureCode({ code: 'queue_damaged' })).toBe('queue_damaged');
  });

  it('falls back to unknown for anything that could carry a value', () => {
    const named = new Error('x');
    named.name = `Chat ${ID}`;
    for (const odd of [null, undefined, 'Priya', 7, named, { code: ID }, { code: 'Priya Sharma' }, { code: `chat_${ID}` }]) {
      expect(failureCode(odd)).toBe('unknown');
    }
  });

  it('keeps the pattern of the route, never an id', () => {
    expect(routePattern(['(tabs)', 'network', 'people'])).toBe('/network/people');
    expect(routePattern(['chat', '[id]'])).toBe('/chat/[id]');
    expect(routePattern(['c', 'AbCd1234'])).toBe('/c/[id]');
    expect(routePattern(['chat', ID])).toBe('/chat/[id]');
    expect(routePattern([])).toBe('/');
  });

  it('copies the code, the route and the release only', async () => {
    await startReports({ storage: null, release: '1.1.0+3f2a91bc' });
    noteRoute(['chat', '[id]']);
    expect(failureDetails(new TypeError('Priya'))).toBe('TypeError\n/chat/[id]\n1.1.0+3f2a91bc');
  });
});

describe('the log on the device', () => {
  it('keeps the last 20, across a restart, with nothing else in them', async () => {
    const storage = memory();
    await startReports({ storage, release: '1.1.0' });
    for (let i = 0; i < 25; i += 1) {
      noteRoute([i % 2 ? 'network' : 'inbox']);
      report(new ApiError('unknown', { status: 500 + i, cause: { message: `Priya wrote ${ID}` } }), 'query');
    }
    expect(recentFailures()).toHaveLength(20);
    expect(recentFailures().at(-1)?.code).toBe('unknown 524');
    await written();
    const text = storage.data.get(REPORTS_KEY) ?? '';
    expect(text).not.toMatch(/Priya|3f1c2a4e/);
    expect(Object.keys((JSON.parse(text) as object[])[0]).sort()).toEqual(['at', 'code', 'release', 'route', 'where']);

    resetReports();
    await startReports({ storage, release: '1.1.1' });
    report(new TypeError(), 'screen');
    expect(recentFailures()).toHaveLength(20);
    expect(recentFailures().at(-1)).toMatchObject({ code: 'TypeError', where: 'screen', release: '1.1.1' });

    // Signing out: nothing left, also not from a save that was still waiting.
    report(new RangeError(), 'screen');
    forgetReports();
    await written();
    expect(storage.data.has(REPORTS_KEY)).toBe(false);
  });

  it('counts one error once, and the same failure in a row as one entry', () => {
    const error = new ApiError('unknown', { status: 500 });
    report(error, 'query');
    report(error, 'action');
    report(new ApiError('unknown', { status: 500 }), 'query');
    expect(recentFailures()).toHaveLength(1);
    report(new ApiError('unknown', { status: 502 }), 'query');
    expect(recentFailures()).toHaveLength(2);
  });

  it('keeps what failed before the log was read, and starts again when it cannot be read', async () => {
    const storage = memory({ [REPORTS_KEY]: 'not json' });
    report(new TypeError(), 'screen');
    await startReports({ storage, release: '1.1.0' });
    expect(recentFailures()).toHaveLength(1);
    await written();
    expect(JSON.parse(storage.data.get(REPORTS_KEY) ?? '')).toHaveLength(1);
  });

  it('is told to support as text: this release, then the newest first', async () => {
    const at = '2026-12-24T18:05:41.120Z';
    const kept = { code: 'refused 400 ask_paused', where: 'query', route: '/chat/[id]', release: '1.1.0', at };
    await startReports({ storage: memory({ [REPORTS_KEY]: JSON.stringify([kept]) }), release: '2.0.0' });
    vi.setSystemTime('2026-12-25T07:00:00Z');
    report(new TypeError('Priya'), 'screen');
    vi.useRealTimers();
    expect(supportDetails()).toBe(
      'meshfolk 2.0.0\n2026-12-25 07:00 UTC, screen, TypeError, /, 2.0.0\n2026-12-24 18:05 UTC, query, refused 400 ask_paused, /chat/[id], 1.1.0',
    );
    forgetReports();
    expect(supportDetails()).toBe('meshfolk 2.0.0\nNothing went wrong lately.');
  });
});
