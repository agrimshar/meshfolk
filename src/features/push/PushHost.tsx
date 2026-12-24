import { Platform } from 'react-native';

import { pushEngine } from './engine';
import { usePushHost, useTimeZone } from './hooks';
import { AskPopup } from './popups/AskPopup';
import { WebNoticePopup } from './WebNotice';

/**
 * Notifications, once at the root (src/shell/AppProviders.tsx). Draws nothing but our own question
 * (AskPopup), once per phone, after the first connection or the first ask. Where pushes cannot
 * arrive (engine.ts) the time zone is told, and a browser says that nothing can reach it (webNotice.ts).
 * All the rules: hooks.ts.
 */
export function PushHost() {
  useTimeZone();
  return pushEngine ? <Phone /> : Platform.OS === 'web' ? <WebNoticePopup /> : null;
}

function Phone() {
  const { card } = usePushHost();
  return <AskPopup visible={card.visible} onAccept={card.accept} onDecline={card.decline} />;
}
