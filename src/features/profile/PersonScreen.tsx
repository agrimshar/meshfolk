import { useLocalSearchParams } from 'expo-router';

import { PersonPage } from './PersonPage';
import { usePerson } from './usePerson';

/**
 * Someone I met. Route: app/person/[id].tsx, over the tabs. "Message" is the filled button, with
 * "Ask Sam for help" beside it. An introduced contact's id goes on to /intro/<id>.
 */
export function PersonScreen() {
  const { id } = useLocalSearchParams<{ id: string | string[] }>();
  return <PersonPage m={usePerson((Array.isArray(id) ? id[0] : id) ?? '')} />;
}
