import { useWindowDimensions, View } from 'react-native';

import { Button, Figure, MonthGrid, OptionGroup, Popup } from '@/components';
import { useTheme } from '@/theme';

import { useTakeABreak } from '../notificationHooks';

/**
 * Take a break, from Settings. A sleeping monster (96, where there is room), then how long: a day
 * or a week, each saying when it ends, or until a day I pick. That choice opens a month under it,
 * takes the monster away for the room, and says when it ends once a day is picked. "Start the break"
 * is the filled button; it waits for a day. While a break is on: until when, "End the break" and
 * "Keep it". Mounted only while open.
 */
export function TakeABreakPopup({ visible, onClose }: { visible: boolean; onClose: () => void }) {
  const { space } = useTheme();
  const m = useTakeABreak({ onClose });
  const { form } = m;
  const { height, fontScale } = useWindowDimensions();
  // On a short phone or with large text the choices need the room, and so does the month.
  const figure = height >= 660 && fontScale < 1.3 && !form?.date;
  return (
    <Popup
      visible={visible}
      onClose={onClose}
      title={m.title}
      body={m.body}
      dismissable={!m.pending}
      showEnd={Boolean(form?.date)}
      error={m.error}
      header={
        figure ? (
          <View style={{ alignItems: 'center', marginBottom: space[3] }}>
            <Figure scene="sleepy" height={96} />
          </View>
        ) : undefined
      }
      actions={
        <>
          <Button label={m.actionLabel} block loading={m.pending} disabled={!m.canAct} onPress={m.act} />
          {m.keepLabel ? <Button label={m.keepLabel} variant="text" block disabled={m.pending} onPress={onClose} /> : null}
        </>
      }
    >
      {form ? (
        <View style={{ gap: space[3], marginBottom: space[4] }}>
          <OptionGroup accessibilityLabel={form.question} value={form.length} onChange={form.setLength} options={form.choices} />
          {form.date ? <MonthGrid value={form.date.value} onChange={form.date.set} min={form.date.min} max={form.date.max} /> : null}
        </View>
      ) : null}
    </Popup>
  );
}
