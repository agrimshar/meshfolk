import { createContext, useContext, useLayoutEffect, useRef, useState } from 'react';

/** What Enter presses in a popup: the filled (primary) Button, while it is enabled. */
type Press = { current: (() => void) | null };

export type PopupKeys = {
  /** A Button joins on mount; the returned function leaves on unmount. */
  register: (press: Press) => () => void;
  /**
   * Presses the newest enabled filled button. False when there is none: a menu, an ink
   * confirm, a disabled or loading button.
   */
  submit: () => boolean;
};

/** One per popup. Pure: popupKeys.test.ts runs it in Node. */
export function createRegistry(): PopupKeys {
  let entries: Press[] = [];
  return {
    register(press) {
      entries = [...entries, press];
      return () => {
        entries = entries.filter((entry) => entry !== press);
      };
    },
    submit() {
      for (let i = entries.length - 1; i >= 0; i--) {
        const press = entries[i].current;
        if (press) {
          press();
          return true;
        }
      }
      return false;
    },
  };
}

const PopupKeysContext = createContext<PopupKeys | null>(null);

/** Popup puts this around its content. */
export const PopupKeysProvider = PopupKeysContext.Provider;

/** Popup: its registry, made once. */
export function usePopupKeysRegistry(): PopupKeys {
  const [registry] = useState(createRegistry);
  return registry;
}

/** The registry of the popup around this component, or null outside a popup (Field). */
export function usePopupKeys(): PopupKeys | null {
  return useContext(PopupKeysContext);
}

/** Button: inside a popup, offer `press` to Enter while `enabled` (primary, not disabled or loading). */
export function usePopupDefault(enabled: boolean, press: () => void): void {
  const registry = useContext(PopupKeysContext);
  const ref = useRef<(() => void) | null>(null);
  useLayoutEffect(() => {
    ref.current = enabled ? press : null;
  });
  useLayoutEffect(() => (registry ? registry.register(ref) : undefined), [registry]);
}
