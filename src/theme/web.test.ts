import { describe, expect, it } from 'vitest';

import { colorTokens } from './tokens.generated';
import { themeBootScript, webGround, webRootCss } from './web';

/** Runs the boot script against a fake page. */
function boot({ stored, systemDark, blocked = false }: { stored: string | null; systemDark: boolean; blocked?: boolean }) {
  const attributes: Record<string, string> = {};
  const style: Record<string, string> = {};
  const meta = {
    content: '',
    setAttribute(name: string, value: string) {
      if (name === 'content') this.content = value;
    },
  };
  const document = {
    documentElement: { setAttribute: (name: string, value: string) => (attributes[name] = value), style },
    querySelector: () => meta,
  };
  const localStorage = {
    getItem: () => {
      if (blocked) throw new Error('blocked');
      return stored;
    },
  };
  const window = { matchMedia: () => ({ matches: systemDark }) };
  new Function('document', 'localStorage', 'window', themeBootScript)(document, localStorage, window);
  return { theme: attributes['data-theme'], colorScheme: style.colorScheme, themeColor: meta.content };
}

describe('themeBootScript', () => {
  it('a stored choice wins over the system', () => {
    expect(boot({ stored: 'dark', systemDark: false })).toEqual({ theme: 'dark', colorScheme: 'dark', themeColor: webGround.dark });
    expect(boot({ stored: 'light', systemDark: true })).toEqual({ theme: 'light', colorScheme: 'light', themeColor: webGround.light });
  });
  it('system, nothing stored or a damaged value follows the system', () => {
    expect(boot({ stored: 'system', systemDark: true }).theme).toBe('dark');
    expect(boot({ stored: null, systemDark: false }).theme).toBe('light');
    expect(boot({ stored: '"dark"', systemDark: false }).theme).toBe('light');
  });
  it('blocked storage still marks the page', () => {
    expect(boot({ stored: 'dark', systemDark: true, blocked: true }).theme).toBe('dark');
  });
});

describe('webRootCss', () => {
  it('sizes the page to what the browser shows and stops overscroll', () => {
    expect(webRootCss).toContain('height: 100dvh');
    expect(webRootCss).toContain('overscroll-behavior: none');
  });
  it('paints the chosen ground in both schemes', () => {
    expect(webRootCss).toContain(`html[data-theme="dark"] body { background-color: ${webGround.dark}; }`);
    expect(webRootCss).toContain(`html[data-theme="light"] body { background-color: ${webGround.light}; }`);
  });
  it('draws the keyboard focus ring in the accent of the chosen scheme', () => {
    expect(webRootCss).toContain(`html[data-theme="dark"] { --mf-focus: ${colorTokens.dark.accent}; }`);
    expect(webRootCss).toContain(':focus-visible { outline: 2px solid var(--mf-focus); outline-offset: 2px; }');
  });
  it('gives buttons, fields and what is chosen a line where the browser takes the fills away', () => {
    const forced = webRootCss.slice(webRootCss.indexOf('@media (forced-colors: active)'));
    expect(forced).toMatch(/button, input, textarea.*border: 1px solid ButtonBorder/);
    expect(forced).toMatch(/\[aria-checked="true"\], \[aria-selected="true"\].*Highlight/);
    expect(forced).toMatch(/\[data-icon="line"\].*stroke: ButtonText/);
  });
});

describe('what stands on a page before the app runs', () => {
  it('has the ink and the ground of each scheme, which the page cannot get from the theme yet', () => {
    expect(webRootCss).toContain(`--mf-ink: ${colorTokens.light.onSurface}`);
    expect(webRootCss).toContain(`--mf-ink: ${colorTokens.dark.onSurface}`);
  });

  it('shows the loading sign only after a second, so a quick start never blinks', () => {
    expect(webRootCss).toMatch(/\.mf-loading \{[^}]*opacity: 0;[^}]*\b1s\b/);
  });
});
