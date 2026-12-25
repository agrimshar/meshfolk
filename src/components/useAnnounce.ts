import { useEffect } from 'react';
import { AccessibilityInfo, Platform } from 'react-native';

/**
 * Says `words` to VoiceOver and TalkBack when they appear and each time they change. Nothing
 * for null. `urgent` interrupts what is being read, for something that stops the person; the
 * rest waits its turn. The web does nothing here: there a live region in the page speaks
 * (StatusText), and React Native's own live region stays silent on iOS.
 * Most code wants <StatusText>, which draws the words too.
 */
export function useAnnounce(words: string | null, urgent = false): void {
  useEffect(() => {
    if (Platform.OS === 'web' || !words) return;
    AccessibilityInfo.announceForAccessibilityWithOptions(words, {
      queue: !urgent,
      priority: urgent ? 'high' : 'default',
    });
  }, [words, urgent]);
}
