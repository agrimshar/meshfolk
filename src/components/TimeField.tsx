import { useMemo } from 'react';

import { deviceLocale, regionOf, timeLabel, type TimeKey } from './calendar';
import { icons } from './icons';
import { PickerField } from './PickerField';
import { TimeList } from './TimeList';

/**
 * A time of day, picked from a list that opens under the field ("From" / "9:00 PM"). Plain JS. Look
 * and behaviour: PickerField (the box) and TimeList (the list and its keys).
 *
 * `value`, `min` and `max` are "21:00", always on the 24-hour clock; the person sees the clock of
 * their region. A span over midnight ("Quiet from 22:00 to 07:00") is two fields with no `min` or
 * `max` between them. `onChange` runs at the press.
 */
export type TimeFieldProps = {
  /** "From" */
  label: string;
  value: TimeKey | null;
  onChange: (time: TimeKey) => void;
  min?: TimeKey;
  max?: TimeKey;
  /** Minutes between two choices. @default 30 */
  step?: number;
  /** @default 'Pick a time' */
  placeholder?: string;
  hint?: string;
  error?: string;
  disabled?: boolean;
  /** For tests and the gallery. The device's unless given. */
  locale?: string;
};

export function TimeField({ value, onChange, min, max, step, placeholder = 'Pick a time', locale, ...box }: TimeFieldProps) {
  const region = useMemo(() => regionOf(locale ?? deviceLocale()), [locale]);
  return (
    <PickerField {...box} icon={icons.time} placeholder={placeholder} value={value ? { text: timeLabel(value, region) } : null}>
      {({ picked, byKey }) => (
        <TimeList
          value={value}
          min={min}
          max={max}
          step={step}
          locale={locale}
          accessibilityLabel={box.label}
          autoFocus={byKey}
          onChange={(time) => {
            onChange(time);
            picked();
          }}
        />
      )}
    </PickerField>
  );
}
