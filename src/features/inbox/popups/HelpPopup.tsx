import { View } from 'react-native';

import { Button, Field, Popup } from '@/components';
import { useTheme } from '@/theme';

import { useHelp } from '../useAnswers';
import type { AnswerPopupProps } from './NoPopups';

/** "I can help": what happens, a first line if I want one, and the way into our chat. */
export function HelpPopup(props: AnswerPopupProps) {
  const theme = useTheme();
  const m = useHelp(props);
  return (
    <Popup
      visible={props.visible}
      onClose={props.onClose}
      title={m.title}
      body={m.body}
      actions={
        <>
          <Button label={m.confirmLabel} block haptic onPress={m.confirm} />
          <Button label={m.cancelLabel} variant="text" block onPress={props.onClose} />
        </>
      }
    >
      <View style={{ marginBottom: theme.space[6] }}>
        <Field
          variant="line"
          value={m.line}
          onChangeText={m.setLine}
          accessibilityLabel={m.fieldLabel}
          placeholder={m.fieldLabel}
          maxLength={m.maxLength}
          multiline
          rows={2}
          autoCapitalize="sentences"
        />
      </View>
    </Popup>
  );
}
