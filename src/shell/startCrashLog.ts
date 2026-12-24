// Gives the crash log (src/lib/report.ts) its storage and the name of this release, and sends it
// the server answers that broke their contract. Called once in app/_layout.tsx.
//
// To attach Sentry or the like: setReportSink((failure) => ...) here.
import AsyncStorage from '@react-native-async-storage/async-storage';
import { requireOptionalNativeModule } from 'expo';
import Constants from 'expo-constants';
import { Platform } from 'react-native';

import { configureContract } from '@/lib/api';
import { report, startReports } from '@/lib/report';

/** "1.1.0", or "1.1.0+3f2a91bc" when an update runs. Looked up, so Expo Go works too. */
function releaseName(): string {
  const version = Constants.expoConfig?.version ?? 'unknown';
  const update = Platform.OS === 'web' ? null : requireOptionalNativeModule<{ updateId?: string | null }>('ExpoUpdates')?.updateId;
  return update ? `${version}+${update.slice(0, 8)}` : version;
}

export function startCrashLog() {
  const isServer = Platform.OS === 'web' && typeof window === 'undefined';
  void startReports({ storage: isServer ? null : AsyncStorage, release: releaseName() });
  // Development shows a broken contract in the console instead (src/lib/contract/check.ts).
  if (!__DEV__) {
    configureContract({ report: ({ answer }) => report({ code: `contract_${answer.replace('.', '_')}` }, 'query') });
  }
}
