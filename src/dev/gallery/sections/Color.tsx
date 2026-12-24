import { View } from 'react-native';

import { Icon, icons, Text, type LucideIcon } from '@/components';
import { toneColors, useTheme, type ColorToken, type Tone } from '@/theme';
import { contrastPairs, MIN_CONTRAST } from '@/theme/contrast';

import { defineSection } from '../types';
import { Sample } from '../ui';

const fills: ColorToken[] = ['surface', 'surfaceContainer', 'surfaceContainerHigh', 'fillOnGround', 'primaryContainer', 'secondaryContainer', 'accent', 'primary', 'inverseSurface'];
const tones: Record<Tone, { icon: LucideIcon; words: string }> = {
  positive: { icon: icons.accepted, words: 'Accepted' },
  caution: { icon: icons.offline, words: 'No connection' },
  danger: { icon: icons.notSent, words: 'Not sent' },
  info: { icon: icons.private, words: 'Names stay private' },
};

function Swatch({ token }: { token: ColorToken }) {
  const { colors, radius, space, stroke } = useTheme();
  return (
    <View style={{ width: '47%', gap: space[1] }}>
      <View style={{ height: space[14], borderRadius: radius.sm, backgroundColor: colors[token], borderWidth: stroke.hairline, borderColor: colors.outline }} />
      <Text variant="caption">{token}</Text>
    </View>
  );
}

function ToneRow({ tone }: { tone: Tone }) {
  const { colors, radius, space } = useTheme();
  const names = toneColors[tone];
  const { icon, words } = tones[tone];
  const pill = { flexDirection: 'row', alignItems: 'center', gap: space[1.5], paddingHorizontal: space[3], paddingVertical: space[1.5], borderRadius: radius.pill } as const;
  return (
    <View style={{ flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: space[2.5] }}>
      <View style={[pill, { backgroundColor: colors[names.container] }]}>
        <Icon icon={icon} size="sm" color={names.onContainer} />
        <Text variant="captionStrong" color={names.onContainer}>
          {words}
        </Text>
      </View>
      <View style={[pill, { backgroundColor: colors[names.solid] }]}>
        <Text variant="label" color={names.onSolid}>
          {words}
        </Text>
      </View>
      <Text variant="label" color={names.solid}>
        {tone}
      </Text>
    </View>
  );
}

/** Fields, chips and buttons inside a popup, on the flat glass that Android and Reduce Transparency draw. */
function FlatPopup() {
  const { colors, glass, radius, space, stroke } = useTheme();
  const inset = { paddingHorizontal: space[4], paddingVertical: space[3], borderRadius: radius.md } as const;
  return (
    <View style={{ gap: space[2.5], padding: space[5], borderRadius: radius.xl, backgroundColor: glass.flat.strong, boxShadow: `${glass.edge}, ${glass.ring}` }}>
      <Text variant="popupTitle">A flat popup</Text>
      <View style={[inset, { backgroundColor: colors.surfaceContainer, boxShadow: `inset 0 0 0 ${stroke.control}px ${colors.controlOutline}` }]}>
        <Text color="onSurfaceVariant">A field: controlOutline</Text>
      </View>
      {(['surfaceContainerHigh', 'secondaryContainer', 'primaryContainer'] as const).map((token) => (
        <View key={token} style={[inset, { backgroundColor: colors[token] }]}>
          <Text>{token}</Text>
        </View>
      ))}
    </View>
  );
}

function ColorSection() {
  const theme = useTheme();
  const { colors, radius, space } = theme;
  const lowest = contrastPairs(theme.scheme)
    .sort((a, b) => a.ratio / MIN_CONTRAST[a.use] - b.ratio / MIN_CONTRAST[b.use])
    .slice(0, 8);
  return (
    <View style={{ gap: space[8] }}>
      <Sample label="Fills" style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space[3] }}>
        {fills.map((token) => (
          <Swatch key={token} token={token} />
        ))}
      </Sample>
      <Sample label="On the paper: fillOnGround (left) against surfaceContainerHigh" style={{ flexDirection: 'row', gap: space[2] }}>
        {(['fillOnGround', 'surfaceContainerHigh'] as const).map((token) => (
          <View key={token} style={{ flex: 1, minHeight: space[14], borderRadius: radius.pill, alignItems: 'center', justifyContent: 'center', backgroundColor: colors[token] }}>
            <Text variant="bodyStrong">Message</Text>
          </View>
        ))}
      </Sample>
      <Sample label="Tones: quiet pair, solid, words. Always with an icon or a word" style={{ gap: space[3] }}>
        {(Object.keys(tones) as Tone[]).map((tone) => (
          <ToneRow key={tone} tone={tone} />
        ))}
      </Sample>
      <Sample label="Flat glass: nothing inside has the popup's fill">
        <FlatPopup />
      </Sample>
      <Sample label="The closest pairs of all (src/theme/contrast.ts)">
        {lowest.map((p) => (
          <Text key={`${p.fg} ${p.on}`} variant="bodySmall" tabular>
            {`${p.ratio.toFixed(2)}  ${p.fg} on ${p.on}, ${p.use} needs ${MIN_CONTRAST[p.use]}`}
          </Text>
        ))}
      </Sample>
    </View>
  );
}

export default defineSection({ title: 'Color', file: 'src/theme/tokens.extended.ts', status: 'built', order: 5, Component: ColorSection });
