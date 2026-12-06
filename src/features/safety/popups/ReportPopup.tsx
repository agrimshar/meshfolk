import { View } from 'react-native';

import { Button, CheckRow, ChoiceRow, Field, Icon, icons, Popup, Text } from '@/components';
import { useTheme } from '@/theme';

import { useReport } from '../hooks';
import { useKeptPerson } from './useKeptPerson';

export type ReportPopupProps = {
  visible: boolean;
  /** Who is reported. The popup keeps the last person while it closes. */
  person: { id: string; firstName: string } | null;
  onClose: () => void;
  /** Called after Done when "Also block" was ticked and the block went through. */
  onBlocked?: () => void;
};

/** ReportSheet.html: 6px between the title and the body, 12px under it. No token for 6. */
const BODY_TOP = 6;

/**
 * Report (39-ReportSheet). Opens from "Report Sam" in the profile menu (38), the group chat
 * menu (41, 42) and the direct chat menu (fixes F14).
 *
 * Form: "Report Sam", the line that Sam is not told, the four reasons (the first is
 * selected), an optional note (outlined field, rows 2), "Also block Sam" (ticked), then "Send
 * report" (ink: it takes something away). A failure shows its line above the button, which
 * then reads "Try again" (F6).
 *
 * Sent (F6, not drawn): the popup changes in place. icons.reportSent (CircleCheck) at the
 * `empty` size (36) in `accent` above the serif title "Report sent", then "Thanks. Only the
 * meshfolk team sees it. Sam isn't told." and, after "Also block", "You've also blocked
 * Sam." (Popup body style: body, on-surface-variant), then one filled "Done" (primary: the
 * form's ink button is gone, so it is the popup's one filled button; Enter presses it). The
 * close button, a scrim tap, Escape and Android back all do what Done does. Nothing is shown
 * to the reported person.
 *
 * Mount it only while it is open (usePopupSwitch): the reason, the note and the tick are
 * forgotten when it closes. While a send is in flight, a tap on the scrim or Android back
 * does not close it.
 */
export function ReportPopup({ visible, person, onClose, onBlocked }: ReportPopupProps) {
  const theme = useTheme();
  const shown = useKeptPerson(person);
  const m = useReport(shown, { onClose, onBlocked });

  if (m.sent) {
    return (
      <Popup
        visible={visible}
        onClose={m.close}
        title={m.sent.title}
        focusKey="sent"
        header={
          <View style={{ marginBottom: theme.space[3] }}>
            <Icon icon={icons.reportSent} size="empty" color="accent" />
          </View>
        }
        actions={<Button label={m.sent.doneLabel} block onPress={m.done} />}
      >
        <Text variant="body" color="onSurfaceVariant" accessibilityRole="alert" style={{ marginTop: theme.space[2] }}>
          {m.sent.body}
        </Text>
        {m.sent.blocked ? (
          <Text variant="body" color="onSurfaceVariant" style={{ marginTop: theme.space[2] }}>
            {m.sent.blocked}
          </Text>
        ) : null}
        <View style={{ height: theme.space[6] }} />
      </Popup>
    );
  }

  return (
    <Popup
      visible={visible}
      onClose={m.close}
      title={m.title}
      focusKey="form"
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
