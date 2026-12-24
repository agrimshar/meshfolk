import { useRef, type ComponentRef } from 'react';
import { Platform, View, type KeyDownEvent } from 'react-native';

import { useTheme } from '@/theme';

import { Text } from './Text';
import { Touchable } from './Touchable';
import { useLineHeight } from './useLineHeight';

/**
 * One answer to a question with a few answers, with a line that says what it means: a radio.
 * Use <OptionGroup>, which adds the group's name, the 8px between rows and the arrow keys. In
 * a popup, <ChoiceRow> is the plain list form.
 *
 * A tile: `surfaceContainer`, `radius.md`, 16px padding, 12px gap, 56 tall at least. A 24px
 * radio on the first line, then `label` as <Text variant="bodyStrong"> and `description` as
 * <Text variant="bodySmall" color="onSurfaceVariant">. Both wrap.
 * - not picked: a hairline round the tile, the radio an empty `controlOutline` ring.
 * - picked: a 2px `primary` line round the tile, the radio a `primary` ring with a full dot. The
 *   words do not move.
 * `disabled`: opacity 0.38; let the description say why, if it can.
 * Role radio, checked state, "{label}. {description}".
 */
export type OptionRowProps = {
  label: string;
  description?: string;
  selected: boolean;
  onPress: () => void;
  disabled?: boolean;
  /** Web: -1 for the rows of a group that Tab skips. OptionGroup sets it. */
  tabIndex?: 0 | -1;
};

export function OptionRow({ label, description, selected, onPress, disabled = false, tabIndex }: OptionRowProps) {
  const { colors, radius, space, stroke } = useTheme();
  const line = useLineHeight('bodyStrong');
  return (
    <Touchable
      onPress={onPress}
      disabled={disabled}
      tabIndex={tabIndex}
      accessibilityRole="radio"
      accessibilityLabel={description ? `${label}. ${description}` : label}
      accessibilityState={{ checked: selected, disabled }}
      style={{
        flexDirection: 'row',
        gap: space[3],
        minHeight: space[14],
        padding: space[4],
        borderRadius: radius.md,
        backgroundColor: colors.surfaceContainer,
        boxShadow: `inset 0 0 0 ${selected ? stroke.selected : stroke.hairline}px ${selected ? colors.primary : colors.outline}`,
      }}
    >
      <View style={{ height: line, justifyContent: 'center' }}>
        <RadioMark on={selected} />
      </View>
      <View style={{ flex: 1, minWidth: 0 }}>
        <Text variant="bodyStrong">{label}</Text>
        {description ? (
          <Text variant="bodySmall" color="onSurfaceVariant">
            {description}
          </Text>
        ) : null}
      </View>
    </Touchable>
  );
}

function RadioMark({ on }: { on: boolean }) {
  const { colors, radius, stroke } = useTheme();
  return (
    <View style={{ width: 24, height: 24, padding: 2 }}>
      <View
        style={{
          flex: 1,
          borderRadius: radius.pill,
          borderWidth: on ? stroke.selected : stroke.control,
          borderColor: on ? colors.primary : colors.controlOutline,
          alignItems: 'center',
          justifyContent: 'center',
        }}
      >
        {on ? <View style={{ width: 10, height: 10, borderRadius: radius.pill, backgroundColor: colors.primary }} /> : null}
      </View>
    </View>
  );
}

/**
 * <OptionRow>s of which one is picked, or none yet (`value` null). Role radiogroup, named
 * `accessibilityLabel`: the question. Web: Tab reaches the picked row (or the first), the
 * arrow keys move the pick.
 *
 * @example
 * <OptionGroup accessibilityLabel="How long" value={length} onChange={setLength} options={[
 *   { key: 'day', label: 'For a day' },
 *   { key: 'until', label: 'Until a day I pick', description: 'Nobody sees that you are away.' },
 * ]} />
 */
export type OptionItem<K extends string> = { key: K; label: string; description?: string; disabled?: boolean };

export type OptionGroupProps<K extends string> = {
  options: readonly OptionItem<K>[];
  value: K | null;
  onChange: (key: K) => void;
  accessibilityLabel: string;
};

export function OptionGroup<K extends string>({ options, value, onChange, accessibilityLabel }: OptionGroupProps<K>) {
  const { space } = useTheme();
  const group = useRef<ComponentRef<typeof View>>(null);
  const open = options.filter((option) => !option.disabled);
  const reachable = open.find((option) => option.key === value) ?? open[0];

  const onKeyDown = (e: KeyDownEvent) => {
    const step = { ArrowDown: 1, ArrowRight: 1, ArrowUp: -1, ArrowLeft: -1 }[(e.nativeEvent as unknown as KeyboardEvent).key];
    if (!step || !reachable) return;
    e.preventDefault();
    const next = open[(open.indexOf(reachable) + step + open.length) % open.length];
    onChange(next.key);
    const rows = (group.current as unknown as HTMLElement).querySelectorAll<HTMLElement>('[role="radio"]');
    rows[options.indexOf(next)]?.focus();
  };

  return (
    <View
      ref={group}
      accessibilityRole="radiogroup"
      accessibilityLabel={accessibilityLabel}
      onKeyDown={Platform.OS === 'web' ? onKeyDown : undefined}
      style={{ gap: space[2] }}
    >
      {options.map(({ key, label, description, disabled }) => (
        <OptionRow
          key={key}
          label={label}
          description={description}
          disabled={disabled}
          selected={key === value}
          tabIndex={Platform.OS === 'web' ? (key === reachable?.key ? 0 : -1) : undefined}
          onPress={() => onChange(key)}
        />
      ))}
    </View>
  );
}
