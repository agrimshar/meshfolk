import { readdirSync, readFileSync } from 'node:fs';
import path from 'node:path';

import { describe, expect, it } from 'vitest';

import { APP_NAME, pageMeta, pageMetadata, pageTitle } from './pageMeta';

const app = path.resolve(__dirname, '../../app');

/** app/(tabs)/inbox/index.tsx -> /inbox, as routePattern() names it. */
function patternOf(file: string): string {
  const parts = file.replace(/\.tsx$/, '').split(path.sep).filter((part) => !/^\(.*\)$/.test(part));
  if (parts.at(-1) === 'index') parts.pop();
  return `/${parts.join('/')}`;
}

const screens = readdirSync(app, { recursive: true, encoding: 'utf8' }).filter(
  (file) => file.endsWith('.tsx') && !/(^|[\\/])(_layout|\+html|\+not-found)\.tsx$/.test(file),
);

describe('page titles', () => {
  // app/+not-found.tsx has its title from PageTitle.web.tsx: the exporter does not run generateMetadata for it.
  // A new route: add its line to pageMeta.ts, and to the route file
  // `export const generateMetadata = () => pageMetadata('<its path>');`.
  it.each(screens)('app/%s has its own title', (file) => {
    const pattern = patternOf(file);
    expect(pageMeta[pattern], `${pattern} has no line in src/shell/pageMeta.ts`).toBeDefined();
    expect(readFileSync(path.join(app, file), 'utf8')).toContain(`export const generateMetadata = () => pageMetadata('${pattern}');`);
  });

  it('are different for every page', () => {
    const titles = Object.keys(pageMeta).map(pageTitle);
    expect(new Set(titles).size).toBe(titles.length);
  });

  it('end with the name of the app, which stands alone for the start page and an unknown one', () => {
    expect(pageTitle('/inbox')).toBe('Inbox | meshfolk');
    expect(pageTitle('/')).toBe(APP_NAME);
    expect(pageTitle('/nowhere')).toBe(APP_NAME);
  });

  it('keep every page that needs an account, and a code link, out of search engines', () => {
    expect(pageMetadata('/chat/[id]').robots).toEqual({ index: false });
    expect(pageMetadata('/c/[token]').robots).toEqual({ index: false });
    expect(pageMetadata('/help/delete-account').robots).toBeUndefined();
  });
});
