import type { ReactNode } from 'react';
import { View } from 'react-native';

import type { MonsterSceneName } from '@/assets/monsters';
import { useTheme } from '@/theme';

import { Figure } from './Figure';
import { Icon, type LucideIcon } from './Icon';
import { Text } from './Text';

/**
 * An empty or blocked state (.mf-empty): fills the remaining space (flex 1), content
 * centred both ways, text centred, padding 0 24px `bottomPadding`.
 *
 * 1. Either a <Figure scene={scene} height={170} />, or (for `icon`) an 88px
 *    `surface-container-high` disc with the icon at 36px in on-surface (.mf-empty__icon).
 * 2. `title`: <Text variant="screenTitle" align="center">, 20px above (.mf-empty__title).
 * 3. `body`: <Text variant="emptyBody" color="onSurfaceVariant" align="center">, 8px
 *    above, maxWidth 280 (.mf-empty__body).
 * 4. `action` (optional): a quiet way onward, 16px (space-4) under the body, centred like
 *    the text. A text Button or LinkButton, at most one. Without it nothing changes.
 *
 * Copy from the frames, word for word:
 * - Network (alone): "No connections yet" / "Meet someone in person and scan each other's code."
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
  body: string;
  /** 120 on tab screens (clears the tab bar), 40 on the camera screen. @default 120 */
  bottomPadding?: 120 | 40;
  /** A quiet way onward under the text: a text Button or LinkButton. At most one. */
  action?: ReactNode;
};

export function EmptyState({ scene, icon, title, body, action, bottomPadding = 120 }: EmptyStateProps) {
  const theme = useTheme();
  return (
    <View
      style={{
        flex: 1,
        alignItems: 'center',
        justifyContent: 'center',
        paddingHorizontal: theme.space[6],
        paddingBottom: bottomPadding,
      }}
    >
      {scene ? (
        <Figure scene={scene} height={FIGURE_HEIGHT} />
      ) : icon ? (
        <View
          style={{
            width: DISC,
            height: DISC,
            borderRadius: theme.radius.pill,
            alignItems: 'center',
            justifyContent: 'center',
            backgroundColor: theme.colors.surfaceContainerHigh,
          }}
        >
          <Icon icon={icon} size="empty" />
        </View>
      ) : null}
      <Text variant="screenTitle" align="center" accessibilityRole="header" style={{ marginTop: TITLE_GAP }}>
        {title}
      </Text>
      <Text
        variant="emptyBody"
        color="onSurfaceVariant"
        align="center"
        style={{ marginTop: theme.space[2], maxWidth: BODY_MAX_WIDTH }}
      >
        {body}
      </Text>
      {action ? <View style={{ marginTop: theme.space[4], alignItems: 'center' }}>{action}</View> : null}
    </View>
  );
}

/** Sizes drawn in .mf-empty and the frames, with no token: figure height, icon disc, title gap, body width. */
const FIGURE_HEIGHT = 170;
const DISC = 88;
const TITLE_GAP = 20;
const BODY_MAX_WIDTH = 280;
