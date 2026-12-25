// The web page shell: CSS, the viewport, and the script that paints the right ground before
// any JavaScript bundle runs. app/+html.tsx puts them in every exported page. The dev server
// (npm run web, MESHFOLK_WEB_OUTPUT=single) serves Expo's own index.html instead, so the
// root ThemeProvider calls ensureWebShell() to add the same CSS and viewport there.
//
// Pure (no React Native): web.test.ts runs it in Node.
import { isTextEntry, pageFit, publishWebKeyboard, stillEditing } from '@/lib/webKeyboard';

import { THEME_PREFERENCE_KEY } from './schemePreference';
import { colorTokens } from './tokens.extended';

type Scheme = 'light' | 'dark';

/** The page ground in each scheme (`surface`). Also the browser's theme-color. */
export const webGround = { light: colorTokens.light.surface, dark: colorTokens.dark.surface } as const;

/** id of the <style> that holds webRootCss, so ensureWebShell() adds it only once. */
export const webShellStyleId = 'meshfolk-shell';

/**
 * viewport-fit=cover: env(safe-area-inset-*) reports the notch and the home indicator
 * (react-native-safe-area-context reads it on web). interactive-widget: a phone browser's
 * keyboard shrinks the page, so the chat composer stays above it. Safari ignores it
 * (iOS 26.5 measured: the layout viewport stays 714 under the keyboard); followWebKeyboard
 * does the same job there.
 */
export const webViewport = 'width=device-width, initial-scale=1, viewport-fit=cover, interactive-widget=resizes-content';

/**
 * - 100dvh after a 100% fallback: the page is as tall as what the browser shows, so its
 *   bars never hide the bottom (handoff F3, F10). iOS Safari keeps 100dvh when its keyboard
 *   opens; followWebKeyboard then sets the height to what is left above the keyboard.
 * - overscroll-behavior none: the page never scrolls or rubber-bands behind the app (F10).
 * - The ground: the Appearance choice (html[data-theme], set by themeBootScript and
 *   applyWebTheme) wins over the system scheme (the media query: a page whose script did
 *   not run).
 * - .mf-loading (LoadingSign.web.tsx): seen only when the app takes more than a second to start. .mf-plain (PlainPage.web.tsx): the page without JavaScript. Both stand in the exported HTML, so their ink follows the scheme here; the app's fonts are not there yet.
 * - The keyboard focus ring (meshfolk.css :focus-visible): 2px accent, 2px offset, on every button, link, tab, radio and checkbox, in the accent of the chosen scheme. A popup's card and the title of a screen take the focus when they open (focusVisible.ts) and draw none.
 * - High contrast (forced-colors, a Windows setting): the browser takes every fill and shadow away, so each button, field and popup gets a line, and what is chosen a thick one in the system's own colour. A line icon (Icon.tsx) is drawn in the colour of the system's words: a light one on a fill that is gone could not be seen.
 */
export const webRootCss = `
html, body { height: 100%; height: 100dvh; overscroll-behavior: none; }
#root { height: 100%; }
:root { --mf-focus: ${colorTokens.light.accent}; }
@media (prefers-color-scheme: dark) { :root { --mf-focus: ${colorTokens.dark.accent}; } }
:root { --mf-ink: ${colorTokens.light.onSurface}; }
@media (prefers-color-scheme: dark) { :root { --mf-ink: ${colorTokens.dark.onSurface}; } }
html[data-theme="light"] { --mf-ink: ${colorTokens.light.onSurface}; }
html[data-theme="dark"] { --mf-ink: ${colorTokens.dark.onSurface}; }
.mf-loading { position: absolute; inset: 0; display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 12px; color: var(--mf-ink); font: 0.875rem/1.4 system-ui, sans-serif; opacity: 0; animation: mf-appear 240ms ease-out 1s forwards; }
.mf-loading svg { stroke: var(--mf-ink); }
.mf-loading :is(strong, span) { max-width: 300px; padding: 0 24px; text-align: center; text-wrap: balance; }
.mf-loading span { font-size: 1rem; }
.mf-loading strong { font-size: 1.25rem; line-height: 1.3; font-weight: 600; }
@keyframes mf-appear { to { opacity: 1; } }
.mf-plain { position: fixed; inset: 0; overflow: auto; color: var(--mf-ink); font: 1rem/1.5 system-ui, sans-serif; }
.mf-plain > div { max-width: 432px; margin: 0 auto; padding: 32px 24px; }
.mf-plain h1 { margin: 0; font-size: 1.75rem; line-height: 1.2; }
.mf-plain h2 { margin: 2rem 0 0; font-size: 1.125rem; }
.mf-plain :is(ul, ol) { padding-left: 1.25rem; }
.mf-plain li + li { margin-top: 0.5rem; }
.mf-plain a { color: inherit; }
html[data-theme="light"] { --mf-focus: ${colorTokens.light.accent}; }
html[data-theme="dark"] { --mf-focus: ${colorTokens.dark.accent}; }
:is(button, a, [role="button"], [role="link"], [role="tab"], [role="radio"], [role="checkbox"], [role="switch"], [role="menuitem"]):focus-visible { outline: 2px solid var(--mf-focus); outline-offset: 2px; }
[role="dialog"]:focus, [role="heading"]:focus { outline: none; }
@media (forced-colors: active) {
  :is(button, input, textarea, [role="button"], [role="dialog"], [role="radio"], [role="tab"], [role="switch"], [role="checkbox"]) { border: 1px solid ButtonBorder !important; }
  :is([aria-checked="true"], [aria-selected="true"]) { border: 3px solid Highlight !important; }
  :is(button, [role]):is([disabled], [aria-disabled="true"]) { border-color: GrayText !important; }
  [data-icon="line"], [data-icon="line"] * { stroke: ButtonText !important; }
}
body { margin: 0; overflow: hidden; background-color: ${webGround.light}; }
@media (prefers-color-scheme: dark) {
  body { background-color: ${webGround.dark}; }
}
html[data-theme="light"] body { background-color: ${webGround.light}; }
html[data-theme="dark"] body { background-color: ${webGround.dark}; }
`;

