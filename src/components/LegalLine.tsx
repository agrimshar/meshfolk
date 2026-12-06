import { Platform } from 'react-native';

import { useTheme } from '@/theme';

import { Text } from './Text';

export type LegalLineProps = {
  /** "Terms" pressed. Sign in opens the Terms page in the app (useSignInScreen().openTerms). */
  onTerms: () => void;
  /** "Privacy Policy" pressed. Sign in opens the Privacy Policy page (useSignInScreen().openPrivacy). */
  onPrivacy: () => void;
};

/**
 * The terms line on Sign in (.mf-legal): centred <Text variant="caption"
 * color="onSurfaceVariant">, 4px below the last button:
 * "By continuing you agree to our Terms and Privacy Policy."
 * "Terms" and "Privacy Policy" are nested <Text> in on-surface, underlined, role link,
 * calling onTerms and onPrivacy. Web: Enter on a focused link opens it. The copy never changes.
 *
 * Used by: 01-Main, 51-MainDark.
 */
export function LegalLine({ onTerms, onPrivacy }: LegalLineProps) {
  const theme = useTheme();
  const link = { textDecorationLine: 'underline' } as const;
  // Web: the links are spans, and Enter on a focused span does nothing by itself.
  const enterOpens = (open: () => void): object =>
    Platform.OS === 'web'
      ? {
          onKeyDown: (e: { key: string; preventDefault: () => void }) => {
            if (e.key !== 'Enter') return;
            e.preventDefault();
            open();
          },
        }
      : {};
  return (
    <Text variant="caption" color="onSurfaceVariant" align="center" style={{ marginTop: theme.space[1] }}>
      {'By continuing you agree to our '}
      <Text variant="caption" accessibilityRole="link" onPress={onTerms} style={link} {...enterOpens(onTerms)}>
        Terms
      </Text>
      {' and '}
      <Text variant="caption" accessibilityRole="link" onPress={onPrivacy} style={link} {...enterOpens(onPrivacy)}>
        Privacy Policy
      </Text>
      .
    </Text>
  );
}
