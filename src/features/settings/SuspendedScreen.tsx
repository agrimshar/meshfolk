import { ScrollView, View } from 'react-native';

import { Button, Screen, Text } from '@/components';
import { useTheme } from '@/theme';

import { useSuspended } from './hooks';
import { settingsCopy, suspendedCopy } from './model';
import { DeleteAccountPopup } from './popups/DeleteAccountPopup';

/**
 * The whole app for a suspended account (the gate shows it in place of every signed-in screen). It
 * says what happened, by whom and what is still possible, with no monster and no reason that we
 * could not stand behind. "Write to us" opens the mail app (its address stands in the text; no
 * button while the owner has not filled it in); "Sign out" and "Delete account" work.
 */
export function SuspendedScreen() {
  const { space } = useTheme();
  const m = useSuspended();
  return (
    <Screen top={56} bottom={24} padX={24}>
      <ScrollView
        style={{ flex: 1 }}
        contentContainerStyle={{ flexGrow: 1, justifyContent: 'center', gap: space[3], paddingVertical: space[6] }}
        showsVerticalScrollIndicator={false}
      >
        <Text variant="display" accessibilityRole="header">
          {suspendedCopy.title}
        </Text>
        <Text variant="body">{suspendedCopy.body}</Text>
        <Text variant="body">{suspendedCopy.next}</Text>
      </ScrollView>
      <View style={{ gap: space[2] }}>
        {m.contact ? <Button label={suspendedCopy.contact} block onPress={m.contact} /> : null}
        <Button label={settingsCopy.signOut} variant="tonal" block loading={m.pending} onPress={m.signOut} />
        <Button label={settingsCopy.deleteAccount} variant="dangerText" block onPress={() => m.setDeleting(true)} />
      </View>
      {m.deleting ? <DeleteAccountPopup visible onClose={() => m.setDeleting(false)} /> : null}
    </Screen>
  );
}