/**
 * Runs in <head> before the body is painted: the stored choice, or the system's scheme,
 * becomes <html data-theme>, the page's color-scheme and the theme-color. Same rules as
 * parseThemePreference and resolveScheme.
 */
export const themeBootScript = `(function () {
  var p = null;
  try { p = localStorage.getItem(${JSON.stringify(THEME_PREFERENCE_KEY)}); } catch (e) {}
  var s = (p === 'light' || p === 'dark') ? p
    : ((window.matchMedia && window.matchMedia('(prefers-color-scheme: dark)').matches) ? 'dark' : 'light');
  var d = document.documentElement;
  d.setAttribute('data-theme', s);
  d.style.colorScheme = s;
  var m = document.querySelector('meta[name="theme-color"]');
  if (m) m.setAttribute('content', s === 'dark' ? ${JSON.stringify(webGround.dark)} : ${JSON.stringify(webGround.light)});
})();`;

/** After hydration and on every change: the same marks as themeBootScript, plus the body colour (handoff F1). */
export function applyWebTheme(scheme: Scheme): void {
  if (typeof document === 'undefined') return;
  const root = document.documentElement;
  root.setAttribute('data-theme', scheme);
  root.style.colorScheme = scheme;
  document.body.style.backgroundColor = webGround[scheme];
  let meta = document.querySelector<HTMLMetaElement>('meta[name="theme-color"]');
  if (!meta) {
    meta = document.createElement('meta');
    meta.name = 'theme-color';
    document.head.appendChild(meta);
  }
  meta.content = webGround[scheme];
}

/** Dev server only in practice: adds webRootCss and webViewport when app/+html.tsx did not. */
export function ensureWebShell(): void {
  if (typeof document === 'undefined') return;
  if (!document.getElementById(webShellStyleId)) {
    const style = document.createElement('style');
    style.id = webShellStyleId;
    style.textContent = webRootCss;
    document.head.appendChild(style);
  }
  const viewport = document.querySelector<HTMLMetaElement>('meta[name="viewport"]');
  if (viewport && viewport.content !== webViewport) viewport.content = webViewport;
}

let followingKeyboard = false;

/**
 * Web, once (the root ThemeProvider): while an on-screen keyboard is up in a browser that
 * keeps the page's height (iOS Safari, see src/lib/webKeyboard.ts), <html> and <body> become
 * as tall as what the person sees above the keyboard and Safari's bars, and Safari's own
 * scroll of the page is undone. Every screen then lays out as Chrome on Android lays it out
 * by itself: a chat header stays at the top, the composer and a pinned Continue sit above
 * the keyboard, a list ends above it. Popups are fixed to the window, not the page: Popup
 * reads the same overlap (useWebKeyboardInset) and centres its card in what is left. When
 * the keyboard comes up, changes height, or focus moves to another field under it, the
 * focused field is scrolled into view inside its scroll view. A tap on a button under the
 * field (Send, Save) moves focus before its click: the page keeps its height until the
 * keyboard is down (stillEditing), so the button stays under the finger.
 *
 * Nothing changes with no keyboard, with a hardware keyboard, on Chrome for Android
 * (resizes-content), on desktop, and while the page is pinch-zoomed.
 */
export function followWebKeyboard(): void {
  if (followingKeyboard || typeof window === 'undefined' || !window.visualViewport) return;
  followingKeyboard = true;
  const viewport = window.visualViewport;
  const html = document.documentElement;
  let lastOverlap = 0;
  let lastField: Element | null = null;
  let frame = 0;
  const update = () => {
    const active = document.activeElement;
    const focus = isTextEntry(active as HTMLElement | null) ? 'text' : active && active !== document.body && active !== html ? 'control' : 'none';
    const fit = pageFit({
      editing: stillEditing(focus, lastOverlap > 0),
      layoutHeight: html.clientHeight,
      viewportHeight: viewport.height,
      scale: viewport.scale,
      scrollX: window.scrollX,
      scrollY: window.scrollY,
    });
    if (html.style.height !== fit.height) {
      html.style.height = fit.height;
      document.body.style.height = fit.height;
    }
    if (fit.scrollToTop) window.scrollTo(0, 0);
    publishWebKeyboard(fit.overlap);
    if (fit.overlap > 0 && (fit.overlap !== lastOverlap || active !== lastField) && active instanceof HTMLElement) {
      // Next frame: the new height is laid out (and a popup's padding, a form's scroll to its end).
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(() => {
        if (document.activeElement === active) active.scrollIntoView({ block: 'nearest' });
      });
    }
    lastOverlap = fit.overlap;
    lastField = fit.overlap > 0 ? active : null;
  };
  viewport.addEventListener('resize', update);
  viewport.addEventListener('scroll', update);
  window.addEventListener('scroll', update);
  document.addEventListener('focusin', update);
  // Focus that moves from one field to the next passes through the body: look once it landed.
  document.addEventListener('focusout', () => setTimeout(update, 0));
}
