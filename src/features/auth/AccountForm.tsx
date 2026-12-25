import { useEffect, useRef, type ReactNode } from 'react';
import { Platform, View, type StyleProp, type ViewInstance, type ViewStyle } from 'react-native';

/**
 * Wraps the fields of an account. On the web it is a real <form>, so a password manager sees a
 * name and a password that belong together and offers to save them; pressing Return never loads
 * the page again. `title` names it for a screen reader, which reads it before the first field.
 */
export function AccountForm({ title, children, style }: { title: string; children: ReactNode; style?: StyleProp<ViewStyle> }) {
  const form = useRef<ViewInstance>(null);
  useEffect(() => {
    if (Platform.OS !== 'web') return undefined;
    const node = form.current as unknown as HTMLFormElement | null;
    const stay = (e: Event) => e.preventDefault();
    node?.addEventListener('submit', stay);
    return () => node?.removeEventListener('submit', stay);
  }, []);
  return (
    <View ref={form} style={style} {...(Platform.OS === 'web' ? { role: 'form', 'aria-label': title } : null)}>
      {children}
    </View>
  );
}
