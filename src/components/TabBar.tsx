import { useEffect, useRef, type ReactNode } from 'react';
import { Platform, StyleSheet, View, type PressableProps, type StyleProp, type ViewStyle } from 'react-native';
import Animated, { useAnimatedStyle, useSharedValue, withDelay, withTiming } from 'react-native-reanimated';

import { haptics } from '@/lib/haptics';
import { useFontScale, useReducedMotion, useTheme } from '@/theme';

import { Dot } from './Dot';
import { Glass } from './Glass';
import { Icon } from './Icon';
import { icons } from './icons';
import { useToastFloor } from './toastPlace';
import { Touchable } from './Touchable';
import { useFrameInsets } from './useFrameInsets';
import { useWebKeyboardInset } from './useWebKeyboardInset';

/** Exactly three tabs. Never add a fourth, never a floating action button. */
export type TabName = 'network' | 'meet' | 'inbox';

export const tabMeta = {
  network: { label: 'Network', icon: icons.tabNetwork },
  meet: { label: 'Meet', icon: icons.tabMeet },
  inbox: { label: 'Inbox', icon: icons.tabInbox },
} as const;

export type TabBarProps = {
  /** Three <TabBarItem>s, in the order Network, Meet, Inbox. */
  children: ReactNode;
  /** Hidden (still mounted, so the tab routes stay registered): the camera. */
  hidden?: boolean;
  style?: StyleProp<ViewStyle>;
};

/**
 * The tab bar (.mf-tabbar): a glass pill, 64px tall (up to 67 with larger text), 8px padding,
 * 4px between tabs, floating over content: `space-6` from the sides, 28px from the bottom plus any
 * home indicator taller than the frame's. On every top-level screen; hidden in chats, popups, the camera
 * and onboarding (those routes live outside app/(tabs) or set `hidden`). Web: also hidden
 * while iOS Safari's keyboard is up (useWebKeyboardInset), as the keyboard covers it on
 * iOS: the page is then only as tall as what shows above the keyboard, and the bar would
 * sit over the search results.
 *
 * Web: a navigation landmark around the tablist, so a screen reader can jump to it and past it.
 *
 * Content scrolls under it: lists end with theme.layout.tabBarClearance (132px).
 */
export function TabBar({ children, hidden = false, style }: TabBarProps) {
  const theme = useTheme();
  const frame = useFrameInsets();
  const webKeyboard = useWebKeyboardInset();
  const labelGrowth = useLabelGrowth();
  const away = hidden || webKeyboard > 0;
  const height = theme.layout.tabBar.height + labelGrowth;
  useToastFloor(away ? 0 : frame.bottom(theme.layout.tabBar.bottom) + height);
  const position: ViewStyle = {
    position: 'absolute',
    left: theme.layout.tabBar.sideInset + frame.left,
    right: theme.layout.tabBar.sideInset + frame.right,
    bottom: frame.bottom(theme.layout.tabBar.bottom),
  };
  return (
    // expo-router's <TabList asChild> passes a row style; the outer view stays a column so
    // the glass pill keeps its full width.
    <View
      style={[position, style, styles.outer, away ? { display: 'none' } : null]}
      role={Platform.OS === 'web' ? 'navigation' : undefined}
      aria-label={Platform.OS === 'web' ? 'Tabs' : undefined}
    >
      <Glass
        float
        role="tablist"
        aria-label="Tabs"
        radius={theme.radius.pill}
        style={{
          height,
          padding: theme.space[2],
          gap: theme.space[1],
          flexDirection: 'row',
        }}
      >
        {children}
      </Glass>
    </View>
  );
}

/** What larger text adds to the 16px line of a tab's label: at most 3.2px (its cap is 1.2). The bar grows by it and the icon moves up by half, so the two never touch. */
function useLabelGrowth(): number {
  const cap = useTheme().fontScaleCaps.tabLabel;
  return LABEL_LINE * (Math.min(useFontScale(), cap) - 1);
}
const LABEL_LINE = 16;

export type TabBarItemProps = Omit<PressableProps, 'children' | 'style'> & {
  tab: TabName;
  /** Set by expo-router's TabTrigger (asChild), or by hand in the gallery. */
  isFocused?: boolean;
  /** Something new in Inbox. Inbox only. No counts anywhere. */
  dot?: boolean;
  /** Passed by TabTrigger; unused (navigation happens in onPress). */
  href?: string;
};

