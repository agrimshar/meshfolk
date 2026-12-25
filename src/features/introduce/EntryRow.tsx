import { View } from 'react-native';

import { avatarSizes, Icon, icons, Text, Touchable } from '@/components';
import { useFontScale, useTheme } from '@/theme';

/**
 * A quiet way into introducing people, on the paper: the thread's icon where a face stands in a list,
 * the words, a chevron. `face`: the size of the faces over it, so that the words stand under theirs. At
 * large text the words need that room themselves.
 */
export function EntryRow({ label, onPress, face = 'md' }: { label: string; onPress: () => void; face?: 'sm' | 'md' }) {
  const { layout, space } = useTheme();
  const largeText = useFontScale() >= layout.largeText;
  return (
    <Touchable feedback="row" onPress={onPress} style={{ flexDirection: 'row', alignItems: 'center', gap: largeText ? space[2] : space[3], minHeight: space[14], paddingVertical: space[2] }}>
      <View style={{ width: largeText ? undefined : avatarSizes[face], alignItems: 'center' }}>
        <Icon icon={icons.introduce} />
      </View>
      <Text variant="bodyStrong" style={{ flex: 1 }}>
        {label}
      </Text>
      <Icon icon={icons.rowChevron} color="onSurfaceVariant" />
    </Touchable>
  );
}
