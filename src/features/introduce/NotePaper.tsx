import { useState } from 'react';
import { View, type StyleProp, type ViewStyle } from 'react-native';

import { Text, useLineHeight } from '@/components';
import { useTheme } from '@/theme';

import { wordsVariant } from './offerModel';

/**
 * A note somebody wrote to me, all of it, on the ruled paper of the private line (InlineNote): a
 * hairline under every line of words, whatever their size (wordsVariant).
 */
export function NotePaper({ text, style }: { text: string; style?: StyleProp<ViewStyle> }) {
  const { colors, radius, space, stroke } = useTheme();
  const variant = wordsVariant(text);
  const line = useLineHeight(variant);
  const [height, setHeight] = useState(0);
  const count = line > 0 ? Math.round(height / line) : 0;
  return (
    <View style={[{ padding: space[4], borderRadius: radius.lg, backgroundColor: colors.surfaceContainer }, style]}>
      <View onLayout={(e) => setHeight(e.nativeEvent.layout.height)}>
        <View aria-hidden pointerEvents="none" importantForAccessibility="no-hide-descendants" style={{ position: 'absolute', top: 0, left: 0, right: 0 }}>
          {Array.from({ length: count }, (_, i) => (
            <View key={i} style={{ height: line, borderBottomWidth: stroke.hairline, borderBottomColor: colors.outline }} />
          ))}
        </View>
        <Text variant={variant}>{text}</Text>
      </View>
    </View>
  );
}
