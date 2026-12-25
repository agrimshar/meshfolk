// A fake Expo push service, and an edge runtime that runs the real `push` function against it.
// The pattern of aiStub.ts: the fake listens in the test process and records every request; the
// runtime is a container of the test's own on the meshfolk Docker network. The stack's own
// containers are never touched.
import { execFileSync } from 'node:child_process';
import http from 'node:http';
import type { AddressInfo } from 'node:net';
import { containerLogs, freePort, listenAddress, removeContainer, stackImage } from './aiStub.ts';

export interface ExpoMessage {
  to: string;
  body: string;
  data: { kind: string; path: string };
  [key: string]: unknown;
}

export interface ExpoCall {
  path: 'send' | 'getReceipts';
  authorization: string | undefined;
  /** send: the messages. getReceipts: none. */
  messages: ExpoMessage[];
  /** The whole request body as received, to search for what must never be in it. */
  raw: string;
}

/** A whole answer in place of the usual one. null: never answers. */
export type ExpoReply = { status: number; body?: unknown; headers?: Record<string, string> } | null;

export interface FakeExpo {
  port: number;
  calls: ExpoCall[];
  /** Every message that got a ticket or an error ticket, in order. */
  accepted: ExpoMessage[];
  /** Phones that answer DeviceNotRegistered in their ticket. */
  gone: Set<string>;
  /** Receipts by ticket. A ticket's id is "ticket-<n>-<token>". */
  receipts: Map<string, unknown>;
  /** Set to take over `send` for some calls (undefined: the usual answer). */
  onSend: ((call: ExpoCall) => ExpoReply | undefined) | undefined;
  close: () => Promise<void>;
}

export async function startFakeExpo(): Promise<FakeExpo> {
  let tickets = 0;
  const fake: Omit<FakeExpo, 'port' | 'close'> = {
    calls: [], accepted: [], gone: new Set(), receipts: new Map(), onSend: undefined,
  };

  function answer(call: ExpoCall): ExpoReply {
    if (call.path === 'getReceipts') {
      const { ids } = JSON.parse(call.raw) as { ids: string[] };
      return { status: 200, body: { data: Object.fromEntries(ids.filter((id) => fake.receipts.has(id)).map((id) => [id, fake.receipts.get(id)])) } };
    }
    const own = fake.onSend?.(call);
    if (own !== undefined) return own;
    if (call.messages.length > 100) return { status: 400, body: { errors: [{ code: 'PUSH_TOO_MANY_NOTIFICATIONS' }] } };
    fake.accepted.push(...call.messages);
    return {
      status: 200,
      body: {
        data: call.messages.map(({ to }) => {
          if (fake.gone.has(to)) {
            return { status: 'error', message: `"${to}" is not a registered push notification recipient`, details: { error: 'DeviceNotRegistered' } };
          }
          tickets += 1;
          return { status: 'ok', id: `ticket-${tickets}-${to}` };
        }),
      },
    };
  }

  const server = http.createServer((req, res) => {
    let raw = '';
    req.on('data', (chunk) => { raw += chunk; });
    req.on('end', () => {
      const path = req.url === '/api/v2/push/getReceipts' ? 'getReceipts' : 'send';
      const call: ExpoCall = {
        path,
        authorization: req.headers.authorization,
        messages: path === 'send' ? (JSON.parse(raw) as ExpoMessage[]) : [],
        raw,
      };
      fake.calls.push(call);
      const reply = answer(call);
      if (reply === null) return;
      res.writeHead(reply.status, { 'content-type': 'application/json', ...reply.headers });
      res.end(reply.body === undefined ? '' : JSON.stringify(reply.body));
    });
  });
  await new Promise<void>((resolve) => server.listen(0, listenAddress(), resolve));

  return Object.assign(fake, {
    port: (server.address() as AddressInfo).port,
    close: async () => {
      server.closeAllConnections();
      await new Promise((resolve) => server.close(resolve));
    },
  });
}

export interface PushRuntime {
  /** The function's address from this machine. */
  url: string;
  /** The same from another container on the stack's network (the database). */
  innerUrl: string;
  logs: () => string;
  stop: () => void;
}

/** Start container `name`: the stack's edge runtime serving only `push` on a free port of 127.0.0.1. */
export async function startPushRuntime(o: {
  name: string;
  fakePort: number;
  functionsDir: string;
  serviceRoleKey: string;
  secret: string;
  accessToken: string;
}): Promise<PushRuntime> {
  const port = await freePort();
  const url = `http://127.0.0.1:${port}/`;
  removeContainer(o.name);
  execFileSync('docker', [
    'run', '-d', '--name', o.name,
    '--network', 'supabase_network_meshfolk',
    '--add-host', 'host.docker.internal:host-gateway',
    '-v', `${o.functionsDir}:/home/deno/functions:ro`,
    '-p', `127.0.0.1:${port}:9000`,
    '-e', 'SUPABASE_URL=http://kong:8000',
    '-e', `SUPABASE_SERVICE_ROLE_KEY=${o.serviceRoleKey}`,
    '-e', `PUSH_SECRET=${o.secret}`,
    '-e', `EXPO_ACCESS_TOKEN=${o.accessToken}`,
    '-e', `EXPO_PUSH_BASE_URL=http://host.docker.internal:${o.fakePort}/api/v2/push`,
    '--entrypoint', 'edge-runtime',
    stackImage(),
    'start', '--main-service=/home/deno/functions/push', '--port=9000',
  ], { stdio: 'ignore' });

  const deadline = Date.now() + 60_000;
  while (!(await fetch(url).then((r) => r.status === 405, () => false))) {
    if (Date.now() > deadline) {
      const logs = containerLogs(o.name);
      removeContainer(o.name);
      throw new Error(`${o.name} did not start:\n${logs}`);
    }
    await new Promise((r) => setTimeout(r, 250));
  }
  return { url, innerUrl: `http://${o.name}:9000/`, logs: () => containerLogs(o.name), stop: () => removeContainer(o.name) };
}
