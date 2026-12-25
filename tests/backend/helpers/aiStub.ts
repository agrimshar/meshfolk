// A fake OpenRouter, and a second edge runtime that runs the real `ai` function against it.
// Shared by tests/backend/ai.test.ts (vitest) and tests/e2e/ai-on.mjs (plain Node, which runs
// this file as is: keep to erasable TypeScript, no enums or parameter properties).
//
// The fake listens in the caller's process and records every request the function makes: on
// 127.0.0.1 with Docker Desktop, and on the Docker bridge's own address on Linux, where a
// container cannot reach the host's loopback. The runtime is a container of the caller's own on the meshfolk Docker network, with
// OPENROUTER_BASE_URL pointed at the fake through host.docker.internal. It never touches the
// stack's own containers: the stack's edge runtime is only read, for its image tag.
import { execFileSync, spawnSync } from 'node:child_process';
import http from 'node:http';
import net, { type AddressInfo } from 'node:net';

/** The stack's own edge runtime. Read only (its image and its logs). */
export const STACK_RUNTIME = 'supabase_edge_runtime_meshfolk';
const STACK_NETWORK = 'supabase_network_meshfolk';
const FALLBACK_IMAGE = 'public.ecr.aws/supabase/edge-runtime:v1.79.1';

/**
 * The address the fake listens on. Docker Desktop forwards host.docker.internal to the host's
 * loopback. On Linux that name is the bridge gateway (see --add-host below), so listen there:
 * containers reach it, and other machines do not, as they would on 0.0.0.0.
 */
export function listenAddress(): string {
  if (process.platform !== 'linux') return '127.0.0.1';
  const out = spawnSync(
    'docker',
    ['network', 'inspect', 'bridge', '-f', '{{(index .IPAM.Config 0).Gateway}}'],
    { encoding: 'utf8' },
  );
  return out.status === 0 && out.stdout.trim() ? out.stdout.trim() : '127.0.0.1';
}

/**
 * A port of this computer that nothing uses now, for a container's front door. A fixed one collides:
 * with another script, or with any connection that the system gave the same number.
 */
export async function freePort(): Promise<number> {
  const probe = net.createServer();
  await new Promise<void>((resolve, reject) => probe.once('error', reject).listen(0, '127.0.0.1', resolve));
  const { port } = probe.address() as AddressInfo;
  await new Promise((resolve) => probe.close(resolve));
  return port;
}

/** One request the `ai` function sent to "OpenRouter". */
export interface ModelCall {
  /** The Authorization header the function sent (the OpenRouter key, never the caller's token). */
  authorization: string | undefined;
  model: string;
  messages: { role: string; content: string }[];
  /** The whole request body as received, to search for what must never be in it. */
  raw: string;
  at: number;
}

/**
 * The fake's answer to one call: the assistant message content (a string), null to never
 * answer (the function's 4 s timeout), or a raw HTTP reply.
 */
export type FakeReply = string | null | { status: number; body: string };

export interface FakeOpenRouter {
  port: number;
  calls: ModelCall[];
  close: () => Promise<void>;
}

export async function startFakeOpenRouter(
  reply: (call: ModelCall) => FakeReply | Promise<FakeReply>,
): Promise<FakeOpenRouter> {
  const calls: ModelCall[] = [];
  const server = http.createServer((req, res) => {
    let raw = '';
    req.on('data', (chunk) => {
      raw += chunk;
    });
    req.on('end', async () => {
      let out: FakeReply;
      try {
        const body = JSON.parse(raw) as { model: string; messages: ModelCall['messages'] };
        const call: ModelCall = { authorization: req.headers.authorization, model: body.model, messages: body.messages, raw, at: Date.now() };
        calls.push(call);
        out = await reply(call);
      } catch (e) {
        out = { status: 500, body: String(e) };
      }
      if (out === null) return; // never answers
      if (typeof out === 'string') {
        res.setHeader('content-type', 'application/json');
        res.end(JSON.stringify({ choices: [{ message: { role: 'assistant', content: out } }] }));
        return;
      }
      res.statusCode = out.status;
      res.end(out.body);
    });
  });
  await new Promise<void>((resolve) => server.listen(0, listenAddress(), resolve));
  return {
    port: (server.address() as AddressInfo).port,
    calls,
    close: async () => {
      server.closeAllConnections();
      await new Promise((resolve) => server.close(resolve));
    },
  };
}

export interface AiRuntime {
  /** The function's URL (POST here instead of /functions/v1/ai). */
  url: string;
  /** Everything the container wrote, stdout and stderr. */
  logs: () => string;
  /** Remove the container. Safe to call more than once. */
  stop: () => void;
}

/** A container's output, stdout and stderr. '' when it does not exist. */
export function containerLogs(name: string): string {
  const out = spawnSync('docker', ['logs', name], { encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 });
  return `${out.stdout ?? ''}${out.stderr ?? ''}`;
}

export function removeContainer(name: string): void {
  spawnSync('docker', ['rm', '-f', name], { stdio: 'ignore' });
}

export function stackImage(): string {
  const out = spawnSync('docker', ['inspect', '-f', '{{.Config.Image}}', STACK_RUNTIME], { encoding: 'utf8' });
  return out.status === 0 && out.stdout.trim() ? out.stdout.trim() : FALLBACK_IMAGE;
}

/**
 * Start (or restart) container `name`: the stack's edge runtime image serving only
 * supabase/functions/ai on a free port of 127.0.0.1, talking to the stack through Kong and to the fake
 * on `fakePort`. Resolves once it answers a preflight.
 */
export async function startAiRuntime(o: {
  name: string;
  fakePort: number;
  functionsDir: string;
  anonKey: string;
  serviceRoleKey: string;
  model: string;
}): Promise<AiRuntime> {
  const port = await freePort();
  const url = `http://127.0.0.1:${port}/`;
  removeContainer(o.name);
  execFileSync('docker', [
    'run', '-d', '--name', o.name,
    '--network', STACK_NETWORK,
    // Built in with Docker Desktop; on Linux the name exists only when it is asked for.
    '--add-host', 'host.docker.internal:host-gateway',
    '-v', `${o.functionsDir}:/home/deno/functions:ro`,
    '-p', `127.0.0.1:${port}:9000`,
    '-e', 'SUPABASE_URL=http://kong:8000',
    '-e', `SUPABASE_ANON_KEY=${o.anonKey}`,
    '-e', `SUPABASE_SERVICE_ROLE_KEY=${o.serviceRoleKey}`,
    '-e', 'OPENROUTER_API_KEY=stub-key',
    '-e', `OPENROUTER_MODEL=${o.model}`,
    '-e', `OPENROUTER_BASE_URL=http://host.docker.internal:${o.fakePort}/api/v1`,
    '--entrypoint', 'edge-runtime',
    stackImage(),
    'start', '--main-service=/home/deno/functions/ai', '--port=9000',
  ], { stdio: 'ignore' });

  const deadline = Date.now() + 60_000;
  for (;;) {
    try {
      if ((await fetch(url, { method: 'OPTIONS' })).status === 204) break;
    } catch {
      // not up yet
    }
    if (Date.now() > deadline) {
      const logs = containerLogs(o.name);
      removeContainer(o.name);
      throw new Error(`${o.name} did not start:\n${logs}`);
    }
    await new Promise((r) => setTimeout(r, 250));
  }
  return { url, logs: () => containerLogs(o.name), stop: () => removeContainer(o.name) };
}
