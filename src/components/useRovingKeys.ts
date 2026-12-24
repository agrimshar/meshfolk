import { useRef, type ComponentRef } from 'react';
import { Platform, type KeyDownEvent, type View } from 'react-native';

const STEPS: Record<string, 1 | -1> = { ArrowDown: 1, ArrowRight: 1, ArrowUp: -1, ArrowLeft: -1 };

/** The item an arrow key goes to, round the end. Null for any other key. */
export function rovingStep<K extends string>(keys: readonly K[], from: K, key: string): K | null {
  const step = STEPS[key];
  const at = keys.indexOf(from);
  return step && at >= 0 ? keys[(at + step + keys.length) % keys.length]! : null;
}

/**
 * The keys of a group of which one is picked (radios, tabs), as a browser's own radio group has
 * them: Tab reaches the picked item, or the first one while none is, and the arrow keys move the
 * pick. `keys` in the order they are drawn, without the ones that cannot be picked. Spread `group`
 * on the View around the items, which draw their items in the same order, and pass each
 * `tabIndex(key)`. Nothing on a phone.
 */
export function useRovingKeys<K extends string>(all: readonly { key: K; disabled?: boolean }[], value: K | null, pick: (key: K) => void) {
  const ref = useRef<ComponentRef<typeof View>>(null);
  if (Platform.OS !== 'web') return { group: { ref }, tabIndex: (_: K): 0 | -1 | undefined => undefined };

  const open = all.filter((item) => !item.disabled).map((item) => item.key);
  const reached = value !== null && open.includes(value) ? value : open[0];
  const onKeyDown = (e: KeyDownEvent) => {
    const { key, altKey, ctrlKey, metaKey } = e.nativeEvent as unknown as KeyboardEvent;
    const next = reached && !altKey && !ctrlKey && !metaKey ? rovingStep(open, reached, key) : null;
    if (!next) return;
    e.preventDefault();
    pick(next);
    const items = (ref.current as unknown as HTMLElement).querySelectorAll<HTMLElement>('[role="radio"], [role="tab"]');
    items[all.findIndex((item) => item.key === next)]?.focus();
  };
  return { group: { ref, onKeyDown }, tabIndex: (key: K): 0 | -1 | undefined => (key === reached ? 0 : -1) };
}
