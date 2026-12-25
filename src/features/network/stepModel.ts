// The one next step on Network, in words (docs/product.md, "One next step"). The server decides
// which one; here is what it says and where it goes. Pure.
import { thankCopy, type Thankable } from '@/features/introduce/madeModel';
import type { NextStep } from '@/lib/api.types';
import { calendarDaysAgo, joinNames, shortDate } from '@/lib/format';
import { routes } from '@/lib/routes';

export type StepGo =
  | { to: 'place'; href: string }
  /** The popup in which I answer whoever scanned my code. */
  | { to: 'scanned'; id: string }
  | { to: 'thank'; thanks: Thankable }
  /** My own ask, opened: its words, and the two ways on. */
  | { to: 'asked'; id: string };

export type StepVM = {
  kind: NextStep['kind'];
  ref: string;
  /** Null: about several people, or about me. */
  face: number | null;
  /** What happened. */
  title: string;
  /** What to do about it. */
  action: string;
  go: StepGo;
};

/** Longer names are cut, sooner where a title has two, so what happened still fits beside them. */
const NAME_MAX = 18;
const PAIR_MAX = 12;
const short = (name: string, max: number = NAME_MAX) => {
  const letters = Array.from(name);
  return letters.length > max ? `${letters.slice(0, max - 1).join('').trimEnd()}…` : name;
};

/** "yesterday"; "on Dec 20" for a phone that was asleep since. `day` is a date without a time. */
function whenMet(day: string, now: Date): string {
  const [y, m, d] = day.split('-').map(Number);
  const then = new Date(y, m - 1, d);
  const ago = calendarDaysAgo(then, now);
  if (ago <= 0) return 'today';
  return ago === 1 ? 'yesterday' : `on ${shortDate(then, now).replace(' ', '\u00a0')}`;
}

/** Null for a kind that this build does not know. */
export function stepVM(step: NextStep, now: Date): StepVM | null {
  const { kind, ref } = step;
  switch (step.kind) {
    case 'link_ask': {
      const name = short(step.person.first_name);
      return {
        kind, ref, face: step.person.avatar,
        title: `${name} scanned your code`,
        action: 'Answer',
        go: { to: 'scanned', id: ref },
      };
    }
    case 'answer_ask': {
      const name = short(step.person.first_name);
      return {
        kind, ref, face: step.person.avatar,
        title: `${name} asked you for help`,
        action: 'See the ask',
        go: { to: 'place', href: routes.inboxRequests },
      };
    }
    case 'answer_offer': {
      const name = short(step.person.first_name);
      return {
        kind, ref, face: step.person.avatar,
        title: `${name} wants to introduce you`,
        action: 'Read why',
        go: { to: 'place', href: routes.inboxRequests },
      };
    }
    case 'opened': {
      const name = short(step.person.first_name);
      return {
        kind, ref, face: step.person.avatar,
        title: step.other
          ? `${short(step.other.first_name, PAIR_MAX)} introduced you to ${short(step.person.first_name, PAIR_MAX)}`
          : `You were introduced to ${name}`,
        action: 'Say hello',
        go: { to: 'place', href: routes.chat(step.conversation_id) },
      };
    }
    case 'ask_found': {
      const name = short(step.person.first_name);
      return {
        kind, ref, face: step.person.avatar,
        title: step.direct ? `${name} may be able to help` : `${name} may now know someone`,
        action: 'See the ask',
        go: { to: 'place', href: routes.asks },
      };
    }
    case 'met': {
      const [first, ...others] = step.people;
      if (!first) return null;
      const names = step.people.map((p) => short(p.first_name, others.length === 1 ? PAIR_MAX : NAME_MAX));
      const who = others.length > 1 ? `${names[0]} and ${others.length} others` : joinNames(names);
      return {
        kind, ref, face: others.length > 0 ? null : first.avatar,
        title: `You met ${who} ${whenMet(ref, now)}`,
        action: 'Write a private line',
        go: { to: 'place', href: others.length > 0 ? routes.people : routes.writeLine(first.id) },
      };
    }
    case 'thanks': {
      const { person, other, conversation_id } = step;
      const words = thankCopy({
        introducer: { ...person, first_name: short(person.first_name, PAIR_MAX) },
        other: { ...other, first_name: short(other.first_name, PAIR_MAX) },
      });
      return {
        kind, ref, face: person.avatar,
        title: words.step,
        action: words.thank,
        go: { to: 'thank', thanks: { conversation_id, introducer: person, other, ask_now: true } },
      };
    }
    // The same words however it ended, and never the ask itself: the map may be seen by somebody else.
    case 'ask_closed':
      return {
        kind, ref, face: null,
        title: 'Your ask has closed',
        action: 'See the ask',
        go: { to: 'asked', id: ref },
      };
    default:
      return null;
  }
}
