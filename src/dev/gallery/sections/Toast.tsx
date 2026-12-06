import { useLocalSearchParams } from 'expo-router';
import { useEffect } from 'react';
import { View } from 'react-native';

import { Button, Toast, useToast } from '@/components';
import { useTheme } from '@/theme';

import { defineSection } from '../types';

/** Static toasts in the gallery's scheme; "Show toast" (or open=1) shows the live one at the foot of the column, in the app's scheme. */
function ToastSection() {
  const theme = useTheme();
  const toast = useToast();
  const { open } = useLocalSearchParams<{ open?: string }>();
  useEffect(() => {
    if (open === '1') toast.show('Removed Agrim.');
  }, [open, toast]);
  return (
    <View style={{ gap: theme.space[3], alignItems: 'flex-start' }}>
      <Toast message="Removed Agrim." />
      <Toast message="Unblocked. Scan in person to connect again." />
      <Button label="Show toast" variant="tonal" onPress={() => toast.show('Removed Agrim.')} />
    </View>
  );
}

export default defineSection({ title: 'Toast', file: 'src/components/Toast.tsx', status: 'built', order: 71.5, Component: ToastSection });
