import { View } from 'react-native';

import { avatarSizes, Icon, icons, Text, Touchable } from '@/components';
import { useTheme } from '@/theme';

/**
 * A quiet way into introducing people, on the paper: the thread's icon where a face stands in a list,
 * the words, a chevron.
 */
export function EntryRow({ label, onPress }: { label: string; onPress: () => void }) {
  const { space } = useTheme();
  return (
    <Touchable feedback="row" onPress={onPress} style={{ flexDirection: 'row', alignItems: 'center', gap: space[3], minHeight: space[14], paddingVertical: space[2] }}>
      <View style={{ width: avatarSizes.md, alignItems: 'center' }}>
        <Icon icon={icons.introduce} />
      </View>
      <Text variant="bodyStrong" style={{ flex: 1 }}>
        {label}
      </Text>
      <Icon icon={icons.rowChevron} color="onSurfaceVariant" />
    </Touchable>
  );
}
