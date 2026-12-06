import { Platform, Pressable, View } from 'react-native';

import { useTheme } from '@/theme';

import { Avatar } from './Avatar';
import { focusRing } from './Button';

/**
 * The 8 monster faces to pick from (.mf-avatar-grid, .mf-avatar-pick): 4 columns, rows
 * 16px apart, columns 8px apart, centred in each cell. Each cell is a Pressable around
 * <Avatar size="chain" face={i} selected={i === value}/>, role button, label
 * "Monster {i + 1}", aria-pressed / accessibilityState selected.
 * Order is the AvatarIndex order (0 you ... 7 lena): never reorder.
 *
 * Lives in the "Pick your monster" popup opened by "Change avatar" on Your profile.
 * Picking only selects; the popup's "Save" button writes profiles.avatar.
 *
 * Used by: 43-AvatarPicker.
 */
export type AvatarGridProps = {
  value: number;
  onChange: (face: number) => void;
};

/** Two rows of four: the 8 faces in AvatarIndex order. */
const rows = [
  [0, 1, 2, 3],
  [4, 5, 6, 7],
] as const;

export function AvatarGrid({ value, onChange }: AvatarGridProps) {
  const theme = useTheme();
  return (
    <View style={{ gap: theme.space[4] }}>
      {rows.map((faces) => (
        <View key={faces[0]} style={{ flexDirection: 'row', gap: theme.space[2] }}>
          {faces.map((face) => {
            const selected = face === value;
            return (
              <View key={face} style={{ flex: 1, alignItems: 'center' }}>
                <Pressable
                  onPress={() => onChange(face)}
                  accessibilityRole="button"
                  accessibilityLabel={`Monster ${face + 1}`}
                  accessibilityState={{ selected }}
                  {...(Platform.OS === 'web' ? { 'aria-pressed': selected } : null)}
                  style={(state) => [
                    { borderRadius: theme.radius.pill },
                    focusRing(theme, (state as { focused?: boolean }).focused),
                  ]}
                >
                  <Avatar face={face} size="chain" selected={selected} />
                </Pressable>
              </View>
            );
          })}
        </View>
      ))}
    </View>
  );
}
