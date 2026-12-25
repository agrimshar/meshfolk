import { useEffect, useRef, type ComponentRef } from 'react';
import { Platform, View } from 'react-native';
import Animated, { ReduceMotion, useAnimatedStyle, useSharedValue, withDelay, withTiming } from 'react-native-reanimated';

import { Button, IconButton, icons, StepCard, useFrameInsets, useToastTop } from '@/components';
import { isKeyboardFocus } from '@/components/focusVisible';
import { useTourTarget } from '@/features/tour/targets';
import { useReducedMotion, useTheme } from '@/theme';

import { FadesIn } from './FadesIn';
import type { HomeLayout } from './homeLayout';
import type { HomeCard } from './hooks';

/**
 * The row over the tab bar, over the map: "All people" as a glass pill in the middle
 * (.mf-allpeople). A card, most often the next step, takes the room at its start, and the pill
 * becomes a round button beside it. `allPeople` null: nobody met yet, so the card has the row to itself.
 *
 * A toast stands in this place, over the map it would lie on a face: the row makes way while it shows,
 * and while somebody takes a place on the map (`aside`), whose name the toast then says.
 *
 * Web: a card put away with the keyboard hands the focus to "All people".
 */
export function HomeRow({
  home,
  card,
  allPeople,
  aside = false,
}: {
  home: HomeLayout;
  card: HomeCard | null;
  allPeople: { label: string; onPress: () => void } | null;
  aside?: boolean;
}) {
  const { layout, motion, space } = useTheme();
  const frame = useFrameInsets();
  const toast = useToastTop() > 0;
  // With nothing in it the row is away as well: what comes first fades in.
  const away = toast || aside || (!card && !allPeople);
  const reduced = useReducedMotion();
  const shown = useSharedValue(away ? 0 : 1);
  useEffect(() => {
    const { durations, easings } = motion;
    const duration = reduced ? durations.reduced : away ? durations.listOut : durations.listIn;
    const reduceMotion = ReduceMotion.Never;
    const fade = withTiming(away ? 0 : 1, { duration, easing: easings.fade, reduceMotion });
    // Between somebody's coming and the words about it, it does not look in. Reduced motion waits as well.
    shown.set(away ? fade : withDelay(durations.listIn, fade, reduceMotion));
  }, [away, shown, reduced, motion]);
  const fades = useAnimatedStyle(() => ({ opacity: shown.get() }));
  const pillRef = useTourTarget('networkAllPeople');
  const key = card?.key ?? '';

  const row = useRef<ComponentRef<typeof View>>(null);
  const putAway = useRef(false);
  useEffect(() => {
    // Again when another card comes: "All people" is drawn anew beside it.
    if (!putAway.current) return;
    putAway.current = document.activeElement === document.body;
    const buttons = (row.current as unknown as HTMLElement | null)?.querySelectorAll<HTMLElement>('button, [role="button"]');
    if (putAway.current && buttons) buttons[buttons.length - 1]?.focus();
  }, [key]);

  if (!card && !allPeople) return null;
  return (
    <Animated.View
      ref={row}
      // The prop: in `style` the web does not know "box-none", and stays at "none".
      pointerEvents={away ? 'none' : 'box-none'}
      style={[
        {
          position: 'absolute',
          left: space[4],
          right: space[4],
          bottom: frame.bottom(layout.allPeopleBottom),
          height: home.row,
          zIndex: 1,
          flexDirection: 'row',
          alignItems: 'flex-end',
          justifyContent: 'center',
          gap: space[2],
        },
        fades,
      ]}
    >
      {card ? (
        <FadesIn key={key} style={{ flex: 1, minWidth: 0, flexDirection: 'row' }}>
          <StepCard
            icon={icons.people}
            face={card.face ?? undefined}
            title={card.title}
            action={{ label: card.action, onPress: card.act }}
            onDismiss={() => {
              putAway.current = Platform.OS === 'web' && isKeyboardFocus();
              card.dismiss();
            }}
            lines={home.lines}
          />
        </FadesIn>
      ) : null}
      {allPeople ? (
        // The tour measures this view: the button itself, not the row.
        <View ref={pillRef} collapsable={false} testID="network-all-people">
          {card ? (
            <IconButton icon={icons.allPeople} accessibilityLabel={allPeople.label} onPress={allPeople.onPress} />
          ) : (
            <Button variant="glass" size="sm" icon={icons.allPeople} {...allPeople} />
          )}
        </View>
      ) : null}
    </Animated.View>
  );
}
