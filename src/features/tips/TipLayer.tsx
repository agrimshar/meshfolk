import { usePathname } from 'expo-router';
import { useEffect, useRef, type ReactNode, type RefObject } from 'react';
import { Platform, View } from 'react-native';

import { Tip, useFrameInsets } from '@/components';
import type { TipId } from '@/lib/api.types';
import { useTheme } from '@/theme';

import { useTip } from './hooks';

/** The tab roots that carry a tip. Deeper routes (People, Scan, Past requests) carry none. */
const TIP_FOR_PATH: Record<string, TipId> = { '/network': 'network', '/meet': 'meet', '/inbox': 'inbox' };

/**
 * Draws the first-time tip over the tab screens: a small glass card on a tab root while its tip
 * is open. It never blocks. A press anywhere behind the card closes the tip and still reaches
 * what was pressed; the card's own two buttons do their own thing.
 */
export function TipLayer({ children }: { children: ReactNode }) {
  const pathname = usePathname();
  const id = TIP_FOR_PATH[pathname] ?? null;
  const dismissRef = useRef<(() => void) | null>(null);
  const pressedBehind = () => dismissRef.current?.();
  return (
    <View style={{ flex: 1 }}>
      <View
        style={{ flex: 1 }}
        {...(Platform.OS === 'web' ? { onPointerDown: pressedBehind } : { onTouchStart: pressedBehind })}
      >
        {children}
      </View>
      {id ? <ActiveTip key={id} id={id} dismissRef={dismissRef} /> : null}
    </View>
  );
}

function ActiveTip({ id, dismissRef }: { id: TipId; dismissRef: RefObject<(() => void) | null> }) {
  const tip = useTip(id);
  const insets = useFrameInsets();
  const theme = useTheme();

  useEffect(() => {
    dismissRef.current = tip.visible ? tip.dismiss : null;
    return () => {
      dismissRef.current = null;
    };
  });

  if (!tip.visible) return null;

  const left = theme.space[6] + insets.left;
  const position = id === 'network' ? { top: insets.top(136) } : { bottom: insets.bottom(id === 'meet' ? 100 : 116) };

  return (
    <Tip
      title={tip.title}
      body={tip.body}
      step={tip.step}
      onGotIt={tip.gotIt}
      onSkipAll={tip.skipAll}
      style={{ position: 'absolute', left, ...position }}
    />
  );
}