/**
 * One tab (.mf-tab). Selected: an `inverse-surface` pill with the icon (20px) stacked on
 * its label (12px, 5px above the bottom). Others: a 24px icon in on-surface-variant.
 *
 * Selecting glides (TabBar README): the icon moves up 8px and scales 24 -> 20, the label
 * rises 6px and fades in, the pill grows from 70% and fades in. 360ms on
 * cubic-bezier(0.2, 0, 0, 1), fades 200ms, icon colour 240ms. The tab being left plays it
 * backwards. A tab that is selected when the bar mounts plays the glide once after 80ms.
 * Reduce Motion: jumps to the end state. Transforms and opacity only (UI thread).
 * Accessibility: role tab with selected state, label "Inbox" or "Inbox, new" with the dot. The
 * drawn label grows only a little (`tabLabel`), so on iOS a long press shows it large.
 * Keyboard (web): Enter and Space switch tabs. A press on a tab that is not selected plays the select haptic.
 */
export function TabBarItem({ tab, isFocused = false, dot = false, href: _href, onPress, ...pressable }: TabBarItemProps) {
  const theme = useTheme();
  const reduceMotion = useReducedMotion();
  const { durations, easings } = theme.motion;
  const lift = 8 + useLabelGrowth() / 2;
  const meta = tabMeta[tab];

  const move = useSharedValue(0);
  const fade = useSharedValue(0);
  const tint = useSharedValue(0);
  const mountedRef = useRef(false);

  useEffect(() => {
    const target = isFocused ? 1 : 0;
    const firstRun = !mountedRef.current;
    mountedRef.current = true;
    if (reduceMotion) {
      move.set(target);
      fade.set(target);
      tint.set(target);
      return;
    }
    const delay = firstRun && isFocused ? durations.tabEnterDelay : 0;
    move.set(withDelay(delay, withTiming(target, { duration: durations.tabGlide, easing: easings.emphasized })));
    fade.set(withDelay(delay, withTiming(target, { duration: durations.tabFade, easing: easings.fade })));
    tint.set(withDelay(delay, withTiming(target, { duration: durations.tabColor, easing: easings.fade })));
  }, [isFocused, reduceMotion, move, fade, tint, durations, easings]);

  const pillStyle = useAnimatedStyle(() => ({
    opacity: fade.get(),
    transform: [{ scale: 0.7 + 0.3 * move.get() }],
  }));
  const iconStyle = useAnimatedStyle(() => ({
    transform: [{ translateY: -lift * move.get() }, { scale: 1 - (1 - 20 / 24) * move.get() }],
  }));
  const iconOffStyle = useAnimatedStyle(() => ({ opacity: 1 - tint.get() }));
  const iconOnStyle = useAnimatedStyle(() => ({ opacity: tint.get() }));
  const labelStyle = useAnimatedStyle(() => ({
    opacity: fade.get(),
    transform: [{ translateY: 6 * (1 - move.get()) }],
  }));

  return (
    <Touchable
      {...pressable}
      onPress={(e) => {
        // Web, Enter: react-native-web passes the raw DOM keyup event here, and expo-router's
        // TabTrigger, which takes only a mouse click, throws on it and does not switch. Click
        // the tab instead; that click comes back here as a normal press.
        if (Platform.OS === 'web' && typeof KeyboardEvent !== 'undefined' && (e as unknown) instanceof KeyboardEvent) {
          ((e as unknown as KeyboardEvent).target as HTMLElement).click();
          return;
        }
        if (!isFocused) haptics.select();
        onPress?.(e);
      }}
      feedback="quiet"
      accessibilityRole="tab"
      accessibilityState={{ selected: isFocused }}
      accessibilityLabel={dot ? `${meta.label}, new` : meta.label}
      accessibilityShowsLargeContentViewer
      accessibilityLargeContentTitle={meta.label}
      style={[styles.tab, { borderRadius: theme.radius.pill }]}
    >
      <Animated.View
        style={[StyleSheet.absoluteFill, { borderRadius: theme.radius.pill, backgroundColor: theme.colors.inverseSurface }, pillStyle]}
      />
      <Animated.View style={iconStyle}>
        <Animated.View style={iconOffStyle}>
          <Icon icon={meta.icon} color="onSurfaceVariant" />
        </Animated.View>
        <Animated.View style={[StyleSheet.absoluteFill, iconOnStyle]}>
          <Icon icon={meta.icon} color="inverseOnSurface" />
        </Animated.View>
      </Animated.View>
      <Animated.Text
        aria-hidden
        maxFontSizeMultiplier={theme.fontScaleCaps.tabLabel}
        style={[
          styles.label,
          theme.type.tabLabel,
          { color: theme.colors.inverseOnSurface },
          labelStyle,
        ]}
      >
        {meta.label}
      </Animated.Text>
      {dot ? (
        <View style={styles.dot}>
          <Dot />
        </View>
      ) : null}
    </Touchable>
  );
}

const styles = StyleSheet.create({
  outer: { flexDirection: 'column', justifyContent: 'flex-start' },
  tab: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  label: { position: 'absolute', left: 0, right: 0, bottom: 5, textAlign: 'center' },
  dot: { position: 'absolute', top: 10, right: '26%', zIndex: 1 },
});
