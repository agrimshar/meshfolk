import { useSegments } from 'expo-router';

import { MeshfolkMark } from '@/components';
import { linkCopy } from '@/features/meet/linkModel';
import { routePattern } from '@/lib/report';

/**
 * Stands in for the app while the gate waits (app/_layout.tsx): for the bundle, the fonts and the
 * session. It is part of every exported page, so on a slow line it is there long before any
 * JavaScript is. A start of less than a second shows nothing: `.mf-loading` in src/theme/web.ts
 * lets it appear after that, in the ink of the scheme.
 *
 * On the page of a scanned code it says what was scanned: that page is the first thing many people
 * see of Meshfolk, often on a weak line, and "Loading" tells them nothing.
 */
export function LoadingSign() {
  const scanned = routePattern(useSegments()) === '/c/[token]';
  return (
    <div className="mf-loading" role="status">
      <MeshfolkMark size={48} color="onSurface" strokeWidth={1.2} />
      {scanned ? (
        <>
          <strong>{linkCopy.join.title}</strong>
          <span>{linkCopy.opening}</span>
        </>
      ) : (
        'Loading'
      )}
    </div>
  );
}
