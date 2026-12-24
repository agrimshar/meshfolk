import { describe, expect, it } from 'vitest';

import type { MyData } from '@/lib/api.types';

import { exportPage } from './exportPage';

const at = '2026-12-02T09:05:00Z';

const data: MyData = {
  exported_at: at,
  profile: {
    email: 'dev@meshfolk.test',
    first_name: 'Dev',
    sentence: 'Bikes & "boats" <b>',
    tags: ['bikes', 'sailing'],
    avatar: 2,
    wears: 6,
    joined_at: at,
    updated_at: at,
    adult_confirmed_at: at,
  },
  connections: [
    {
      first_name: '<script>alert(1)</script>',
      kind: 'met',
      connected_at: at,
      introduced_by: null,
      note: { text: "Knows everyone's boat", written_at: at },
      meetings: [{ met_at: at, how: 'scan' }, { met_at: at, how: null }],
    },
    { first_name: 'Nora', kind: 'introduced', connected_at: at, introduced_by: 'Sam', note: null, meetings: [] },
  ],
  link_asks: [
    { asked_at: at, status: 'connected', first_name: 'Priya' },
    { asked_at: at, status: 'asked', first_name: null },
  ],
  asks: [{ asked: 'Sam', message: 'Who fixes masts?', tags: ['masts'], asked_at: at, status: 'accepted', helped: false, introduced_to: 'Nora' }],
  kept_asks: [
    { message: 'Who restores <old> boats?', tags: ['boats'], kept_at: at, closes_at: '2027-01-31T09:05:00Z', found: [{ first_name: 'Ana', told_at: '2026-12-08T09:05:00Z' }] },
  ],
  closed_steps: [{ kind: 'met', closed_at: at }, { kind: 'from_a_newer_server', closed_at: at }],
  introductions: [
    {
      people: [
        { first_name: 'Mina', note: 'Omar sails <too>' },
        { first_name: 'Omar', note: 'Mina has a boat' },
      ],
      made_at: '2026-12-01T09:05:00Z',
      status: 'opened',
    },
    { people: [], made_at: '2026-12-03T09:05:00Z', status: 'closed' },
  ],
  introduced: [
    { by: 'Ana', offered_at: at, answer: 'yes', answered_at: '2026-12-03T09:05:00Z', introduced_to: 'Jun' },
    { by: 'Lena', offered_at: at, answer: null, answered_at: null, introduced_to: null },
  ],
  vouches: [{ for: 'Sam', to: 'Nora', note: 'Kind and on time', vouched_at: at }],
  messages: [
    { chat_with: ['Nora', 'Sam'], body: 'Hello\nyou two', sent_at: at },
    { chat_with: [], body: 'Anyone here', sent_at: at },
  ],
  blocked: [],
  settings: {
    ai_enabled: null,
    tour_done_at: null,
    time_zone: 'Europe/Berlin',
    notifications: { introductions: true, messages: false, reminders: true, paused_until: null },
    muted_chats: [['Nora', 'Sam']],
  },
};

describe('exportPage', () => {
  const page = exportPage(data, 'en-US');

  it('shows what each person wrote, and runs none of it', () => {
    expect(page).toContain('Bikes &amp; &quot;boats&quot; &lt;b&gt;');
    expect(page).toContain('&lt;script&gt;alert(1)&lt;/script&gt;');
    expect(page).not.toContain('<script');
    expect(page).toContain("default-src 'none'");
    expect(page).not.toMatch(/https?:/);
  });

  it('has every part, also an empty one', () => {
    for (const title of ['You', 'Your connections', 'Codes you opened as a link', 'What you asked for', 'Still looking for', 'People you introduced', 'Introductions offered to you', 'Messages you wrote', 'People you blocked', 'Cards you closed', 'Your settings']) {
      expect(page).toContain(`<h2>${title}</h2>`);
    }
    expect(page).toContain('Nobody.');
  });

  it('says how two people met, who introduced them, and what became of an ask', () => {
    expect(page).toMatch(/Met Wednesday, December 2, 2026, by scan/);
    expect(page).toMatch(/Met Wednesday, December 2, 2026<\/p>/);
    expect(page).toContain('Introduced by Sam, Wednesday, December 2, 2026');
    expect(page).toContain('You were introduced to Nora.');
    expect(page).toContain('To Nora and Sam');
    expect(page).toContain('Hello\nyou two');
    expect(page).toContain('In a chat that is empty now');
  });

  it('names who said yes to my link, and nobody else', () => {
    const links = page.slice(page.indexOf('Codes you opened as a link'), page.indexOf('What you asked for'));
    expect(links).toContain('<h3>You asked Priya to connect</h3>');
    expect(links).toMatch(/2026, .*\. Connected</);
    expect(links).toContain('<h3>You asked someone to connect</h3>');
    expect(links).toContain('Waiting for their yes');
  });

  it('shows both kinds of introductions I made in one list, by date, with what I wrote', () => {
    const own = page.slice(page.indexOf('People you introduced'), page.indexOf('Introductions offered to you'));
    const heads = [...own.matchAll(/<h3>(.*?)<\/h3>/g)].map((m) => m[1]);
    expect(heads).toEqual(['Mina and Omar', 'Sam to Nora', 'Two people who are no longer here']);
    expect(own).toContain('Both said yes');
    expect(own).toContain('To Mina you wrote: Omar sails &lt;too&gt;');
    expect(own).toContain('To Omar you wrote: Mina has a boat');
    expect(own).toContain('You wrote: Kind and on time');
  });

  it('shows the introductions someone offered me, and my answer', () => {
    const offered = page.slice(page.indexOf('Introductions offered to you'), page.indexOf('Messages you wrote'));
    expect(offered).toContain('<h3>From Ana</h3>');
    expect(offered).toMatch(/You said yes, Thursday, December 3, 2026/);
    expect(offered).toContain('You were introduced to Jun.');
    expect(offered).toContain('<h3>From Lena</h3>');
    expect(offered).not.toContain('null');
  });

  it('shows the asks I keep, whom I heard about, and the cards I closed', () => {
    const kept = page.slice(page.indexOf('Still looking for'), page.indexOf('People you introduced'));
    expect(kept).toContain('<h3>Who restores &lt;old&gt; boats?</h3>');
    expect(kept).toContain('Kept Wednesday, December 2, 2026, until Sunday, January 31, 2027');
    expect(kept).toContain('You heard about Ana, Tuesday, December 8, 2026');
    const closed = page.slice(page.indexOf('Cards you closed'), page.indexOf('Your settings'));
    expect(closed).toContain('<h3>People you met the day before</h3>');
    expect(closed).toContain('<h3>A card on Network</h3>');
  });

  it('writes the settings in words, and dates the way the region does', () => {
    expect(page).toContain('AI helper off');
    expect(page).toContain('Introductions on, messages off, reminders on');
    expect(page).toContain('Muted chats with Nora and Sam');
    expect(exportPage(data, 'en-GB')).toContain('Wednesday, 2 December 2026');
  });
});
