// The Appearance choice as data: its storage key, its values and how it resolves (handoff
// F1). Pure: schemePreference.test.ts runs it in Node, and web.ts builds the boot script
// from the same key.
export const THEME_PREFERENCE_KEY = 'meshfolk.theme';

export type ThemePreference = 'system' | 'light' | 'dark';

/** A stored value. Anything but the bare words 'light' or 'dark' (missing, old, damaged) is 'system'. */
export function parseThemePreference(raw: string | null | undefined): ThemePreference {
  return raw === 'light' || raw === 'dark' ? raw : 'system';
}

/** The scheme to show: the choice, or under 'system' the phone's (light when it reports none). */
export function resolveScheme(preference: ThemePreference, system: string | null | undefined): 'light' | 'dark' {
  if (preference !== 'system') return preference;
  return system === 'dark' ? 'dark' : 'light';
}
