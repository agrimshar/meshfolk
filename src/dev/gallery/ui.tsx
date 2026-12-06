import { Component, type ErrorInfo, type ReactNode } from 'react';
import { View, type StyleProp, type ViewStyle } from 'react-native';

import { Text } from '@/components';
import { useTheme } from '@/theme';

/** A labelled example inside a section. */
export function Sample({ label, children, style }: { label: string; children: ReactNode; style?: StyleProp<ViewStyle> }) {
  const theme = useTheme();
  return (
    <View style={{ gap: theme.space[2] }}>
      <Text variant="caption" color="onSurfaceVariant">
        {label}
      </Text>
      <View style={style}>
        <SectionBoundary>{children}</SectionBoundary>
      </View>
    </View>
  );
}

/** Lays samples out in a wrapping row. */
export function Row({ children, gap = 12, align = 'center' }: { children: ReactNode; gap?: number; align?: ViewStyle['alignItems'] }) {
  return <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap, alignItems: align }}>{children}</View>;
}

/** Stand-in for a screen region in a sample (e.g. the area a full-bleed component fills). */
export function Frame({ height, children }: { height: number; children?: ReactNode }) {
  const theme = useTheme();
  return (
    <View
      style={{
        height,
        borderRadius: theme.radius.md,
        overflow: 'hidden',
        backgroundColor: theme.colors.surface,
        borderWidth: 1,
        borderColor: theme.colors.outline,
      }}
    >
      {children}
    </View>
  );
}

function Broken({ message }: { message: string }) {
  const theme = useTheme();
  return (
    <View
      style={{
        padding: theme.space[4],
        borderRadius: theme.radius.md,
        borderWidth: 1.5,
        borderStyle: 'dashed',
        borderColor: theme.colors.outline,
      }}
    >
      <Text variant="label" color="onSurfaceVariant">
        {message}
      </Text>
    </View>
  );
}

/** Keeps one section's failure inside that section: it shows "Error: <message>". */
export class SectionBoundary extends Component<{ children: ReactNode }, { error: Error | null }> {
  state: { error: Error | null } = { error: null };

  static getDerivedStateFromError(error: Error) {
    return { error };
  }

  componentDidCatch(error: Error, info: ErrorInfo) {
    console.error(error, info.componentStack);
  }

  render() {
    const { error } = this.state;
    if (!error) return this.props.children;
    return <Broken message={`Error: ${error.message}`} />;
  }
}
