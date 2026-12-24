import { pushEngine } from './engine';
import { usePushHost, useTimeZone } from './hooks';
import { AskPopup } from './popups/AskPopup';

/**
 * Notifications, once at the root (src/shell/AppProviders.tsx). Draws nothing but our own question
 * (AskPopup), once per phone, after the first connection or the first ask. Where pushes cannot
 * arrive (the web, Expo Go on Android) only the time zone is told. All the rules: hooks.ts.
 */
export function PushHost() {
  useTimeZone();
  return pushEngine ? <Phone /> : null;
}

function Phone() {
  const { card } = usePushHost();
  return <AskPopup visible={card.visible} onAccept={card.accept} onDecline={card.decline} />;
}
