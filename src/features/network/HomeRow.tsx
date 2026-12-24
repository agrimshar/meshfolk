import { useEffect, useRef, type ComponentRef } from 'react';
import { Platform, View } from 'react-native';
import Animated from 'react-native-reanimated';

import { Button, IconButton, icons, StepCard, useFrameInsets, useToastTop } from '@/components';
import { isKeyboardFocus } from '@/components/focusVisible';
import { useTourTarget } from '@/features/tour/targets';
import { useTheme } from '@/theme';

import { useFade } from './fade';
import type { HomeLayout } from './homeLayout';
import type { NextStepModel } from './hooks';

/**
 * The row over the tab bar, over the map: "All people" as a glass pill in the middle
 * (.mf-allpeople). A next step takes the room at its start, and the pill becomes a round button
 * beside it. `allPeople` null: nobody met yet, so the step has the row to itself.
 *
 * A toast stands in this place, over the map it would lie on a face: the row makes way while it shows.
 *
 * Web: a step put away with the keyboard hands the focus to "All people".
 */
export function HomeRow({
  home,
  next,
  allPeople,
}: {
  home: HomeLayout;
  next: Pick<NextStepModel, 'step' | 'act' | 'dismiss'>;
  allPeople: { label: string; onPress: () => void } | null;
}) {
  const { layout, space } = useTheme();
  const frame = useFrameInsets();
  const { entering } = useFade();
  const toast = useToastTop() > 0;
  const pillRef = useTourTarget('networkAllPeople');
  const { step } = next;
  const key = step ? `${step.kind} ${step.ref}` : '';

  const row = useRef<ComponentRef<typeof View>>(null);
  const putAway = useRef(false);
  useEffect(() => {
    // Again when another step comes: "All people" is drawn anew beside it.
    if (!putAway.current) return;
    putAway.current = document.activeElement === document.body;
    const buttons = (row.current as unknown as HTMLElement | null)?.querySelectorAll<HTMLElement>('button, [role="button"]');
    if (putAway.current && buttons) buttons[buttons.length - 1]?.focus();
  }, [key]);

  if (!step && !allPeople) return null;
  return (
    <View
      ref={row}
      // The prop: in `style` the web does not know "box-none", and stays at "none".
      pointerEvents={toast ? 'none' : 'box-none'}
      style={{
        position: 'absolute',
        left: space[4],
        right: space[4],
        bottom: frame.bottom(layout.allPeopleBottom),
        height: home.row,
        zIndex: 1,
        opacity: toast ? 0 : 1,
        flexDirection: 'row',
        alignItems: 'flex-end',
        justifyContent: 'center',
        gap: space[2],
      }}
    >
      {step ? (
        <Animated.View key={key} entering={entering} style={{ flex: 1, minWidth: 0, flexDirection: 'row' }}>
          <StepCard
            icon={icons.people}
            face={step.face ?? undefined}
            title={step.title}
            action={{ label: step.action, onPress: next.act }}
            onDismiss={() => {
              putAway.current = Platform.OS === 'web' && isKeyboardFocus();
              next.dismiss();
            }}
            lines={home.lines}
          />
        </Animated.View>
      ) : null}
      {allPeople ? (
        // The tour measures this view: the button itself, not the row.
        <View ref={pillRef} collapsable={false} testID="network-all-people">
          {step ? (
            <IconButton icon={icons.allPeople} accessibilityLabel={allPeople.label} onPress={allPeople.onPress} />
          ) : (
            <Button variant="glass" size="sm" icon={icons.allPeople} {...allPeople} />
          )}
        </View>
      ) : null}
    </View>
  );
}
