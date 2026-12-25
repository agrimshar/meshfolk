// "Continue with Google / Apple" on the local stack, end to end through GoTrue's own code.
//
// The stack has no providers switched on, so this starts a second GoTrue of the caller's own: the
// stack's image and settings, the same database, Google and Apple enabled. It reaches the two
// providers through HTTPS_PROXY, which is this process: the proxy answers for accounts.google.com
// and appleid.apple.com with a certificate made for the run (openssl) and keys of its own, and
// refuses every other host. Nothing leaves the machine, and the stack's containers are only read.
//
//   const auth = await startOAuthStub({ name });
//   const session = await auth.signIn('google', { email, sub, emailVerified: true });
//   const session = await auth.signInWithRedirect({ email, sub });   Google as the app does it (PKCE)
//   auth.stop();
//
// `settings` overrides GoTrue's environment: { GOTRUE_MAILER_AUTOCONFIRM: 'false' } turns e-mail
// confirmations on, as the hosted project will have them after its test phase.
//
// A session's access token works on the stack's API like any other.
import { execFileSync, spawnSync } from 'node:child_process';
import { createHash, generateKeyPairSync, randomBytes, sign } from 'node:crypto';
import { chmodSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import http from 'node:http';
import type { AddressInfo, Socket } from 'node:net';
import os from 'node:os';
import path from 'node:path';
import tls from 'node:tls';
import { containerLogs, freePort, listenAddress, removeContainer } from './aiStub.ts';

const STACK_AUTH = 'supabase_auth_meshfolk';
const STACK_NETWORK = 'supabase_network_meshfolk';
const REDIRECT = 'http://localhost:8081';

export type Provider = 'google' | 'apple';
const HOSTS: Record<Provider, string> = { google: 'accounts.google.com', apple: 'appleid.apple.com' };

export interface ProviderPerson {
  email: string;
  /** The provider's own id for the person. */
  sub: string;
  /** What the provider says about the address. Default true. */
  emailVerified?: boolean;
  /** Google sends a name in the token, Apple does not. */
  name?: string;
}

export interface StubSession {
  accessToken: string;
  refreshToken: string;
  userId: string;
}

export interface OAuthStub {
  /** The second GoTrue, without /auth/v1. */
  url: string;
  /** With an ID token, as the app does for Apple. */
  signIn: (provider: Provider, person: ProviderPerson) => Promise<StubSession>;
  /** Google through the browser redirect and PKCE, as the app does it. */
  signInWithRedirect: (person: ProviderPerson) => Promise<StubSession>;
  logs: () => string;
  stop: () => void;
}

const b64 = (value: string | Buffer) => Buffer.from(value).toString('base64url');

export async function startOAuthStub(o: {
  name: string;
  settings?: Record<string, string>;
}): Promise<OAuthStub> {
  // The two providers -----------------------------------------------------------------------
  const { publicKey, privateKey } = generateKeyPairSync('rsa', { modulusLength: 2048 });
  const jwk = { ...publicKey.export({ format: 'jwk' }), kid: 'stub', use: 'sig', alg: 'RS256' };

  function idToken(provider: Provider, person: ProviderPerson): string {
    const now = Math.floor(Date.now() / 1000);
    const claims = {
      iss: `https://${HOSTS[provider]}`,
      aud: `stub-${provider}`,
      sub: person.sub,
      email: person.email,
      email_verified: person.emailVerified ?? true,
      ...(person.name ? { name: person.name } : {}),
      iat: now,
      exp: now + 600,
    };
    const body = `${b64(JSON.stringify({ alg: 'RS256', kid: 'stub', typ: 'JWT' }))}.${b64(JSON.stringify(claims))}`;
    return `${body}.${sign('sha256', Buffer.from(body), privateKey).toString('base64url')}`;
  }

  /** Authorization codes handed out by signInWithRedirect(). */
  const codes = new Map<string, ProviderPerson>();
  const provider = http.createServer((req, res) => {
    let raw = '';
    req.on('data', (chunk) => {
      raw += chunk;
    });
    req.on('end', () => {
      const issuer = `https://${req.headers.host}`;
      const reply = (status: number, body: unknown) => {
        res.writeHead(status, { 'content-type': 'application/json' });
        res.end(JSON.stringify(body));
      };
      if (req.url === '/.well-known/openid-configuration') {
        return reply(200, {
          issuer,
          authorization_endpoint: `${issuer}/authorize`,
          token_endpoint: `${issuer}/token`,
          jwks_uri: `${issuer}/keys`,
          userinfo_endpoint: `${issuer}/userinfo`,
          id_token_signing_alg_values_supported: ['RS256'],
        });
      }
      if (req.url === '/keys') return reply(200, { keys: [jwk] });
      const person = req.url === '/token' ? codes.get(new URLSearchParams(raw).get('code') ?? '') : undefined;
      if (!person) return reply(404, { error: 'not found' });
      return reply(200, { access_token: 'stub', token_type: 'Bearer', expires_in: 600, id_token: idToken('google', person) });
    });
  });

  // The proxy in front of them ---------------------------------------------------------------
  const dir = mkdtempSync(path.join(os.tmpdir(), 'meshfolk-oauth-'));
  chmodSync(dir, 0o755);
  const cert = path.join(dir, 'cert.pem');
  const key = path.join(dir, 'key.pem');
  execFileSync('openssl', [
    'req', '-x509', '-newkey', 'rsa:2048', '-nodes', '-days', '2', '-subj', '/CN=stub',
    '-addext', `subjectAltName=${Object.values(HOSTS).map((h) => `DNS:${h}`).join(',')}`,
    '-keyout', key, '-out', cert,
  ], { stdio: 'ignore' });
  chmodSync(cert, 0o644);
  const secureContext = tls.createSecureContext({ cert: readFileSync(cert), key: readFileSync(key) });

  const sockets = new Set<Socket>();
  const proxy = http.createServer((_req, res) => {
    res.writeHead(403);
    res.end();
  });
  proxy.on('connect', (req, socket: Socket) => {
    sockets.add(socket);
    socket.on('close', () => sockets.delete(socket));
    socket.on('error', () => socket.destroy());
    if (!Object.values(HOSTS).some((h) => req.url === `${h}:443`)) {
      socket.end('HTTP/1.1 403 Forbidden\r\n\r\n');
      return;
    }
    socket.write('HTTP/1.1 200 OK\r\n\r\n');
    const secure = new tls.TLSSocket(socket, { isServer: true, secureContext });
    secure.on('error', () => socket.destroy());
    provider.emit('connection', secure);
  });
  await new Promise<void>((resolve) => proxy.listen(0, listenAddress(), resolve));

  // GoTrue -----------------------------------------------------------------------------------
  const port = await freePort();
  const url = `http://127.0.0.1:${port}`;
  const stack = JSON.parse(execFileSync('docker', ['inspect', STACK_AUTH], { encoding: 'utf8' }))[0] as {
    Config: { Image: string; Env: string[] };
  };
  const proxyUrl = `http://host.docker.internal:${(proxy.address() as AddressInfo).port}`;
  const settings: Record<string, string> = {
    ...Object.fromEntries(stack.Config.Env.map((line) => [line.slice(0, line.indexOf('=')), line.slice(line.indexOf('=') + 1)])),
    HTTPS_PROXY: proxyUrl,
    SSL_CERT_FILE: '/stub/cert.pem',
    GOTRUE_DB_MAX_POOL_SIZE: '4',
    ...o.settings,
  };
  for (const p of ['google', 'apple'] as const) {
    settings[`GOTRUE_EXTERNAL_${p.toUpperCase()}_ENABLED`] = 'true';
    settings[`GOTRUE_EXTERNAL_${p.toUpperCase()}_CLIENT_ID`] = `stub-${p}`;
    settings[`GOTRUE_EXTERNAL_${p.toUpperCase()}_SECRET`] = 'stub';
    settings[`GOTRUE_EXTERNAL_${p.toUpperCase()}_REDIRECT_URI`] = `${url}/callback`;
  }
  delete settings.PATH;

  const stop = () => {
    removeContainer(o.name);
    for (const socket of sockets) socket.destroy();
    proxy.close();
    provider.close();
    rmSync(dir, { recursive: true, force: true });
  };
  removeContainer(o.name);
  // The values travel in this process's environment, not on the command line.
  const run = spawnSync('docker', [
    'run', '-d', '--name', o.name,
    '--network', STACK_NETWORK,
    '--add-host', 'host.docker.internal:host-gateway',
    '-v', `${dir}/cert.pem:/stub/cert.pem:ro`,
    '-p', `127.0.0.1:${port}:9999`,
    ...Object.keys(settings).flatMap((name) => ['-e', name]),
    stack.Config.Image, 'auth', 'serve',
  ], { env: { ...process.env, ...settings }, encoding: 'utf8' });
  if (run.status !== 0) {
    stop();
    throw new Error(`docker run failed: ${run.stderr}`);
  }
  const deadline = Date.now() + 60_000;
  for (;;) {
    try {
      if ((await fetch(`${url}/health`)).ok) break;
    } catch {
      // not up yet
    }
    if (Date.now() > deadline) {
      const logs = containerLogs(o.name);
      stop();
      throw new Error(`${o.name} did not start:\n${logs}`);
    }
    await new Promise((r) => setTimeout(r, 250));
  }

  async function session(res: Response): Promise<StubSession> {
    const body = (await res.json()) as { access_token?: string; refresh_token?: string; user?: { id: string } };
    if (!res.ok || !body.access_token || !body.refresh_token || !body.user) {
      throw new Error(`sign-in failed: ${res.status} ${JSON.stringify(body)}`);
    }
    return { accessToken: body.access_token, refreshToken: body.refresh_token, userId: body.user.id };
  }
  const post = (route: string, body: unknown) =>
    fetch(`${url}${route}`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) });

  return {
    url,
    signIn: async (p, person) => session(await post('/token?grant_type=id_token', { provider: p, id_token: idToken(p, person) })),
    signInWithRedirect: async (person) => {
      const verifier = randomBytes(32).toString('hex');
      const challenge = createHash('sha256').update(verifier).digest('base64url');
      const start = await fetch(
        `${url}/authorize?provider=google&redirect_to=${encodeURIComponent(REDIRECT)}&code_challenge=${challenge}&code_challenge_method=s256`,
        { redirect: 'manual' },
      );
      const state = new URL(start.headers.get('location') ?? 'x:').searchParams.get('state');
      const code = randomBytes(16).toString('hex');
      codes.set(code, person);
      const back = await fetch(`${url}/callback?code=${code}&state=${encodeURIComponent(state ?? '')}`, { redirect: 'manual' });
      const authCode = new URL(back.headers.get('location') ?? 'x:').searchParams.get('code');
      if (!authCode) throw new Error(`no code came back: ${back.status} ${back.headers.get('location')}`);
      return session(await post('/token?grant_type=pkce', { auth_code: authCode, code_verifier: verifier }));
    },
    logs: () => containerLogs(o.name),
    stop,
  };
}
