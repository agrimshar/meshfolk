// The words of a screen that has nothing to show yet. Pure.

export type Problem = 'error' | 'offline' | 'unavailable';

export type ProblemCopy = { title: string; body: string };

const COPY: Record<Problem, ProblemCopy> = {
  error: { title: 'Something went wrong', body: "This didn't load." },
  // True of a load that waits (TanStack Query goes on with it) and of one that failed (ScreenState asks again).
  offline: { title: "You're offline", body: "This loads when you're back." },
  unavailable: { title: 'Nothing to see here', body: "This isn't available." },
};

/**
 * What a state says. `message` is a hook's line from src/lib/errors.ts, shown as it is under the
 * title. What the screen says already is left out: the title's own words at its start, and
 * "Try again.", which is the button.
 */
export function problemCopy(problem: Problem, message?: string | null): ProblemCopy {
  const { title, body } = COPY[problem];
  if (!message) return { title, body };
  const opening = `${title}. `;
  const rest = message.startsWith(opening) ? message.slice(opening.length) : message;
  return { title, body: rest === 'Try again.' ? body : rest };
}
