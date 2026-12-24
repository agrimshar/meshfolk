import type { ReactNode } from 'react';
import { View } from 'react-native';

import { useTheme } from '@/theme';

import { Icon } from './Icon';
import { icons } from './icons';
import { Text } from './Text';
import { Touchable } from './Touchable';
import { useLineHeight } from './useLineHeight';

/**
 * Under a message that did not go (.mf-fail): what happened, in `danger` with its icon, then what
 * can be done about it as quiet words in the label type, 48px targets each: "Not sent." with "Try
 * again" and "Discard". At the right, under the bubble. They wrap under the line when it is long or
 * the text is large. The message stays until one of them is pressed.
 *
 * The line is drawn and not announced: the thread says it once for all of them.
 *
 * Used by: 49-MessageFailed.
 */
export type NotSentNoticeProps = {
  line: string;
  actions: readonly { label: string; onPress: () => void }[];
};

export function NotSentNotice({ line, actions }: NotSentNoticeProps): ReactNode {
  const { layout, space } = useTheme();
  const row = useLineHeight('captionStrong');
  return (
    <View
      style={{
        alignSelf: 'flex-end',
        maxWidth: '100%',
        flexDirection: 'row',
        flexWrap: 'wrap',
        alignItems: 'center',
        justifyContent: 'flex-end',
        columnGap: space[2],
        paddingLeft: space[1],
      }}
    >
      <View style={{ flexShrink: 1, flexDirection: 'row', alignItems: 'flex-start', gap: space[1.5], paddingVertical: space[1.5] }}>
        <View style={{ height: row, justifyContent: 'center' }}>
          <Icon icon={icons.notSent} size="sm" color="danger" />
        </View>
        <Text variant="captionStrong" color="danger" style={{ flexShrink: 1 }}>
          {line}
        </Text>
      </View>
      <View style={{ flexDirection: 'row', marginRight: -space[2] }}>
        {actions.map(({ label, onPress }) => (
          <Touchable
            key={label}
            onPress={onPress}
            feedback="quiet"
            accessibilityLabel={label}
            style={{ minWidth: layout.minTouch, minHeight: layout.minTouch, alignItems: 'center', justifyContent: 'center', paddingHorizontal: space[2] }}
          >
            <Text variant="label" style={{ textDecorationLine: 'underline' }}>
              {label}
            </Text>
          </Touchable>
        ))}
      </View>
    </View>
  );
}
