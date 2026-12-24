// The HTTP headers of the shipped web build, read by app.config.js (CommonJS, no packages: Expo
// loads it in plain Node). src/shell/webHeaders.test.ts holds the rules; tests/e2e/web-build.mjs
// opens every main screen under them.
//
// Two inline scripts run in the exported pages, and the policy allows exactly these two by their
// hash, so no other inline script runs. When one changes, the unit test or
// scripts/check-web-export.mjs fails and prints the new hash.

const inlineScripts = {
  /** themeBootScript in src/theme/web.ts: the right ground before the first paint. */
  themeBoot: 'sha256-v1wyY5x8egYZlnGvEuzD/jnmrpB8rmL+lTkd9LBvlTQ=',
  /** Expo Router's own line in every exported page: globalThis.__EXPO_ROUTER_HYDRATE__=true; */
  hydrate: 'sha256-67fhrP0+BkBqmgGGXTtgiVO/9EQs3QruYNU/7fnRkI8=',
};

/** The Supabase origin and its websocket twin, for connect-src. [] without a usable URL. */
function supabaseSources(supabaseUrl) {
  if (!supabaseUrl) return [];
  const { protocol, host } = new URL(supabaseUrl);
  return [`${protocol}//${host}`, `${protocol === 'https:' ? 'wss:' : 'ws:'}//${host}`];
}

/** @param {{ supabaseUrl?: string }} options */
function contentSecurityPolicy({ supabaseUrl } = {}) {
  const policy = {
    'default-src': ["'none'"],
    // wasm-unsafe-eval lets WebAssembly run, not JavaScript from text: the decoder of Scan needs it in
    // browsers that cannot read a QR code themselves (src/features/meet/webBarcodeDetector.ts).
    'script-src': ["'self'", "'wasm-unsafe-eval'", ...Object.values(inlineScripts).map((hash) => `'${hash}'`)],
    // React Native for Web writes its rules into a <style> while the app runs, and each element's
    // own style: a hash cannot name them.
    'style-src': ["'self'", "'unsafe-inline'"],
    'img-src': ["'self'", 'data:', 'blob:'],
    'font-src': ["'self'"],
    // The connect sound, and the camera's own picture.
    'media-src': ["'self'", 'blob:'],
    'connect-src': ["'self'", ...supabaseSources(supabaseUrl)],
    'manifest-src': ["'self'"],
    'object-src': ["'none'"],
    'base-uri': ["'none'"],
    'form-action': ["'self'"],
    'frame-ancestors': ["'none'"],
  };
  return Object.entries(policy)
    .map(([name, sources]) => `${name} ${sources.join(' ')}`)
    .join('; ');
}

/** @param {{ supabaseUrl?: string }} options */
function webHeaders(options) {
  return {
    'Content-Security-Policy': contentSecurityPolicy(options),
    // A code is part of its address (/c/<token>): no other site, and no request, may read it.
    'Referrer-Policy': 'no-referrer',
    'X-Content-Type-Options': 'nosniff',
    // Scan and voice input; nothing else the browser could ask for.
    'Permissions-Policy':
      'camera=(self), microphone=(self), geolocation=(), payment=(), usb=(), serial=(), hid=(), midi=(), display-capture=()',
  };
}

module.exports = { inlineScripts, contentSecurityPolicy, webHeaders };
