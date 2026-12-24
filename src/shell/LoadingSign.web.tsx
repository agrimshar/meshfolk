import { MeshfolkMark } from '@/components';

/**
 * Stands in for the app while the gate waits (app/_layout.tsx): for the bundle, the fonts and the
 * session. It is part of every exported page, so on a slow line it is there long before any
 * JavaScript is. A start of less than a second shows nothing: `.mf-loading` in src/theme/web.ts
 * lets it appear after that, in the ink of the scheme.
 */
export function LoadingSign() {
  return (
    <div className="mf-loading" role="status">
      <MeshfolkMark size={48} color="onSurface" strokeWidth={1.2} />
      Loading
    </div>
  );
}
