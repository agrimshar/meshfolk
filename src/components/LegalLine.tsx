import { View } from 'react-native';

import { useTheme } from '@/theme';

import { Text } from './Text';
import { Touchable } from './Touchable';

export type LegalLineProps = {
  /** The pages, in reading order: Terms, Community rules, Privacy Policy. */
  links: readonly { label: string; onPress: () => void }[];
};

/**
 * The rules at the foot of Sign in, centred, wrapping: "By continuing you agree to our Terms,
 * Community rules and Privacy Policy" in <Text variant="caption" color="onSurfaceVariant">. Each page is a link (role
 * link) in on-surface, underlined (the comma is not), with a 48px target of its own: the links
 * stand on a row that tall, so no other control is under the finger.
 *
 * Used by: 01-Main, 51-MainDark.
 */
export function LegalLine({ links }: LegalLineProps) {
  const { layout, radius, space } = useTheme();
  const row = { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'center', alignItems: 'center', columnGap: space[1] } as const;
  return (
    <View style={row}>
      <Text variant="caption" color="onSurfaceVariant" align="center">
        By continuing you agree to our
      </Text>
      {/* It may be narrower than its links are together: then they wrap, and none is off the screen. */}
      <View style={[row, { flexShrink: 1, maxWidth: '100%' }]}>
        {links.map(({ label, onPress }, i) => (
          <View key={label} style={[row, { flexWrap: 'nowrap' }]}>
            {i > 0 && i === links.length - 1 ? (
              <Text variant="caption" color="onSurfaceVariant">
                and
              </Text>
            ) : null}
            <Touchable
              onPress={onPress}
              feedback="quiet"
              accessibilityRole="link"
              accessibilityLabel={label}
              style={{ minHeight: layout.minTouch, justifyContent: 'center', borderRadius: radius.sm }}
            >
              <Text variant="caption" style={{ textDecorationLine: 'underline' }}>
                {label}
              </Text>
            </Touchable>
            {i < links.length - 2 ? (
              <Text variant="caption" color="onSurfaceVariant" style={{ marginLeft: -space[1] }}>
                ,
              </Text>
            ) : null}
          </View>
        ))}
      </View>
    </View>
  );
}
