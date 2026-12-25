import { describe, expect, it } from 'vitest';

import {
  REPORT_FAILED_LINE,
  REPORT_REASONS,
  blockedCopy,
  blockedCount,
  blockedRow,
  canRetryReport,
  profileMenuCopy,
  removeCopy,
  reportCopy,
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

describe('Report (39)', () => {
  it('has every reason the server knows, once', () => {
    expect(REPORT_REASONS.map((r) => r.key).sort()).toEqual(
      ['child_safety', 'harassment', 'impersonation', 'other', 'sexual_content', 'spam', 'threats'],
    );
  });
  it('says to call for help where someone can be in danger, and nowhere else', () => {
    expect(REPORT_REASONS.filter((r) => r.sub).map((r) => r.key)).toEqual(['threats', 'child_safety']);
  });
  it('says what is reported and who reads it', () => {
    expect(reportCopy('Sam')).toMatchObject({ title: 'Report Sam', body: "The meshfolk team reads every report. Sam isn't told.", alsoBlock: 'Block Sam as well' });
    expect(reportCopy('Sam', true)).toMatchObject({ title: 'Report this message', body: "The meshfolk team gets a copy of it. Sam isn't told." });
  });
});

describe('Report sent (F6)', () => {
  it('says the report went through and who is not told', () => {
    expect(reportSentCopy('Agrim', false)).toEqual({
      title: 'Report sent',
      body: "Thanks. Someone on the team reads it, and can suspend an account that breaks the rules. Agrim isn't told.",
      blocked: null,
      done: 'Done',
    });
  });
  it('adds the block line after a block', () => {
    expect(reportSentCopy('Agrim', true).blocked).toBe("You've also blocked Agrim.");
  });
  it('uses the handoff line when a new try can work', () => {
    expect(REPORT_FAILED_LINE).toBe("Couldn't send the report. Try again.");
    expect(reportFailureLine('report', 'unknown', 'Something went wrong. Try again.')).toBe(REPORT_FAILED_LINE);
  });
  it('never says "Try again" for what will be refused again', () => {
    const gone = "That didn't go through.";
    expect(reportFailureLine('report', 'not_allowed', gone)).toBe(gone);
    expect(canRetryReport('unknown')).toBe(true);
    expect(canRetryReport('network')).toBe(true);
    for (const code of ['not_allowed', 'rate_limited', 'invalid_input', 'refused'] as const) expect(canRetryReport(code)).toBe(false);
  });
  it('keeps the line that says why when the same press cannot work yet', () => {
    const offline = "You're offline. Try again when you're back.";
    const limit = "You've sent a lot of reports this hour. Try again in an hour.";
    const long = 'Keep the note under 500 characters.';
    expect(reportFailureLine('report', 'network', offline)).toBe(offline);
    expect(reportFailureLine('report', 'rate_limited', limit)).toBe(limit);
    expect(reportFailureLine('report', 'invalid_input', long)).toBe(long);
  });
  it('says the report is stored when only the block failed', () => {
    expect(reportFailureLine('block', 'rate_limited', 'Too many blocks today. Try again tomorrow.')).toBe(
      'Report sent. Too many blocks today. Try again tomorrow.',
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
      title: 'Blocked people',
      body: "They can't find, message or ask you. They aren't told.",
      emptyTitle: 'Nobody blocked',
      emptyBody: 'You can block someone from the menu on their page.',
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
  it('counts for the row in Settings, and says nothing at 0', () => {
    expect(blockedCount(undefined)).toBeNull();
    expect(blockedCount([])).toBeNull();
    expect(blockedCount([{}, {}])).toBe('2');
  });
});
