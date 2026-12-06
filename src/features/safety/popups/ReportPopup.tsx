import { View } from 'react-native';

import { Button, CheckRow, ChoiceRow, Field, Popup, Text } from '@/components';
import { useTheme } from '@/theme';

import { useReport } from '../hooks';
import { useKeptPerson } from './useKeptPerson';

export type ReportPopupProps = {
  visible: boolean;
  /** Who is reported. The popup keeps the last person while it closes. */
  person: { id: string; firstName: string } | null;
  onClose: () => void;
  /** Called after the popup closes when "Also block" was ticked and the block went through. */
  onBlocked?: () => void;
};

/** ReportSheet.html: 6px between the title and the body, 12px under it. No token for 6. */
const BODY_TOP = 6;

/**
 * Report (39-ReportSheet). Opens from "Report Sam" in the profile menu (38) and from
 * "Report Agrim" in the group chat menu (41, 42).
 *
 * "Report Sam", the line that Sam is not told, the four reasons (the first is selected),
 * an optional note (outlined field, rows 2), "Also block Sam" (ticked), then "Send report"
 * (ink: it takes something away). Sending reports, blocks when ticked, closes, then calls
 * `onBlocked` if it blocked (useReport). Nothing is shown to the reported person.
 *
 * Mount it only while it is open (usePopupSwitch): the reason, the note and the tick are
 * forgotten when it closes. While a send is in flight, a tap on the scrim or Android back
 * does not close it; a failure shows its line above the button and the popup stays.
 */
export function ReportPopup({ visible, person, onClose, onBlocked }: ReportPopupProps) {
  const theme = useTheme();
  const shown = useKeptPerson(person);
  const m = useReport(shown, { onClose, onBlocked });

  return (
    <Popup
      visible={visible}
      onClose={onClose}
      title={m.title}
      dismissable={!m.sending}
      actions={
        <Button
          label={m.sendLabel}
          variant="ink"
          block
          loading={m.sending}
          disabled={!m.canSend && !m.sending}
          onPress={m.send}
        />
      }
    >
      <Text variant="body" color="onSurfaceVariant" style={{ marginTop: BODY_TOP, marginBottom: theme.space[3] }}>
        {m.body}
      </Text>
      <View accessibilityRole="radiogroup">
        {m.reasons.map((r, i) => (
          <ChoiceRow key={r.key} first={i === 0} label={r.label} selected={r.selected} onPress={r.select} />
        ))}
      </View>
      <View style={{ marginVertical: theme.space[3] }}>
        <Field
          variant="line"
          multiline
          rows={2}
          value={m.note}
          onChangeText={m.setNote}
          accessibilityLabel={m.noteLabel}
          placeholder={m.noteLabel}
        />
      </View>
      <CheckRow label={m.alsoBlockLabel} checked={m.alsoBlock} onToggle={m.toggleAlsoBlock} />
      {m.error ? (
        <Text variant="caption" color="error" accessibilityRole="alert" style={{ marginTop: theme.space[2] }}>
          {m.error}
        </Text>
      ) : null}
      {/* Popup puts no space above its actions; the frame has 16px (.mf-popup__actions margin-top). */}
      <View style={{ height: theme.space[4] }} />
    </Popup>
  );
}
