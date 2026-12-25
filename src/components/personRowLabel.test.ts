import { describe, expect, it } from 'vitest';

import { personRowLabel } from './personRowLabel';

describe('personRowLabel', () => {
  it('reads title, subtitle and time', () => {
    expect(personRowLabel({ title: 'Sam' })).toBe('Sam');
    expect(personRowLabel({ title: 'Sam', subtitle: 'See you at the demo.', time: '9:41' })).toBe('Sam, See you at the demo., 9:41');
  });

  it("leaves the hook's sentence alone", () => {
    const line = 'Sam knows 2 people who can help. Ask for an introduction.';
    expect(personRowLabel({ title: 'Sam', subtitle: '2 people can help', accessibilityLabel: line })).toBe(line);
  });

  it('says New first and Muted last, with either sentence', () => {
    expect(personRowLabel({ title: 'Sam', subtitle: 'Hi', time: 'Tue', unread: true, muted: true })).toBe('New. Sam, Hi, Tue. Muted.');
    expect(personRowLabel({ title: 'Sam', accessibilityLabel: 'Chat with Sam.', unread: true })).toBe('New. Chat with Sam.');
    expect(personRowLabel({ title: 'Sam', muted: true })).toBe('Sam. Muted.');
  });
});
