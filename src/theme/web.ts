// CSS for the web root (app/+html.tsx). Paints the ground before React runs, in both
// schemes, so static HTML never flashes the wrong colour.
import { themes } from './theme';

export const webRootCss = `
html, body, #root { height: 100%; }
[role="dialog"]:focus { outline: none; }
body { margin: 0; overflow: hidden; background-color: ${themes.light.colors.surface}; }
@media (prefers-color-scheme: dark) {
  body { background-color: ${themes.dark.colors.surface}; }
}
`;
