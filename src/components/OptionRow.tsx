import { View } from 'react-native';

import { useTheme } from '@/theme';

import { Text } from './Text';
import { Touchable } from './Touchable';
import { useLineHeight } from './useLineHeight';
import { useRovingKeys } from './useRovingKeys';

/**
 * A question with a few answers, each with an optional line that says what it means: the one
 * radio list. One is picked, or none yet (`value` null). Role radiogroup, named
 * `accessibilityLabel`: the question. Each answer: role radio, checked, "{label}. {description}".
 * Web: Tab reaches the picked answer (or the first), the arrow keys move the pick, Space picks.
 *
 * - `look="tiles"` (a popup of its own, "Take a break"): 8px between them, each a tile of
 *   `surfaceContainer`, `radius.md`, 16px padding, 56 tall at least, with a hairline round it. The
 *   picked one has a 2px `primary` line. `label` in bodyStrong, `description` in bodySmall.
 * - `look="rows"` (part of a longer popup: Report, Remove): no fill, a hairline between them, 48
 *   tall at least. `label` in body, or in bodyStrong with a `description` (menuSub) under it.
 *
 * The radio is 20px, level with the first line: an empty `controlOutline` ring, or a `primary` ring
 * with a full dot. Words wrap and do not move when picked. `disabled`: opacity 0.38; let the
 * description say why, if it can.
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
  /** @default 'tiles' */
  look?: 'tiles' | 'rows';
};

export function OptionGroup<K extends string>({ options, value, onChange, accessibilityLabel, look = 'tiles' }: OptionGroupProps<K>) {
  const { space } = useTheme();
  const { group, tabIndex } = useRovingKeys(options, value, onChange);
  return (
    <View {...group} accessibilityRole="radiogroup" accessibilityLabel={accessibilityLabel} style={look === 'tiles' ? { gap: space[2] } : null}>
      {options.map((option, i) => (
        <OptionRow
          key={option.key}
          option={option}
          look={look}
          first={i === 0}
          selected={option.key === value}
          tabIndex={tabIndex(option.key)}
          onPress={() => onChange(option.key)}
        />
      ))}
    </View>
  );
}

type OptionRowProps = {
  option: OptionItem<string>;
  look: 'tiles' | 'rows';
  first: boolean;
  selected: boolean;
  tabIndex: 0 | -1 | undefined;
  onPress: () => void;
};

function OptionRow({ option: { label, description, disabled = false }, look, first, selected, tabIndex, onPress }: OptionRowProps) {
  const { colors, layout, radius, space, stroke } = useTheme();
  const line = useLineHeight('bodyStrong');
  const tile = look === 'tiles';
  return (
    <Touchable
      onPress={onPress}
      disabled={disabled}
      feedback={tile ? undefined : 'row'}
      tabIndex={tabIndex}
      accessibilityRole="radio"
      accessibilityLabel={description ? `${label}. ${description}` : label}
      accessibilityState={{ checked: selected, disabled }}
      style={[
        { flexDirection: 'row', gap: space[3] },
        tile
          ? {
              minHeight: space[14],
              padding: space[4],
              borderRadius: radius.md,
              backgroundColor: colors.surfaceContainer,
              boxShadow: `inset 0 0 0 ${selected ? stroke.selected : stroke.hairline}px ${selected ? colors.primary : colors.outline}`,
            }
          : {
              minHeight: layout.minTouch,
              paddingVertical: space[3],
              borderTopWidth: first ? 0 : stroke.hairline,
              borderTopColor: colors.outline,
            },
      ]}
    >
      <View style={{ height: line, justifyContent: 'center' }}>
        <RadioMark on={selected} />
      </View>
      <View style={{ flex: 1, minWidth: 0 }}>
        <Text variant={tile || description ? 'bodyStrong' : 'body'}>{label}</Text>
        {description ? (
          <Text variant={tile ? 'bodySmall' : 'menuSub'} color="onSurfaceVariant">
            {description}
          </Text>
        ) : null}
      </View>
    </Touchable>
  );
}

const RADIO = 20;

function RadioMark({ on }: { on: boolean }) {
  const { colors, radius, stroke } = useTheme();
  return (
    <View
      style={{
        width: RADIO,
        height: RADIO,
        borderRadius: radius.pill,
        borderWidth: on ? stroke.selected : stroke.control,
        borderColor: on ? colors.primary : colors.controlOutline,
        alignItems: 'center',
        justifyContent: 'center',
      }}
    >
      {on ? <View style={{ width: RADIO / 2, height: RADIO / 2, borderRadius: radius.pill, backgroundColor: colors.primary }} /> : null}
    </View>
  );
}
