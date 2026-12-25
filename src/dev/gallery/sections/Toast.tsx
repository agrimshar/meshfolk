import { useLocalSearchParams } from 'expo-router';
import { useEffect, useState } from 'react';
import { View } from 'react-native';

import { Button, Text, Toast, useToast } from '@/components';
import { useTheme } from '@/theme';

import { defineSection } from '../types';

const noop = () => {};

/** Static toasts in the gallery's scheme; "Show toast" (or open=1) shows the live one at the foot of the column, in the app's scheme. */
function ToastSection() {
  const theme = useTheme();
  const toast = useToast();
  const [undone, setUndone] = useState(0);
  const { open } = useLocalSearchParams<{ open?: string }>();
  useEffect(() => {
    if (open === '1') toast.show('Removed Agrim.');
  }, [open, toast]);
  return (
    <View style={{ gap: theme.space[3], alignItems: 'flex-start' }}>
      <Toast message="Removed Agrim." />
      <Toast message="Unblocked. Scan in person to connect again." />
      <Toast message="Couldn't copy that." problem />
      <Toast message="Chat muted." action={{ label: 'Undo', onPress: noop }} />
      <Button label="Show toast" variant="tonal" onPress={() => toast.show('Removed Agrim.')} />
      <Button
        label="Show toast with Undo"
        variant="tonal"
        onPress={() => toast.show('Chat muted.', { action: { label: 'Undo', onPress: () => setUndone((n) => n + 1) } })}
      />
      <Text variant="caption" color="onSurfaceVariant" testID="toast-undone">{`undone: ${undone}`}</Text>
    </View>
  );
}

export default defineSection({ title: 'Toast', file: 'src/components/Toast.tsx', status: 'built', order: 71.5, Component: ToastSection });
