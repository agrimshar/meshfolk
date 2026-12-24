import { useState } from 'react';
import { View } from 'react-native';

import { addDays, Button, dayKey, DateField, MonthGrid, Popup, TimeField } from '@/components';
import { useTheme } from '@/theme';

import { defineSection } from '../types';
import { Sample } from '../ui';

const today = dayKey(new Date());

function DateFieldSection() {
  const { space } = useTheme();
  const [until, setUntil] = useState<string | null>(null);
  const [day, setDay] = useState<string | null>('2026-12-24');
  const [open, setOpen] = useState<string | null>('2026-11-12');
  const [from, setFrom] = useState<string | null>('22:00');
  const [to, setTo] = useState<string | null>(null);
  const [popup, setPopup] = useState(false);
  return (
    <View style={{ gap: space[6] }}>
      <Sample label="Empty, from tomorrow, for 60 days">
        <DateField label="Until" value={until} onChange={setUntil} min={addDays(today, 1)} max={addDays(today, 60)} hint="Your code and new asks rest until then." />
      </Sample>
      <Sample label="With a value; German region">
        <DateField label="Day" value={day} onChange={setDay} locale="de-DE" />
      </Sample>
      <Sample label="Error; disabled">
        <View style={{ gap: space[3] }}>
          <DateField label="Until" value={null} onChange={() => {}} error="Pick a day after today." />
          <DateField label="Until" value="2027-01-02" onChange={() => {}} disabled />
        </View>
      </Sample>
      <Sample label="The month by itself, some days out of reach">
        <MonthGrid value={open} onChange={setOpen} today="2026-11-20" min="2026-10-05" max="2026-12-10" locale="en-US" />
      </Sample>
      <Sample label="Times: 12-hour and 24-hour regions">
        <View style={{ gap: space[3] }}>
          <TimeField label="From" value={from} onChange={setFrom} locale="en-US" />
          <TimeField label="To" value={to} onChange={setTo} locale="de-DE" step={15} />
        </View>
      </Sample>
      <Sample label="In a popup: Escape closes the field, then the popup">
        <Button size="sm" variant="tonal" label="Take a break" onPress={() => setPopup(true)} style={{ alignSelf: 'flex-start' }} />
        <Popup visible={popup} onClose={() => setPopup(false)} title="Take a break" actions={<Button label="Start" block onPress={() => setPopup(false)} />}>
          <View style={{ marginTop: space[4], marginBottom: space[6] }}>
            <DateField label="Until" value={until} onChange={setUntil} min={addDays(today, 1)} />
          </View>
        </Popup>
      </Sample>
    </View>
  );
}

export default defineSection({ title: 'DateField', file: 'src/components/DateField.tsx, TimeField.tsx, MonthGrid.tsx', status: 'built', order: 26, Component: DateFieldSection });
