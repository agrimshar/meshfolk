import { View } from 'react-native';

import { useNetworkQuery } from '@/features/network/queries';
import { nav, routes } from '@/lib/nav';
import { useTheme } from '@/theme';

import { EntryRow } from './EntryRow';
import { canIntroduce, pairCopy } from './pairModel';

/**
 * "Introduce Ben to someone", on the page of somebody I met (PersonPage). Not there while Ben is the
 * only one: with one connection there is nobody to introduce.
 */
export function IntroduceEntry({ id, firstName }: { id: string; firstName: string }) {
  const { colors, space, stroke } = useTheme();
  const network = useNetworkQuery();
  if (!canIntroduce(network.data ?? [])) return null;
  return (
    <View style={{ marginTop: space[6], marginHorizontal: space[2], borderTopWidth: stroke.hairline, borderTopColor: colors.outline }}>
      <EntryRow face="sm" label={pairCopy.entry(firstName)} onPress={() => nav.push(routes.introduce({ first: id }))} />
    </View>
  );
}
