import { ScrollViewStyleReset, useServerDocumentContext } from 'expo-router/html';
import type { PropsWithChildren } from 'react';

import { themeBootScript, webGround, webRootCss, webShellStyleId, webViewport } from '@/theme';

/**
 * Web only: the HTML shell of every statically rendered page. Runs in Node during
 * export, never in the browser, so no browser APIs and no navigation hooks here.
 */
export default function Root({ children }: PropsWithChildren) {
  const { htmlAttributes, bodyAttributes, headNodes, bodyNodes } = useServerDocumentContext();
  return (
    <html lang="en" {...htmlAttributes}>
      <head>
        <meta charSet="utf-8" />
        <meta httpEquiv="X-UA-Compatible" content="IE=edge" />
        {/* interactive-widget: a phone browser's keyboard shrinks the page, so the chat composer stays above it. */}
        <meta name="viewport" content={webViewport} />
        <meta name="color-scheme" content="light dark" />
        {/* The browser bar colour. The boot script below and applyWebTheme set it to the scheme's ground. */}
        <meta name="theme-color" content={webGround.light} />
        {/* Before any style or bundle: the Appearance choice (meshfolk.theme) marks <html data-theme>, so the first paint has the right ground. */}
        <script dangerouslySetInnerHTML={{ __html: themeBootScript }} />
        <ScrollViewStyleReset />
        <style id={webShellStyleId} dangerouslySetInnerHTML={{ __html: webRootCss }} />
        {headNodes}
      </head>
      <body {...bodyAttributes}>
        {children}
        {bodyNodes}
      </body>
    </html>
  );
}
