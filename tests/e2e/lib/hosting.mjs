// Serves an exported web build the way Expo hosting does: a file of dist/client when the address
// names one, else what expo-server answers from dist/server (the route table, the page, its
// status and the headers of the export). expo-server is the same code that runs on the hosting;
// only the outer shell (Node's http here, a worker there) differs. Nothing is rewritten here, so an
// address that has no page gets the not-found page with status 404, as it would there.
import { createHash } from 'node:crypto';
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

/** Answers with the file of `client` that the address names, if there is one. */
function sendFile(client, pathname, res) {
  let file = null;
  try {
    file = path.join(client, decodeURIComponent(pathname));
  } catch {
    // A broken escape is no file.
  }
  if (!file?.startsWith(client + path.sep) || !existsSync(file) || !statSync(file).isFile()) return false;
  // Apple's file has no extension; the hosting sends it as the JSON it is.
  const type = TYPES[path.extname(file)] ?? (file.endsWith('apple-app-site-association') ? 'application/json' : 'application/octet-stream');
  res.writeHead(200, { 'content-type': type });
  createReadStream(file).pipe(res);
  return true;
}

async function listen(answer, port, upgrade) {
  const server = createServer(answer);
  // All of them, for the end: closeAllConnections() leaves out the ones that became a websocket.
  const open = new Set();
  server.on('connection', (socket) => (open.add(socket), socket.once('close', () => open.delete(socket))));
  if (upgrade) server.on('upgrade', upgrade);
  await new Promise((resolve, reject) => {
    server.once('error', reject);
    server.listen(port, '127.0.0.1', resolve);
  });
  return {
    base: `http://localhost:${server.address().port}`,
    stop: () => new Promise((resolve) => (server.close(resolve), open.forEach((socket) => socket.destroy()))),
  };
}

/** A development build looks for its dev server (hot reload). It gets a line on which nothing is ever said. */
function silentLine(req, socket) {
  const accept = createHash('sha1').update(`${req.headers['sec-websocket-key']}258EAFA5-E914-47DA-95CA-C5AB0DC85B11`).digest('base64');
  socket.on('error', () => {});
  socket.write(`HTTP/1.1 101 Switching Protocols\r\nUpgrade: websocket\r\nConnection: Upgrade\r\nSec-WebSocket-Accept: ${accept}\r\n\r\n`);
  socket.resume();
}

/**
 * Serves a development build in one file (run.mjs makes it): one page for every address, as the dev server
 * does, but nothing is built again while a script runs.
 * @returns {Promise<{ base: string, stop: () => Promise<void> }>}
 */
export async function startDevBuild({ dir, port = 0 }) {
  const client = path.resolve(dir);
  const page = path.join(client, 'index.html');
  if (!existsSync(page)) throw new Error(`${dir} holds no web build`);
  return listen((req, res) => {
    if (sendFile(client, new URL(req.url, 'http://localhost').pathname, res)) return;
    res.writeHead(200, { 'content-type': 'text/html; charset=utf-8' });
    createReadStream(page).pipe(res);
  }, port, silentLine);
}

/** @returns {Promise<{ base: string, stop: () => Promise<void> }>} */
export async function startHosting({ dir, port = 0 }) {
  const client = path.resolve(dir, 'client');
  const build = path.resolve(dir, 'server');
  if (!existsSync(path.join(build, '_expo/routes.json'))) throw new Error(`${dir} is not an export of \`npm run export:web\``);
  const handle = createRequestHandler({ build });

  return listen((req, res) => {
    if (sendFile(client, new URL(req.url, 'http://localhost').pathname, res)) return;
    void handle(req, res, (error) => {
      res.statusCode = 500;
      res.end(String(error ?? 'no answer'));
    });
  }, port);
}
