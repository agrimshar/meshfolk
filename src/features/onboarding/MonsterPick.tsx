import { useEffect, useRef } from 'react';
import { useWindowDimensions, View } from 'react-native';
import Animated, { useAnimatedStyle, useSharedValue, withSpring } from 'react-native-reanimated';

import { Avatar, Icon, icons, Text, Touchable } from '@/components';
import { HatchedBlob } from '@/components/hand/HatchedBlob';
import { useFontScale, useReducedMotion, useTheme } from '@/theme';

/** Below this window height the question and the field need the room (iPhone SE is 667). */
const SHORT = 620;
/** The pencil drawing behind it, as behind every monster in the app. */
const BLOB = { width: 248, height: 168 };
const SHORT_BLOB = { width: 152, height: 88 };

/**
 * The monster a person gets, large on its hatched blob, and one tap shows another: the next face
 * with another thing on, 80 looks before one comes back. A new one hops in; with Reduce Motion it is just there. Everything is one button. On a
 * short window with large text it stands small beside its label, so the field is in sight.
 */
export function MonsterPick({ face, label, spoken, onNext }: { face: number; label: string; spoken: string; onNext: () => void }) {
  const theme = useTheme();
  const still = useReducedMotion();
  const short = useWindowDimensions().height < SHORT;
  const beside = useFontScale() >= theme.layout.largeText && short;
  const size = useSharedValue(1);
  const first = useRef(true);
  useEffect(() => {
    if (first.current || still) {
      first.current = false;
      return;
    }
    size.set(0.86);
    size.set(withSpring(1, theme.motion.springs.popupPop));
  }, [face, size, still, theme]);
  const hop = useAnimatedStyle(() => ({ transform: [{ scale: size.get() }] }));

  const monster = (
    <Animated.View style={hop}>
      <Avatar face={face} size={beside ? 'chain' : short ? 'lg' : 'hero'} />
    </Animated.View>
  );
  return (
    <Touchable
      onPress={onNext}
      feedback="quiet"
      accessibilityLabel={spoken}
      style={{
        flexDirection: beside ? 'row' : 'column',
        alignSelf: beside ? 'flex-start' : 'center',
        alignItems: 'center',
        gap: beside ? theme.space[3] : theme.space[2],
        borderRadius: theme.radius.lg,
        padding: beside ? 0 : theme.space[2],
      }}
    >
      {beside ? (
        monster
      ) : (
        <HatchedBlob {...(short ? SHORT_BLOB : BLOB)} seed="your-monster">
          {monster}
        </HatchedBlob>
      )}
      <View style={{ flexShrink: 1, flexDirection: 'row', alignItems: 'center', gap: theme.space[1.5] }}>
        <Icon icon={icons.changeAvatar} size="sm" color="onSurfaceVariant" />
        <Text variant="label" color="onSurfaceVariant" style={{ flexShrink: 1 }}>
          {label}
        </Text>
      </View>
    </Touchable>
  );
}
