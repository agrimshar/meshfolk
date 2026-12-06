import { View, type StyleProp, type ViewStyle } from 'react-native';

import { monsterScenes, type MonsterSceneName } from '@/assets/monsters';
import { useTheme } from '@/theme';

export type { MonsterSceneName };

export type FigureProps = {
  /**
   * The scene, one job each (Figure README):
   * peek (sign in), nametag (name step), bubble (sentence step), binoculars (tags step),
   * scan (camera), peeker-head (behind the QR on Meet), highfive (Connected),
   * letter (Connection profile), hourglass (waiting on Sam), alone (empty Network),
   * airplane (no requests), coffee (no chats), confetti (intro accepted), sleepy, wave,
   * string, selfie, tangle, knock, bell, peeker.
   */
  scene: MonsterSceneName;
  /**
   * Height in px; width follows the drawing. Figure README presets: 320 hero, 240
   * default, 140 small. The frames use: Sign in peek 210, onboarding 132, camera scan 140,
   * Connected highfive 180, profile letter 220, empty states 170, waiting hourglass 150,
   * Meet peeker-head 64.
   * @default 240
   */
  height?: number;
  /** Layout only (margins, alignSelf). */
  style?: StyleProp<ViewStyle>;
};

/**
 * A hand-drawn monster scene (.mf-figure). The app's only illustration: at most one per
 * screen, on hero moments and empty states, standing straight on `surface` with no box.
 *
 * Theme aware: Olive night draws the dark copy (pale backing shape #E4DFCB swapped for
 * #3A4027, built by scripts/sync-design.mjs). Colours are baked in; never recolour.
 * Decorative: hidden from screen readers.
 */
export function Figure({ scene, height = 240, style }: FigureProps) {
  const theme = useTheme();
  const s = monsterScenes[scene];
  const Svg = theme.scheme === 'dark' ? s.dark : s.light;
  const width = Math.round((height * s.width) / s.height);
  return (
    <View
      accessible={false}
      importantForAccessibility="no-hide-descendants"
      aria-hidden
      style={[{ width, height }, style]}
    >
      <Svg width={width} height={height} />
    </View>
  );
}
