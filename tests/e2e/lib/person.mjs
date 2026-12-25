// One person in one browser context at 390 by 844: navigation that survives a busy dev
// server, taps that are counted, waits on visible text, and their own Supabase session for
// the few direct calls the UI cannot make.
import { onPageError } from './engines.mjs';

const VIEWPORT = { width: 390, height: 844 };

export const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

export async function waitFor(fn, { timeout = 15000, step = 200 } = {}) {
  const end = Date.now() + timeout;
  let last;
  while (Date.now() < end) {
    try {
      last = await fn();
      if (last) return last;
    } catch {
      // not there yet
    }
    await sleep(step);
  }
  return last ?? false;
}

export class Person {
  /**
   * @param {object} o
   * @param {import('playwright').Browser} o.browser
   * @param {string} o.name first name, also the label in logs
   * @param {string} o.email
   * @param {string} o.password
   * @param {string} o.base app base URL
   * @param {{ supabaseUrl: string, anonKey: string }} o.env
   * @param {boolean} [o.camera] grant camera permission (the browser has a fake camera only)
   * @param {boolean} [o.dark]
   * @param {boolean} [o.record] keep every data response and Realtime frame this context receives
   * @param {{ width: number, height: number }} [o.viewport]
   * @param {number} [o.scale] device pixels per CSS pixel (2)
   * @param {string} [o.label]
   */
  constructor(o) {
    Object.assign(this, o);
    this.label = o.label ?? o.name.toLowerCase();
    this.logs = [];
    this.received = [];
    this.counting = null;
  }

  async open(storageState) {
    this.ctx = await this.browser.newContext({
      viewport: this.viewport ?? VIEWPORT,
      deviceScaleFactor: this.scale ?? 2,
      colorScheme: this.dark ? 'dark' : 'light',
      permissions: this.camera ? ['camera'] : [],
      ...(storageState ? { storageState } : {}),
    });
    this.ctx.on('page', (p) => this.#watch(p));
    this.page = await this.ctx.newPage();
    this.page.setDefaultTimeout(15000);
    return this;
  }

  #watch(page) {
    page.on('console', (m) => {
      if (m.type() === 'error') this.logs.push(`[${this.label}] console.error: ${m.text().slice(0, 400)}`);
    });
    onPageError(page, (message) => this.logs.push(`[${this.label}] pageerror: ${message.slice(0, 400)}`));
    if (!this.record) return;
    page.on('response', async (res) => {
      const type = res.headers()['content-type'] ?? '';
      // Data only: the app's code, fonts and pictures carry no user data.
      if (/javascript|css|font|image|wasm|octet-stream/.test(type)) return;
      try {
        const body = await res.text();
        this.received.push({ kind: 'http', url: res.url(), status: res.status(), body, at: Date.now() });
      } catch {
        // redirects and aborted responses have no body
      }
    });
    page.on('websocket', (ws) => {
      ws.on('framereceived', (f) => {
        const body = typeof f.payload === 'string' ? f.payload : f.payload.toString('utf8');
        this.received.push({ kind: 'ws', url: ws.url(), body, at: Date.now() });
      });
    });
  }

  path() {
    return new URL(this.page.url()).pathname;
  }

  url(p) {
    return `${this.base}${p}`;
  }

  /** page.goto that waits out a dev server restart or a broken bundle (other people save files). */
  async goto(p, { ready, tries = 4 } = {}) {
    let lastErr;
    for (let i = 0; i < tries; i++) {
      try {
        const res = await this.page.goto(this.url(p), { waitUntil: 'domcontentloaded', timeout: 90000 });
        if (res && res.status() >= 500) throw new Error(`HTTP ${res.status()} for ${p}`);
        // The app has mounted once the root has children.
        await this.page.waitForFunction(() => document.querySelector('#root')?.childElementCount > 0, null, { timeout: 60000 });
        if (ready) {
          const ok = await waitFor(ready, { timeout: 30000 });
          if (!ok) {
            const seen = await this.page.evaluate(() => document.body.innerText).catch(() => '');
            throw new Error(`page ${p} never became ready (at ${this.path()}; showing: ${seen.replace(/\s+/g, ' ').slice(0, 160)})`);
          }
        }
        return;
      } catch (e) {
        lastErr = e;
        this.logs.push(`[${this.label}] goto ${p} try ${i + 1} failed: ${String(e.message).slice(0, 200)}`);
        await sleep(25000);
      }
    }
    throw lastErr;
  }

