import { View } from 'react-native';

import { useNetworkQuery } from '@/features/network/queries';
import { nav, routes } from '@/lib/nav';
import { useTheme } from '@/theme';

import { EntryRow } from './EntryRow';
import { madeCopy } from './madeModel';
import { canIntroduce } from './pairModel';
import { useIntroductionsQuery } from './queries';

/**
 * The first row of the People list (PeopleScreen). It comes with the second person met: "Introduce two
 * people", which starts one, and from the first on "Introductions you made", the list, where the next
 * one starts.
 */
export function IntroductionsEntry() {
  const { colors, space, stroke } = useTheme();
  const network = useNetworkQuery();
  const made = useIntroductionsQuery();
  const some = Boolean(made.data?.introductions.length);
  if (!some && !canIntroduce(network.data ?? [])) return null;
  return (
    <View style={{ marginBottom: space[3], borderBottomWidth: stroke.hairline, borderBottomColor: colors.outline }}>
      <EntryRow
        label={some ? madeCopy.title : madeCopy.introduce}
        onPress={() => nav.push(some ? routes.introductions : routes.introduce({ from: 'people' }))}
      />
    </View>
  );
}
