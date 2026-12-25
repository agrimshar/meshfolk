import { useLocalSearchParams } from 'expo-router';

import { PersonPage } from './PersonPage';
import { useIntroducedContact } from './usePerson';

/**
 * A contact I was introduced to and have not met. Route: app/intro/[id].tsx, over the tabs. The
 * same page as someone I met, with the dashed ring, no sentence (theirs to give in person), and a
 * story that ends with how to connect fully. A met contact's id goes on to /person/<id>.
 */
export function IntroducedContactScreen() {
  const { id } = useLocalSearchParams<{ id: string | string[] }>();
  return <PersonPage m={useIntroducedContact((Array.isArray(id) ? id[0] : id) ?? '')} />;
}
