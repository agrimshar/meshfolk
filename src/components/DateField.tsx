import { useMemo } from 'react';

import { dayKey, dayLong, dayShort, deviceLocale, regionOf, type DayKey } from './calendar';
import { icons } from './icons';
import { MonthGrid } from './MonthGrid';
import { PickerField } from './PickerField';

/**
 * A day, picked on a month that opens under the field ("Until" / "Fri, Jan 2, 2027"). Plain JS: the
 * same on every phone and on the web. Look and behaviour: PickerField (the box) and MonthGrid (the
 * month, its keys and its words).
 *
 * `value`, `min` and `max` are local days such as "2026-12-24", never a Date: a day has no time
 * zone. `onChange` runs at the press. To get one from a Date: `dayKey(date)`; to move one:
 * `addDays(day, 7)`.
 *
 * Day and month order and the first day of the week follow the device's region; `locale` ("de-DE")
 * is for tests and the gallery. Words are English, as everywhere in the app.
 */
export type DateFieldProps = {
  /** "Until" */
  label: string;
  value: DayKey | null;
  onChange: (day: DayKey) => void;
  min?: DayKey;
  max?: DayKey;
  /** @default 'Pick a day' */
  placeholder?: string;
  hint?: string;
  error?: string;
  disabled?: boolean;
  locale?: string;
};

export function DateField({ value, onChange, min, max, placeholder = 'Pick a day', locale, ...box }: DateFieldProps) {
  const region = useMemo(() => regionOf(locale ?? deviceLocale()), [locale]);
  const today = dayKey(new Date());
  return (
    <PickerField
      {...box}
      icon={icons.date}
      placeholder={placeholder}
      value={value ? { text: dayShort(value, region, today), spoken: dayLong(value, region) } : null}
    >
      {({ picked, byKey }) => (
        <MonthGrid
          value={value}
          min={min}
          max={max}
          locale={locale}
          autoFocus={byKey}
          onChange={(day) => {
            onChange(day);
            picked();
          }}
        />
      )}
    </PickerField>
  );
}
