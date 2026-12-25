// Every root provider, in order. app/_layout.tsx wraps the navigator in this once.
import { PersistQueryClientProvider } from '@tanstack/react-query-persist-client';
import type { ReactNode } from 'react';
import { GestureHandlerRootView } from 'react-native-gesture-handler';
import { initialWindowMetrics, SafeAreaProvider } from 'react-native-safe-area-context';

import { ToastProvider } from '@/components';
import { SessionProvider } from '@/features/auth/session';
import { PushHost } from '@/features/push/PushHost';
import { AppLock } from '@/features/settings/lock/AppLock';
import { registerOfflineMutations } from '@/lib/offline';
import { persistOptions, queryClient, resumeAfterRestore } from '@/lib/query';
import { ThemeProvider } from '@/theme';

import { PhoneColumn } from './PhoneColumn';
import { SystemBackground } from './SystemBackground';

// The offline queue's functions must exist before the cache is restored (src/lib/offline.ts).
registerOfflineMutations(queryClient);

export function AppProviders({ children }: { children: ReactNode }) {
  return (
    <GestureHandlerRootView style={{ flex: 1 }}>
      <SafeAreaProvider initialMetrics={initialWindowMetrics}>
        <ThemeProvider>
          <SystemBackground>
            <PersistQueryClientProvider
              client={queryClient}
              persistOptions={persistOptions}
              onSuccess={resumeAfterRestore}
              onError={resumeAfterRestore}
            >
              <SessionProvider>
                <PhoneColumn>
                  <ToastProvider>
                    {children}
                    <PushHost />
                    <AppLock />
                  </ToastProvider>
                </PhoneColumn>
              </SessionProvider>
            </PersistQueryClientProvider>
          </SystemBackground>
        </ThemeProvider>
      </SafeAreaProvider>
    </GestureHandlerRootView>
  );
}
