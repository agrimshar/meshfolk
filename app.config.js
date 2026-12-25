// Dynamic layer over app.json. Four jobs, each for one kind of build; everything else is app.json.
//
// 1. A development server runs the web app without server rendering.
//    app.json sets web.output "static" (each route is rendered to HTML at build time, which is
//    what the web build ships). In development that makes Metro server-render every page request
//    and re-evaluate the whole server bundle after every file change; with several people
//    rebuilding and taking screenshots at once the dev server ran out of memory every few
//    minutes. `npm run web` sets MESHFOLK_WEB_OUTPUT=single: one client-rendered page instead.
//    Never set it for an export that people get (tests/e2e/run.mjs sets it for its test build).
// 2. The shipped web build (`npm run export:web` sets MESHFOLK_WEB_BUILD=1).
//    - apiRoutes: the pages stay static files, and the export adds the route table that the
//      hosting answers from (dist/server). Without it a full page load of /c/<token>, /chat/<id>
//      or /network matches no file and gets the not-found page with status 404.
//    - asyncRoutes off: one bundle holds every screen. Split by route (the default on the web), a
//      screen opened for the first time offline, or from a tab older than the last deploy, asks for a
//      file it cannot get, and the whole app gives way to an error page.
//    - The headers of scripts/web-headers.js, with the Supabase address of this build. The dev
//      server keeps app.json's one header, since hot reload needs what the policy forbids.
//    Not for native builds: they would carry a server they never use.
// 3. A store build opens the links of its own web address.
//    app.json names the hosted address; EXPO_PUBLIC_WEB_URL (what the QR codes hold) wins over
//    it, so the two never differ. A plain http address (a local server) changes nothing.
// 4. An Android build that can receive notifications.
//    They come through Firebase, which wants its file inside the build: GOOGLE_SERVICES_JSON, a file
//    variable of the EAS project, holds the path to it. Without it no notification can arrive, so
//    that build has none of the app's questions and switches about them (src/features/push/engine.ts).
const { webHeaders } = require('./scripts/web-headers');

const setPluginOptions = (plugins, name, options) =>
  plugins.map((plugin) => {
    const [id, current] = Array.isArray(plugin) ? plugin : [plugin];
    return id === name ? [id, { ...current, ...options }] : plugin;
  });

/** The host of an https address, or null. */
const httpsHost = (address) => {
  try {
    const { protocol, host } = new URL(address);
    return protocol === 'https:' ? host : null;
  } catch {
    return null;
  }
};

module.exports = ({ config }) => {
  const env = process.env;
  let next = config;

  const output = env.MESHFOLK_WEB_OUTPUT;
  if (output === 'single' || output === 'static') {
    next = { ...next, web: { ...next.web, output } };
  }

  if (env.MESHFOLK_WEB_BUILD === '1') {
    const headers = webHeaders({ supabaseUrl: env.EXPO_PUBLIC_SUPABASE_URL });
    next = { ...next, plugins: setPluginOptions(next.plugins, 'expo-router', { apiRoutes: true, asyncRoutes: false, headers }) };
  }

  const host = httpsHost(env.EXPO_PUBLIC_WEB_URL);
  if (host) {
    next = {
      ...next,
      ios: { ...next.ios, associatedDomains: next.ios.associatedDomains.map((d) => d.replace(/^applinks:.+$/, `applinks:${host}`)) },
      android: {
        ...next.android,
        intentFilters: next.android.intentFilters.map((filter) => ({ ...filter, data: filter.data.map((d) => ({ ...d, host })) })),
      },
    };
  }

  if (env.GOOGLE_SERVICES_JSON) {
    next = { ...next, android: { ...next.android, googleServicesFile: env.GOOGLE_SERVICES_JSON } };
  }
  return next;
};
