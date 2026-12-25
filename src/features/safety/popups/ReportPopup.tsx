import { useState } from 'react';
import { View } from 'react-native';

import { Button, CheckRow, Field, heading, Icon, icons, NoteBlock, OptionGroup, Popup, StatusText, Text } from '@/components';
import { useTheme } from '@/theme';

import { useReport, type ReportedMessage } from '../hooks';

import { useKeptPerson } from './useKeptPerson';

export type ReportPopupProps = {
  visible: boolean;
  /** Who is reported. The popup keeps the last person while it closes. */
  person: { id: string; firstName: string } | null;
  /** One message of theirs, when the report is about it: the team gets a copy. */
  message?: ReportedMessage | null;
  /** `person.id` is the id of a link ask ("Nora scanned your code"), which names nobody: the server finds them. */
  linkAsk?: boolean;
  onClose: () => void;
  /** The report is stored; the popup is still open, and says so. */
  onReported?: () => void;
  /** Called after Done when "Block Sam as well" was ticked and the block went through. */
  onBlocked?: () => void;
};

/**
 * Report (39-ReportSheet). Opens from "Report Sam" in the profile menu (38), the group chat
 * menu (41, 42) and the direct chat menu (fixes F14), and from one message in a chat (`message`)
 * and "Nora scanned your code" (`linkAsk`).
 *
 * Form: "Report Sam" (or "Report this message", with its words in a NoteBlock), who reads it and that
 * Sam is not told, "What is wrong?" with the reasons (none is picked for the person; two of them
 * say to call for help first), an optional note. At the foot, in view at every size: "Block Sam as
 * well" (ticked) and "Send report" (ink: it takes something away). A failure shows its line above
 * them; the button reads "Try again" where that can help (F6).
 *
 * Sent (F6, not drawn): the popup changes in place. icons.reportSent (CircleCheck) at the
 * `empty` size (36) in `accent` above the serif title "Report sent", then what happens with it
 * now and, after a block, "You've also blocked Sam.", then one filled "Done" (primary: the
 * form's ink button is gone, so it is the popup's one filled button; Enter presses it). The
 * close button, a scrim tap, Escape and Android back all do what Done does. Nothing is shown
 * to the reported person.
 *
 * Mount it only while it is open (usePopupSwitch): the reason, the note and the tick are
 * forgotten when it closes. While a send is in flight, a tap on the scrim or Android back
 * does not close it.
 */
export function ReportPopup({ visible, person, message = null, linkAsk = false, onClose, onReported, onBlocked }: ReportPopupProps) {
  const theme = useTheme();
  const { space } = theme;
  const shown = useKeptPerson(person);
  // Kept from the moment it opened: a new message in the chat must not change what is reported.
  const [about] = useState(message);
  const m = useReport(shown, { onClose, onReported, onBlocked, message: about, linkAsk });

  if (m.sent) {
    return (
      <Popup
        visible={visible}
        onClose={m.close}
        title={m.sent.title}
        focusKey="sent"
        header={
          <View style={{ marginBottom: space[3] }}>
            <Icon icon={icons.reportSent} size="empty" color="accent" />
          </View>
        }
        actions={<Button label={m.sent.doneLabel} block onPress={m.done} />}
      >
        <StatusText variant="body" style={{ marginTop: space[2] }}>
          {m.sent.body}
        </StatusText>
        {m.sent.blocked ? (
          <Text variant="body" color="onSurfaceVariant" style={{ marginTop: space[2] }}>
            {m.sent.blocked}
          </Text>
        ) : null}
        <View style={{ height: space[6] }} />
      </Popup>
    );
  }

  return (
    <Popup
      visible={visible}
      onClose={m.close}
      title={m.title}
      body={m.body}
      focusKey="form"
      dismissable={!m.sending}
      error={m.error}
      actions={
        <>
          <CheckRow label={m.alsoBlockLabel} checked={m.alsoBlock} onToggle={m.toggleAlsoBlock} />
          <Button
            label={m.sendLabel}
            variant="ink"
            block
            loading={m.sending}
            disabled={!m.canSend && !m.sending}
            onPress={m.send}
          />
        </>
      }
    >
      <View style={{ marginBottom: space[3], gap: space[4] }}>
        {m.quote ? <NoteBlock by={m.quote.by} text={m.quote.text} /> : null}
        <View>
          <Text variant="bodyStrong" {...heading(3)}>
            {m.question}
          </Text>
          <OptionGroup
            look="rows"
            accessibilityLabel={m.question}
            options={m.reasons.map((r) => ({ key: r.key, label: r.label, description: r.sub }))}
            value={m.reasons.find((r) => r.selected)?.key ?? null}
            onChange={(key) => m.reasons.find((r) => r.key === key)?.select()}
          />
        </View>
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
    </Popup>
  );
}
