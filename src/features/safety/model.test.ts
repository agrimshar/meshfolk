import { describe, expect, it } from 'vitest';

import {
  REPORT_FAILED_LINE,
  blockedCopy,
  blockedCount,
  blockedRow,
  profileMenuCopy,
  removeCopy,
  reportFailureLine,
  reportSentCopy,
} from './model';

describe('profile menu (38, fixes F20)', () => {
  it('puts Remove from network first, with its caption', () => {
    const m = profileMenuCopy('Agrim');
    expect(Object.keys(m)).toEqual(['title', 'remove', 'report', 'block', 'cancel']);
    expect(m.remove).toEqual({ label: 'Remove from network', sub: 'Quietly, without blocking.' });
    expect(m.report.label).toBe('Report Agrim');
    expect(m.block.label).toBe('Block Agrim');
  });
});

describe('Report sent (F6)', () => {
  it('says the report went through and who is not told', () => {
    expect(reportSentCopy('Agrim', false)).toEqual({
      title: 'Report sent',
      body: "Thanks. Only the meshfolk team sees it. Agrim isn't told.",
      blocked: null,
      done: 'Done',
    });
  });
  it('adds the block line after "Also block"', () => {
    expect(reportSentCopy('Agrim', true).blocked).toBe("You've also blocked Agrim.");
  });
  it('uses the handoff line when a new try can work', () => {
    expect(REPORT_FAILED_LINE).toBe("Couldn't send the report. Try again.");
    expect(reportFailureLine('report', 'unknown', 'Something went wrong. Try again.')).toBe(REPORT_FAILED_LINE);
    expect(reportFailureLine('report', 'not_allowed', 'Something went wrong. Try again.')).toBe(REPORT_FAILED_LINE);
  });
  it('keeps the line that says why when the same press cannot work yet', () => {
    const offline = "You're offline. Try again when you're back.";
    const limit = "You've sent a lot of reports this hour. Try again later.";
    const long = 'Keep the note under 500 characters.';
    expect(reportFailureLine('report', 'network', offline)).toBe(offline);
    expect(reportFailureLine('report', 'rate_limited', limit)).toBe(limit);
    expect(reportFailureLine('report', 'invalid_input', long)).toBe(long);
  });
  it('says the report is stored when only the block failed', () => {
    expect(reportFailureLine('block', 'rate_limited', 'Too many blocks today. Try again later.')).toBe(
      'Report sent. Too many blocks today. Try again later.',
    );
  });
});

describe('Remove from network (F20)', () => {
  it('has the handoff copy, the first mode selected by default being "only mine"', () => {
    const c = removeCopy('Agrim');
    expect(c.title).toBe('Remove Agrim?');
    expect(c.modes).toEqual([
      { both: false, label: 'Only from my network', sub: 'You stop seeing Agrim. Agrim still sees you and can message you.' },
      {
        both: true,
        label: 'For both of us',
        sub: "You leave each other's networks. Agrim isn't told, but you'll be gone from theirs. Scan in person to reconnect.",
      },
    ]);
    expect(c.confirm).toBe('Remove');
    expect(c.cancel).toBe('Cancel');
    expect(c.done).toBe('Removed Agrim.');
  });
});

describe('Blocked (F7)', () => {
  it('has the screen copy', () => {
    expect(blockedCopy).toMatchObject({
      title: 'Blocked',
      body: "They can't find, message or ask you. They aren't told.",
      empty: 'Nobody blocked.',
      unblocked: 'Unblocked. Scan in person to connect again.',
    });
  });
  it('writes a row: name, face, "Unblock" labelled with the name', () => {
    expect(blockedRow({ id: 's', first_name: 'Sam', avatar: 1 })).toEqual({
      id: 's',
      firstName: 'Sam',
      face: 1,
      unblockLabel: 'Unblock',
      accessibilityLabel: 'Unblock Sam',
    });
  });
  it('counts for the row on Your profile and hides it at 0', () => {
    expect(blockedCount(undefined)).toBeNull();
    expect(blockedCount([])).toBeNull();
    expect(blockedCount([{}, {}])).toBe('2');
  });
});
