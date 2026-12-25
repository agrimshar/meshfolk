import { useLocalSearchParams } from 'expo-router';

import { PersonPage } from './PersonPage';
import { usePerson } from './usePerson';

/**
 * Someone I met. Route: app/person/[id].tsx, over the tabs. "Ask for help" is the
 * filled button, with "Message" on its left. `?write=1`: they pressed "Write a private line". An introduced contact's id goes on to /intro/<id>.
 */
export function PersonScreen() {
  const { id, write } = useLocalSearchParams<{ id: string | string[]; write?: string }>();
  return <PersonPage m={usePerson((Array.isArray(id) ? id[0] : id) ?? '')} write={write === '1'} />;
}
