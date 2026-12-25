import { describe, expect, it } from 'vitest';

import { GENERIC_LINE, OFFLINE_LINE, REFUSED_LINE } from '@/lib/errors';

import { problemCopy } from './screenStateCopy';

describe('problemCopy', () => {
  it('has words of its own', () => {
    expect(problemCopy('error')).toEqual({ title: 'Something went wrong', body: "This didn't load." });
    expect(problemCopy('offline', '')).toEqual({ title: "You're offline", body: "This loads when you're back." });
  });

  it('does not say the title or the button twice', () => {
    expect(problemCopy('error', GENERIC_LINE)).toEqual({ title: 'Something went wrong', body: "This didn't load." });
    expect(problemCopy('offline', OFFLINE_LINE).body).toBe("Try again when you're back.");
  });

  it("shows any other line of a hook as it is, so a screen never says more than the hook does", () => {
    expect(problemCopy('error', REFUSED_LINE).body).toBe(REFUSED_LINE);
    expect(problemCopy('unavailable', "This person isn't in your network.")).toEqual({
      title: 'Nothing to see here',
      body: "This person isn't in your network.",
    });
  });
});
