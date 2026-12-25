import { View } from 'react-native';

import { Popup, Text, Touchable } from '@/components';
import { useTheme } from '@/theme';

export type ContentsPopupProps = {
  visible: boolean;
  /** "On this page" */
  title: string;
  headings: readonly string[];
  onPick: (heading: string) => void;
  onClose: () => void;
};

/**
 * The sections of a long legal page, one row each, in the order of the page. A row closes the
 * popup and the page stands at that section. Rows: `body`, 48 tall at least, a hairline between
 * them, 12px under the title. No Cancel: Close stays in reach at the top while the list scrolls.
 */
export function ContentsPopup({ visible, title, headings, onPick, onClose }: ContentsPopupProps) {
  const { colors, layout, space, stroke } = useTheme();
  return (
    <Popup visible={visible} onClose={onClose} title={title}>
      <View role="list" style={{ marginTop: space[3] }}>
        {headings.map((heading, index) => (
          <View key={heading} role="listitem">
            <Touchable
              feedback="row"
              accessibilityLabel={heading}
              onPress={() => onPick(heading)}
              style={{
                minHeight: layout.minTouch,
                justifyContent: 'center',
                paddingVertical: space[3],
                borderTopWidth: index === 0 ? 0 : stroke.hairline,
                borderTopColor: colors.outline,
              }}
            >
              <Text variant="body">{heading}</Text>
            </Touchable>
          </View>
        ))}
      </View>
    </Popup>
  );
}
