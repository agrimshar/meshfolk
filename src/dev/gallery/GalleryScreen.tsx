import { useLocalSearchParams, useRouter } from 'expo-router';
import { ScrollView, View } from 'react-native';

import { Button, IconButton, icons, Screen, Text } from '@/components';
import { ThemeProvider, useTheme, type ColorScheme } from '@/theme';

import { sections } from './sections';
import { SectionBoundary } from './ui';

type SchemeChoice = 'system' | ColorScheme;

/**
 * Development only (app/dev/gallery.tsx). Every component, one section per file in
 * ./sections. URL params:
 * - `scheme=light|dark` forces a theme (default: follow the system).
 * - `only=Button` shows one section (title, case-insensitive).
 * - `open=1` opens the popups in their sections (for screenshots).
 */
export function GalleryScreen() {
  const params = useLocalSearchParams<{ scheme?: string; only?: string }>();
  const choice: SchemeChoice = params.scheme === 'light' || params.scheme === 'dark' ? params.scheme : 'system';
  return (
    <ThemeProvider scheme={choice === 'system' ? undefined : choice}>
      <GalleryBody choice={choice} only={params.only} />
    </ThemeProvider>
  );
}

function GalleryBody({ choice, only }: { choice: SchemeChoice; only?: string }) {
  const theme = useTheme();
  const router = useRouter();
  const shown = only ? sections.filter((s) => s.title.toLowerCase() === only.toLowerCase()) : sections;
  const built = sections.filter((s) => s.status === 'built').length;

  return (
    <Screen top={56} padX={0}>
      <View style={{ paddingHorizontal: theme.space[4], gap: theme.space[3] }}>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: theme.space[3] }}>
          <IconButton
            icon={icons.back}
            accessibilityLabel="Back"
            onPress={() => (router.canGoBack() ? router.back() : router.replace('/'))}
          />
          <View style={{ flex: 1 }}>
            <Text variant="screenTitle" accessibilityRole="header">
              Components
            </Text>
            <Text variant="caption" color="onSurfaceVariant">
              {built} built, {sections.length - built} contracts
            </Text>
          </View>
        </View>
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: theme.space[1] }}>
          {(['system', 'light', 'dark'] as const).map((c) => (
            <Button
              key={c}
              size="sm"
              variant={c === choice ? 'tonal' : 'text'}
              label={c === 'system' ? 'System' : c === 'light' ? 'Light' : 'Dark'}
              accessibilityLabel={`Theme: ${c}`}
              onPress={() => router.setParams({ scheme: c === 'system' ? undefined : c })}
            />
          ))}
        </View>
      </View>
      <ScrollView
        style={{ flex: 1, marginTop: theme.space[2] }}
        contentContainerStyle={{ padding: theme.space[4], paddingBottom: 160, gap: theme.space[12] }}
      >
        {shown.map((s) => (
          <View key={s.title} style={{ gap: theme.space[4] }} testID={`section-${s.title}`}>
            <View>
              <Text variant="title">{s.title}</Text>
              <Text variant="caption" color="onSurfaceVariant">
                {s.file} ({s.status})
              </Text>
            </View>
            <SectionBoundary>
              <s.Component />
            </SectionBoundary>
          </View>
        ))}
      </ScrollView>
    </Screen>
  );
}
