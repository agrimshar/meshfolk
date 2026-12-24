import { useLayoutEffect, useRef, useState, type ComponentRef } from 'react';
import { Platform, ScrollView, View } from 'react-native';

import type { MonsterSceneName } from '@/assets/monsters';
import { useTheme } from '@/theme';

import { Button } from './Button';
import { figureHeight, figureTop } from './emptyStateFit';
import { Figure } from './Figure';
import { hasNoTitle } from './focusVisible';
import { useQuietFill } from './ground';
import { heading } from './heading';
import { Icon, type LucideIcon } from './Icon';
import { fadeMask } from './TabScrollView';
import { Text } from './Text';
import { useAnnounce } from './useAnnounce';

export type StateAction = {
  /** A verb: "Open my code", "Try again". */
  label: string;
  onPress: () => void;
  icon?: LucideIcon;
  /** When the label alone is not enough out of its place. */
  accessibilityLabel?: string;
};

/**
 * An empty or blocked state (.mf-empty): fills the remaining space (flex 1), text centred,
 * padding 0 24px `bottomPadding`. The picture stands 72px under the header on every screen, so it
 * does not jump from one empty screen to the next.
 *
 * 1. Either a <Figure scene={scene} height={170} />, or (for `icon`) an 88px quiet disc with
 *    the icon at 36px in on-surface (.mf-empty__icon). On a short phone or at large text the
 *    picture is smaller, then gone, so the words and the way on stay in view (emptyStateFit.ts).
 * 2. `title`: <Text variant="screenTitle" align="center">, 20px above (.mf-empty__title). A header; on
 *    the web the title of the page (level 1) where the screen has none.
 * 3. `body`: <Text variant="emptyBody" color="onSurfaceVariant" align="center">, 8px
 *    above, maxWidth 280 (.mf-empty__body).
 * 4. `primaryAction` (the one filled button of the screen: leave it out when the screen has one
 *    already), 24px under the text, then `quietAction`, a text button, 8px under it. An empty
 *    screen should offer the step that fills it.
 * What does not fit scrolls, and fades out at both ends as a list does (web).
 *
 * `announced`: a screen reader says title and body when it appears (ScreenState). An empty list
 * is not news, so it is off by default.
 *
 * Copy from the frames, word for word:
 * - Network (wave): "Your people show up here once you meet" (docs/product.md).
 * - Requests (airplane): "Nothing here yet" / "Requests for intros land here. Check back later."
 * - Chats (coffee): "No chats yet" / "When an intro is accepted, a group chat opens here."
 * - Camera off (icon cameraOff, bottomPadding 40): "Camera access is off" /
 *   "Turn it on in Settings to scan someone's code. You can still show yours."
 *
 * Used by: 09-NetworkEmpty, 29-InboxEmpty, 32-InboxChatsEmpty, 47-CameraOff,
 * 58-InboxEmptyDark, 59-NetworkEmptyDark, 64-InboxChatsEmptyDark.
 */
export type EmptyStateProps = {
  /** A monster scene (Network, Requests, Chats). Give `scene` or `icon`, not both. */
  scene?: MonsterSceneName;
  /** An icon in a disc (Camera access is off). */
  icon?: LucideIcon;
  title: string;
  body?: string;
  primaryAction?: StateAction;
  quietAction?: StateAction;
  /** What the screen draws over its foot: 120 on tab screens (clears the tab bar), 40 on the camera screen, a clearance of `theme.layout`. @default 120 */
  bottomPadding?: number;
  /** @default false */
  announced?: boolean;
};

export function EmptyState({
  scene,
  icon,
  title,
  body,
  primaryAction,
  quietAction,
  bottomPadding = 120,
  announced = false,
}: EmptyStateProps) {
  const theme = useTheme();
  const { layout, space } = theme;
  const quietFill = useQuietFill();
  const [room, setRoom] = useState<number | null>(null);
  const [words, setWords] = useState<number | null>(null);
  const figure = room !== null && words !== null ? figureHeight(room - bottomPadding, words) : null;
  const content = (figure ?? 0) + (words ?? 0);
  const top = room === null ? 0 : figureTop(room - bottomPadding, content);
  const scrolls = room !== null && content > room - bottomPadding;
  /** Where the bar over the foot starts. */
  const bar = layout.tabBar.bottom + layout.tabBar.height;
  const ends = bottomPadding >= bar ? layout.threadFadeMask(bar + space[6], bar) : layout.listFadeMaskTop;
  const box = useRef<ComponentRef<typeof View>>(null);
  const [level, setLevel] = useState<1 | 2>(2);
  useLayoutEffect(() => {
    if (Platform.OS === 'web' && box.current && hasNoTitle(box.current as unknown as HTMLElement)) setLevel(1);
  }, []);
  useAnnounce(announced ? [`${title}.`, body].filter(Boolean).join(' ') : null, true);

  return (
    <ScrollView
      // Measured first, in one frame that nobody sees, so the picture does not jump.
      style={[{ flex: 1, minHeight: 0, opacity: figure === null ? 0 : 1 }, scrolls && Platform.OS === 'web' ? fadeMask(ends) : null]}
      onLayout={(e) => setRoom(e.nativeEvent.layout.height)}
      contentContainerStyle={{
        flexGrow: 1,
        alignItems: 'center',
        paddingTop: scrolls ? space[3] : top,
        paddingHorizontal: space[6],
        paddingBottom: bottomPadding,
      }}
      alwaysBounceVertical={false}
      keyboardShouldPersistTaps="handled"
      showsVerticalScrollIndicator={false}
    >
      {scene ? (
        figure ? <Figure scene={scene} height={figure} /> : null
      ) : icon && (figure ?? 0) >= DISC ? (
        <View
          style={{
            width: DISC,
            height: DISC,
            borderRadius: theme.radius.pill,
            alignItems: 'center',
            justifyContent: 'center',
            backgroundColor: theme.colors[quietFill],
          }}
        >
          <Icon icon={icon} size="empty" />
        </View>
      ) : null}
      <View ref={box} onLayout={(e) => setWords(e.nativeEvent.layout.height)} style={{ alignItems: 'center', maxWidth: '100%' }}>
        <View {...(announced && Platform.OS === 'web' ? { role: 'alert' as const } : null)} style={{ alignItems: 'center' }}>
          <Text
            variant="screenTitle"
            align="center"
            {...heading(level)}
            style={{ marginTop: theme.space[5] }}
          >
            {title}
          </Text>
          {body ? (
            <Text
              variant="emptyBody"
              color="onSurfaceVariant"
              align="center"
              style={{ marginTop: theme.space[2], maxWidth: BODY_MAX_WIDTH }}
            >
              {body}
            </Text>
          ) : null}
        </View>
        {primaryAction || quietAction ? (
          <View style={{ marginTop: theme.space[6], alignItems: 'center', gap: theme.space[2], maxWidth: '100%' }}>
            {primaryAction ? <Button {...primaryAction} style={{ alignSelf: 'center' }} /> : null}
            {quietAction ? <Button {...quietAction} variant="text" style={{ alignSelf: 'center' }} /> : null}
          </View>
        ) : null}
      </View>
    </ScrollView>
  );
}

/** Sizes drawn in .mf-empty and the frames, with no token: icon disc, body width. */
const DISC = 88;
const BODY_MAX_WIDTH = 280;
