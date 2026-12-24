// Serves an exported web build the way Expo hosting does: a file of dist/client when the address
// names one, else what expo-server answers from dist/server (the route table, the page, its
// status and the headers of the export). expo-server is the same code that runs on the hosting;
// only the outer shell (Node's http here, a worker there) differs. Nothing is rewritten here, so an
// address that has no page gets the not-found page with status 404, as it would there.
import { createReadStream, existsSync, statSync } from 'node:fs';
import { createServer } from 'node:http';
import path from 'node:path';

import { createRequestHandler } from '../../../node_modules/expo-server/build/mjs/vendor/http.mjs';

const TYPES = {
  '.js': 'application/javascript; charset=utf-8',
  '.json': 'application/json',
  '.webmanifest': 'application/manifest+json',
  '.css': 'text/css; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.ico': 'image/x-icon',
  '.ttf': 'font/ttf',
  '.wasm': 'application/wasm',
  '.wav': 'audio/wav',
  '.mp3': 'audio/mpeg',
};

/** @returns {Promise<{ base: string, stop: () => Promise<void> }>} */
export async function startHosting({ dir, port = 0 }) {
  const client = path.resolve(dir, 'client');
  const build = path.resolve(dir, 'server');
  if (!existsSync(path.join(build, '_expo/routes.json'))) throw new Error(`${dir} is not an export of \`npm run export:web\``);
  const handle = createRequestHandler({ build });

  const server = createServer((req, res) => {
    const { pathname } = new URL(req.url, 'http://localhost');
    let file = null;
    try {
      file = path.join(client, decodeURIComponent(pathname));
    } catch {
      // A broken escape is no file.
    }
    if (file?.startsWith(client + path.sep) && existsSync(file) && statSync(file).isFile()) {
      // Apple's file has no extension; the hosting sends it as the JSON it is.
      const type = TYPES[path.extname(file)] ?? (file.endsWith('apple-app-site-association') ? 'application/json' : 'application/octet-stream');
      res.writeHead(200, { 'content-type': type });
      createReadStream(file).pipe(res);
      return;
    }
    void handle(req, res, (error) => {
      res.statusCode = 500;
      res.end(String(error ?? 'no answer'));
    });
  });
  await new Promise((resolve) => server.listen(port, '127.0.0.1', resolve));
  return {
    base: `http://localhost:${server.address().port}`,
    stop: () => new Promise((resolve) => server.close(resolve)),
  };
}
