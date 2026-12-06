import { Platform, ScrollView, View } from 'react-native';

import { IconButton, icons, Screen, Text } from '@/components';
import { useTheme } from '@/theme';

import type { LegalBlock } from './copy';
import type { LegalPageModel } from './hooks';

/** Web: section headings are h2 under the page's h1 (react-native-web reads aria-level). */
const SECTION_LEVEL = Platform.OS === 'web' ? { 'aria-level': 2 } : {};

/**
 * The one layout of Terms and Privacy Policy (not drawn in the frames; built like the email
 * screen). <Screen top 56, padX 24>: the glass Back button stays at the top; under it the
 * page scrolls: the title in `display` (serif 34/40) 24px below Back, "Last updated" in
 * caption onSurfaceVariant, then the intro and each section 32px apart. Section headings are
 * `heading` (sans 18/26), paragraphs `body` (16/24) in onSurface, 12px apart. A list is one
 * row per item with a 6px onSurfaceVariant dot centred on the first line. The scroll runs to
 * the bottom edge with 32px under the last line.
 */
export function LegalPageView({ m }: { m: LegalPageModel }) {
  const theme = useTheme();
  const { space } = theme;

  return (
    <Screen top={56} bottom={0} padX={24}>
      <View style={{ flexDirection: 'row' }}>
        <IconButton icon={icons.back} accessibilityLabel={m.backLabel} onPress={m.back} />
      </View>
      <ScrollView
        style={{ flex: 1 }}
        contentContainerStyle={{ paddingBottom: space[8] }}
        showsVerticalScrollIndicator={false}
      >
        <Text variant="display" accessibilityRole="header" style={{ marginTop: space[6] }}>
          {m.page.title}
        </Text>
        <Text variant="caption" color="onSurfaceVariant" style={{ marginTop: space[2] }}>
          {m.updated}
        </Text>
        <View style={{ marginTop: space[8], gap: space[3] }}>
          {m.page.intro.map((text) => (
            <Text key={text} variant="body">
              {text}
            </Text>
          ))}
        </View>
        {m.page.sections.map((section) => (
          <View key={section.heading} style={{ marginTop: space[8], gap: space[3] }}>
            <Text variant="heading" accessibilityRole="header" {...SECTION_LEVEL}>
              {section.heading}
            </Text>
            {section.blocks.map((block, index) => (
              <Block key={index} block={block} />
            ))}
          </View>
        ))}
      </ScrollView>
    </Screen>
  );
}

function Block({ block }: { block: LegalBlock }) {
  const theme = useTheme();
  if (typeof block === 'string') return <Text variant="body">{block}</Text>;
  const lineHeight = theme.type.body.lineHeight ?? 24;
  return (
    <View role="list" style={{ gap: theme.space[2] }}>
      {block.list.map((item) => (
        <View key={item} role="listitem" style={{ flexDirection: 'row', gap: theme.space[3] }}>
          <View
            style={{
              width: 6,
              height: 6,
              marginTop: (lineHeight - 6) / 2,
              borderRadius: theme.radius.pill,
              backgroundColor: theme.colors.onSurfaceVariant,
            }}
          />
          <Text variant="body" style={{ flex: 1 }}>
            {item}
          </Text>
        </View>
      ))}
    </View>
  );
}
