import { Icon, icons, Text, Touchable, useQuietFill } from '@/components';
import { useTheme } from '@/theme';

/**
 * A topic that is picked or not. It looks like a TagChip, because it becomes one: the quiet fill,
 * and picked the greener fill of a match with a tick after the word, so the state is never the
 * colour alone. The tick keeps its place while it is not there: no chip moves when one is tapped.
 * Role checkbox; 48px target, 12px between lines (ChipRow).
 */
export function PickChip({ label, picked, onToggle }: { label: string; picked: boolean; onToggle: () => void }) {
  const theme = useTheme();
  const quiet = useQuietFill();
  const ink = picked ? 'onSecondaryContainer' : 'onSurface';
  return (
    <Touchable
      onPress={onToggle}
      accessibilityRole="checkbox"
      accessibilityLabel={label}
      accessibilityState={{ checked: picked }}
      style={{
        flexDirection: 'row',
        alignItems: 'center',
        gap: theme.space[1],
        maxWidth: '100%',
        paddingHorizontal: theme.space[3],
        paddingVertical: theme.space[2],
        borderRadius: theme.radius.lg,
        backgroundColor: theme.colors[picked ? 'secondaryContainer' : quiet],
      }}
    >
      <Text variant="label" color={ink} style={{ flexShrink: 1 }}>
        {label}
      </Text>
      <Icon icon={picked ? icons.accepted : icons.add} size="sm" color={picked ? ink : 'onSurfaceVariant'} />
    </Touchable>
  );
}
