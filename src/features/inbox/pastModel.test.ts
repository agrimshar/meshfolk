import { describe, expect, it } from 'vitest';

import { pastRow, pastSections, targetsLine } from './pastModel';
import { agrim, dev, maya, NOW, priya, req } from './testRequests';

describe('pastSections', () => {
  it('groups by month, newest first, once each', () => {
    const introduced = req({
      id: 'p1',
      role: 'mutual',
      status: 'accepted',
      outcome: 'vouched',
      requester: maya,
      mutual: agrim,
      targets: [{ person: priya, status: 'accepted', note: 'n', conversation_id: 'c1' }],
      asked_at: '2026-10-30T10:00:00Z',
    });
    const passed = req({ id: 'p2', role: 'mutual', status: 'closed', outcome: 'passed', requester: maya, mutual: agrim, asked_at: '2026-10-21T10:00:00Z' });
    const asked = req({ id: 'p3', role: 'requester', status: 'closed', asked_at: '2026-11-20T10:00:00Z' });
    const notNow = req({
      id: 'p4',
      role: 'target',
      status: 'closed',
      outcome: 'ignored',
      requester: maya,
      mutual: dev,
      asked_at: null,
      vouched_at: '2026-12-01T10:00:00Z',
    });
    const sections = pastSections([introduced, passed, asked], [asked, notNow], NOW);
    expect(sections.map((s) => s.label)).toEqual(['December', 'November 2026', 'October 2026']);
    expect(sections[0]?.rows[0]).toMatchObject({ title: 'Dev wanted you to meet Maya', line: 'You said not now. Tuesday' });
    expect(sections[1]?.rows).toMatchObject([{ title: 'You asked Sam', ask: 'Someone who has raised a seed round.', line: 'Closed. Asked Nov\u00a020', mine: true }]);
    expect(sections[2]?.rows.map((r) => [r.title, r.ask, r.line])).toEqual([
      // Written to Sam and read by Agrim here: only a greeting to the reader is taken off.
      ['You introduced Maya to Priya', 'Hi Sam, I am looking for someone who has raised a seed round.', 'Opened. Asked Oct\u00a030'],
      ['Maya asked you', 'Hi Sam, I am looking for someone who has raised a seed round.', 'You passed. Asked Oct\u00a021'],
    ]);
  });

  it('labels a month of another year with its year', () => {
    const lastYear = req({ id: 'y', role: 'requester', status: 'closed', asked_at: '2025-11-20T10:00:00Z' });
    expect(pastSections([lastYear], [], NOW)[0]).toMatchObject({ label: 'November 2025', rows: [{ line: 'Closed. Asked Nov\u00a020,\u00a02025' }] });
  });
});

describe('pastRow', () => {
  const introduced = req({
    id: 'v',
    role: 'mutual',
    status: 'accepted',
    outcome: 'vouched',
    conversation_id: 'c9',
    targets: [
      { person: priya, status: 'accepted', note: 'n1', conversation_id: 'c9' },
      { person: dev, status: 'closed', note: 'n2', conversation_id: null },
    ],
  });

  it('says "introduced" only of those who said yes, and how it ended for each', () => {
    expect(pastRow(introduced, NOW)).toMatchObject({
      title: 'You introduced Agrim to Priya',
      line: 'Priya: said yes. Dev: closed. Asked today',
      href: '/chat/c9',
      mine: false,
    });
    expect(targetsLine([])).toBe('');
  });

  it('nobody was introduced without a yes, for the one who tried', () => {
    const [first, second] = introduced.targets ?? [];
    const closed = { ...introduced, status: 'closed' as const, conversation_id: null, targets: [{ ...first!, status: 'closed' as const }] };
    expect(pastRow(closed, NOW)).toMatchObject({ title: 'You wanted Agrim to meet Priya', line: 'Closed. Asked today', href: null });
    const both = { ...closed, targets: [...closed.targets, second!] };
    // Each of them closed: once is enough.
    expect(pastRow(both, NOW)).toMatchObject({ title: 'You wanted Agrim to meet Priya and Dev', line: 'Closed. Asked today' });
    // Whoever left the app has no name any more.
    expect(pastRow({ ...closed, targets: [] }, NOW).title).toBe('You wanted Agrim to meet someone');
  });

  it('nor for the one who was to meet them', () => {
    const asked = req({ id: 't', role: 'target', status: 'closed', asked_at: null, vouched_at: '2026-11-20T10:00:00Z' });
    expect(pastRow(asked, NOW)).toMatchObject({ title: 'Sam wanted you to meet Agrim', line: 'Closed. Nov\u00a020' });
    expect(pastRow({ ...asked, outcome: 'ignored', vouched_at: '2026-12-05T10:00:00Z' }, NOW).line).toBe('You said not now. Today');
    const yes = { ...asked, status: 'accepted' as const };
    expect(pastRow(yes, NOW)).toMatchObject({ title: 'Sam introduced you to Agrim', line: 'You said yes. Introduced Nov\u00a020' });
  });

  it('says it when somebody helped, on both sides', () => {
    expect(pastRow(req({ id: 'h', role: 'mutual', status: 'accepted', helped: true, targets: [] }), NOW).title).toBe('You helped Agrim');
    expect(pastRow(req({ id: 'h', role: 'requester', status: 'accepted', helped: true }), NOW).title).toBe('Sam can help');
  });

  it('never says why an ask of mine closed', () => {
    const row = pastRow(req({ id: 'r', role: 'requester', status: 'closed' }), NOW);
    expect(row.accessibilityLabel).toBe('You asked Sam. Someone who has raised a seed round. Closed. Asked today');
    expect(pastRow(req({ id: 'r', role: 'requester', status: 'closed', outcome: 'passed' }), NOW)).toEqual(row);
  });
});