  /** Visible elements with exactly this text. */
  text(t, { exact = true } = {}) {
    return this.page.getByText(t, { exact }).filter({ visible: true });
  }

  role(role, name, { exact = true } = {}) {
    return this.page.getByRole(role, { name, exact }).filter({ visible: true });
  }

  button(name, opts) {
    return this.role('button', name, opts);
  }

  async seen(t, opts) {
    return (await this.text(t, opts).count()) > 0;
  }

  async waitSeen(t, timeout = 15000, opts) {
    return waitFor(() => this.seen(t, opts), { timeout });
  }

  async waitGone(t, timeout = 15000, opts) {
    return waitFor(async () => !(await this.seen(t, opts)), { timeout });
  }

  /** The guided tour's card on screen, if any: its count and title, "2 of 6 Scan theirs". */
  async tourStep() {
    const card = this.page.locator('[data-testid="tour-card"]').filter({ visible: true });
    if ((await card.count()) === 0) return null;
    const lines = (await card.first().innerText()).split('\n').map((l) => l.trim()).filter(Boolean);
    return `${lines[0]} ${lines[1]}`;
  }

  /**
   * A real tap (mouse click at the element's centre). Counts toward the goal being measured.
   * When something covers the target (a popup, the guided tour's scrim), the tap fails and
   * says what covers it.
   */
  async tap(locator, what = '') {
    const target = locator.first();
    await target.waitFor({ state: 'visible', timeout: 15000 });
    try {
      await target.click({ timeout: 6000 });
    } catch (e) {
      const msg = String(e.message);
      if (/intercepts pointer events/.test(msg)) {
        const by = /<[^>]+>[^\n]*intercepts pointer events/.exec(msg)?.[0] ?? 'another element';
        throw new Error(`tap on ${what || 'target'} is covered: ${by.slice(0, 200)}`);
      }
      throw e;
    }
    if (this.counting) this.counting.taps.push(what || 'tap');
  }

  /** Count the taps made inside fn. */
  async measure(goal, fn) {
    this.counting = { goal, taps: [] };
    try {
      await fn();
      return this.counting.taps;
    } finally {
      this.counting = null;
    }
  }

  async fill(label, value) {
    const field = this.page.getByLabel(label, { exact: true }).filter({ visible: true }).first();
    await field.fill(value);
  }

  /** Close every visible popup with its Close button, and Scan, which stays open after a code (not counted). */
  async closePopups() {
    for (let i = 0; i < 3; i++) {
      const close = this.page.getByRole('dialog').getByRole('button', { name: 'Close', exact: true }).filter({ visible: true });
      if ((await close.count()) === 0) break;
      await close.first().click().catch(() => {});
      await sleep(400);
    }
    if (this.path() !== '/meet/scan') return;
    await this.button('Close camera').first().click().catch(() => {});
    await waitFor(() => this.path() !== '/meet/scan', { timeout: 5000 });
  }

  async dialogs() {
    return this.page.getByRole('dialog').filter({ visible: true }).count();
  }

  /** My Supabase session from localStorage: { accessToken, userId }. */
  async session() {
    const raw = await this.page.evaluate(() => {
      for (let i = 0; i < localStorage.length; i++) {
        const k = localStorage.key(i);
        if (/^sb-.*-auth-token$/.test(k)) return localStorage.getItem(k);
      }
      return null;
    });
    if (!raw) return null;
    const s = JSON.parse(raw);
    const v = s.currentSession ?? s;
    return { accessToken: v.access_token, userId: v.user?.id };
  }

  /** A server function called with my own session, from this test process. */
  async rpc(fn, args = {}) {
    const s = await this.session();
    if (!s) throw new Error(`${this.name} has no session`);
    const res = await fetch(`${this.env.supabaseUrl}/rest/v1/rpc/${fn}`, {
      method: 'POST',
      headers: {
        apikey: this.env.anonKey,
        Authorization: `Bearer ${s.accessToken}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify(args),
    });
    const text = await res.text();
    let body;
    try {
      body = JSON.parse(text);
    } catch {
      body = text;
    }
    return { status: res.status, ok: res.ok, body };
  }

  /** All visible text on the page. */
  async bodyText() {
    return this.page.evaluate(() => document.body.innerText);
  }

  async close() {
    await this.ctx?.close().catch(() => {});
  }
}
