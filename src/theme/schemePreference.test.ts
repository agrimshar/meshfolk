import { describe, expect, it } from 'vitest';

import { THEME_PREFERENCE_KEY, parseThemePreference, resolveScheme } from './schemePreference';

describe('parseThemePreference', () => {
  it('reads the three stored words', () => {
    expect(parseThemePreference('light')).toBe('light');
    expect(parseThemePreference('dark')).toBe('dark');
    expect(parseThemePreference('system')).toBe('system');
  });
  it('falls back to system for anything else', () => {
    for (const raw of [null, undefined, '', 'Dark', '"dark"', 'auto']) expect(parseThemePreference(raw)).toBe('system');
  });
  it('uses the key the handoff names', () => {
    expect(THEME_PREFERENCE_KEY).toBe('meshfolk.theme');
  });
});

describe('resolveScheme', () => {
  it('a choice wins over the system', () => {
    expect(resolveScheme('light', 'dark')).toBe('light');
    expect(resolveScheme('dark', 'light')).toBe('dark');
  });
  it('system follows the phone, light when unknown', () => {
    expect(resolveScheme('system', 'dark')).toBe('dark');
    expect(resolveScheme('system', 'light')).toBe('light');
    expect(resolveScheme('system', null)).toBe('light');
    expect(resolveScheme('system', undefined)).toBe('light');
  });
});
