import { useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { View } from 'react-native';

import { AvatarStack, Button, EmptyState, Screen, ScreenHeader, ScreenState, Text, useFrameInsets } from '@/components';
import { useFontScale, useTheme } from '@/theme';

import { PeoplePicker } from './PeoplePicker';
import { IntroducePopup } from './popups/IntroducePopup';
import { usePick, type PickModel } from './usePick';

/**
 * "Who could help Agrim?" Route: app/pick/[id].tsx, over the tabs. Those whose tags fit first, then
 * everyone else I met, with a search over names, tags and my private lines. One tap opens the confirm;
 * "Add another" there comes back here with the people picked so far in a bar at the foot.
 */
export function PickScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { space } = useTheme();
  const m = usePick(id);
  const [trayHeight, setTrayHeight] = useState(0);
  const nobody = m.status === 'ready' && m.sections.length === 0 && !m.query.trim() && !m.tray;
  const list = m.status === 'ready' && !nobody;
  const ask = m.ask ? (
    <Text variant="body" color="onSurfaceVariant" numberOfLines={3} style={{ marginTop: space[3], marginHorizontal: space[2] }}>
      {m.ask}
    </Text>
  ) : null;
  return (
    <Screen top={56} padX={16} keyboard>
      <ScreenHeader kind="back-title" title={m.title || m.copy.fallbackTitle} titleVariant="screenTitle" backLabel={m.copy.back} onBack={m.back} />
      {list || m.status === 'gone' ? null : ask}
      {m.status === 'loading' ? <ScreenState state="loading" foot="none" /> : null}
      {m.status === 'error' ? <ScreenState state="error" message={m.error} onRetry={m.retry} foot="none" /> : null}
      {m.status === 'gone' ? <ScreenState state="unavailable" message={m.copy.gone} onBack={m.back} foot="none" /> : null}
      {nobody ? (
        <EmptyState
          scene="alone"
          title={m.copy.nobody}
          body={m.nobodyLine ?? undefined}
          primaryAction={{ label: m.copy.meet, onPress: m.meet }}
          bottomPadding={space[14]}
        />
      ) : null}
      {list ? (
        <PeoplePicker
          lead={ask}
          sections={m.sections}
          query={m.query}
          setQuery={m.setQuery}
          placeholder={m.copy.placeholder}
          placeholderShort={m.copy.placeholderShort}
          searchLabel={m.copy.searchLabel}
          noMatch={m.noMatch}
          found={m.found}
          footer={<Foot lines={[m.nobodyLine, m.privateLine]} />}
          onPick={m.pick}
          clearance={m.tray ? trayHeight : 0}
        />
      ) : null}
      {m.tray ? <Tray tray={m.tray} onHeight={setTrayHeight} /> : null}
      <IntroducePopup m={m.introduce} />
    </Screen>
  );
}

function Foot({ lines }: { lines: (string | null)[] }) {
  const { space } = useTheme();
  return (
    <View style={{ marginTop: space[4], gap: space[1] }}>
      {lines.map((line) =>
        line ? (
          <Text key={line} variant="bodySmall" color="onSurfaceVariant">
            {line}
          </Text>
        ) : null,
      )}
    </View>
  );
}

/** Whom I picked so far, and the way back to the confirm. */
function Tray({ tray, onHeight }: { tray: NonNullable<PickModel['tray']>; onHeight: (height: number) => void }) {
  const theme = useTheme();
  const { space } = theme;
  const insets = useFrameInsets();
  const large = useFontScale() >= theme.layout.largeText;
  return (
    <View
      onLayout={(e) => onHeight(e.nativeEvent.layout.height)}
      style={{
        position: 'absolute',
        left: 0,
        right: 0,
        bottom: 0,
        flexDirection: large ? 'column' : 'row',
        alignItems: large ? 'stretch' : 'center',
        gap: space[3],
        paddingTop: space[3],
        paddingLeft: space[6],
        paddingRight: large ? space[6] : space[4],
        paddingBottom: insets.bottom(space[4]),
        backgroundColor: theme.colors.surfaceContainer,
        borderTopWidth: theme.stroke.hairline,
        borderTopColor: theme.colors.outline,
      }}
    >
      <View
        // The button says the names itself.
        aria-hidden
        accessibilityElementsHidden
        importantForAccessibility="no-hide-descendants"
        style={{ flex: large ? undefined : 1, minWidth: 0, flexDirection: 'row', alignItems: 'center', gap: space[3] }}
      >
        <AvatarStack faces={tray.people.map((p) => p.face)} />
        <Text variant="bodyStrong" numberOfLines={2} style={{ flexShrink: 1 }}>
          {tray.names}
        </Text>
      </View>
      <Button label={tray.label} accessibilityLabel={tray.accessibilityLabel} block={large} onPress={tray.onPress} />
    </View>
  );
}
