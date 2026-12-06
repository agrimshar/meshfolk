import { useState } from 'react';

export type PopupPerson = { id: string; firstName: string };

/**
 * The person a safety popup is about, kept while the popup plays its exit: a caller may
 * clear `person` the moment it closes, and the title must not go blank on the way out.
 */
export function useKeptPerson(person: PopupPerson | null): PopupPerson | null {
  const [kept, setKept] = useState(person);
  // Stored information from earlier renders (no effect): compare by value, since callers
  // build a new object each render.
  if (person && (person.id !== kept?.id || person.firstName !== kept.firstName)) setKept(person);
  return person ?? kept;
}
