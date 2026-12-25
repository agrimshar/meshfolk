// Which browsers a script runs in.
//
// Chromium always; WebKit (the engine of Safari, where a code link opens on an iPhone) wherever it is
// installed. On a computer without it, or with too few system libraries for it, its parts are left
// out and the script says so. Asked for by name (--engines=chromium,webkit or E2E_ENGINES, as the
// nightly run does) a missing browser is an error, so that nobody takes a short run for a whole one.
//
//   npx --prefix tests/e2e playwright install webkit     (Linux: add --with-deps)
import { chromium, webkit } from 'playwright';

const TYPES = { chromium, webkit };

/** @returns {Promise<string[]>} of 'chromium' and 'webkit', in that order. `leftOut` hears what is not run. */
export async function pickEngines(args = {}, leftOut = (line) => console.log(`SKIP  ${line}`)) {
  const asked = args.engines ?? process.env.E2E_ENGINES;
  const names = String(asked ?? 'chromium,webkit').split(',').map((name) => name.trim());
  for (const name of names) if (!TYPES[name]) throw new Error(`no browser named ${name}`);
  if (!names.includes('webkit')) {
    leftOut('WebKit: not asked for, its parts are left out');
    return names;
  }
  const problem = await webkit.launch().then((browser) => browser.close(), (error) => error);
  if (!problem) return names;
  if (asked) throw new Error(`WebKit was asked for and does not start: ${String(problem.message).split('\n')[0]}`);
  leftOut('WebKit does not start on this computer, its parts are left out');
  return names.filter((name) => name !== 'webkit');
}

/** Starts a browser by its name. */
export const launch = (name, options) => TYPES[name].launch(options);

/**
 * Hears of every error that nothing caught. A page that is left while a request is under way makes
 * WebKit report that request as refused by "access control checks": that is no error of the app.
 */
export function onPageError(page, hear) {
  page.on('pageerror', (e) => /due to access control checks\.?$/.test(e.message) || hear(e.message));
}
