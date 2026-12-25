import { useEffect, useState } from 'react';
import { AppState, Platform } from 'react-native';

/**
 * Does a person look at this page now? False until the page runs in a browser, while the browser
 * only prerenders it, and in a background tab; on a phone, while the app is in the background.
 * Reading a page's HTML (a link preview, a plain fetch) never runs this at all.
 */
export function usePageVisible(): boolean {
  const [visible, setVisible] = useState(false);
  useEffect(() => {
    if (Platform.OS !== 'web') {
      const read = () => setVisible(AppState.currentState === 'active');
      read();
      const sub = AppState.addEventListener('change', read);
      return () => sub.remove();
    }
    const read = () => setVisible(document.visibilityState === 'visible' && !(document as { prerendering?: boolean }).prerendering);
    read();
    document.addEventListener('visibilitychange', read);
    document.addEventListener('prerenderingchange', read);
    return () => {
      document.removeEventListener('visibilitychange', read);
      document.removeEventListener('prerenderingchange', read);
    };
  }, []);
  return visible;
}

/** Is this page inside a frame on another page? (A frame could trick a press.) */
export function isFramed(): boolean {
  if (Platform.OS !== 'web' || typeof window === 'undefined') return false;
  try {
    return window.top !== window.self;
  } catch {
    return true;
  }
}
