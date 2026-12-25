import { StyleSheet, View } from 'react-native';

import { Dot, IconButton, icons } from '@/components';
import { useTheme } from '@/theme';

import { chatCopy } from './model';

export type NewestButtonProps = {
  /** Somebody has written since I scrolled up: the app's dot on its rim, and it says so. */
  fresh: boolean;
  /** Above what stands at the foot of the screen. */
  bottom: number;
  onPress: () => void;
  /** Web: a wheel turned over it, in px down. It lies on the thread, which must still scroll. */
  onWheel: (by: number) => void;
};

/** The round button over a thread that is scrolled up: back to its newest message. */
export function NewestButton({ fresh, bottom, onPress, onWheel }: NewestButtonProps) {
  const { space } = useTheme();
  const wheel = { onWheel: (e: { nativeEvent: { deltaY: number } }) => onWheel(e.nativeEvent.deltaY) };
  return (
    <View style={{ position: 'absolute', right: space[4], bottom }} {...wheel}>
      <IconButton icon={icons.newest} accessibilityLabel={fresh ? chatCopy.newest.fresh : chatCopy.newest.label} onPress={onPress} />
      {fresh ? (
        <View style={styles.dot}>
          <Dot />
        </View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  dot: { position: 'absolute', top: 4, right: 4, pointerEvents: 'none' },
});
