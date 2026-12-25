// End-to-end proof of the data layer against the LOCAL Supabase stack, through the dev
// harness (app/dev/harness.tsx) on the shared web dev server.
//
//   node tests/e2e/data-layer.mjs <outDir> [world]
//
// Seeds a fresh world (tests/backend seed --world=<name> --connected: Sam met Agrim and
// Priya), opens one browser context per person, and drives the hooks with the harness
// buttons. Every check waits on what the hooks return (JSON in the page), never on a reload,
// so updates that arrive prove Realtime (the offline checks and the closed-Connected check
// reload on purpose). The last check watches one full code (about 60 s). Writes
// results.json, a log and screenshots to
// <outDir>. Exit code 1 if any check failed.
import { execSync } from 'node:child_process';
import { mkdirSync, writeFileSync } from 'node:fs';
import { chromium } from 'playwright';

const out = process.argv[2] ?? 'data-layer-out';
const world = process.argv[3] ?? `dl${Date.now().toString(36).slice(-8)}`;
const base = process.env.MESHFOLK_WEB_URL ?? 'http://localhost:8081';
const harness = (panels) => `${base}/dev/harness?world=${world}${panels ? `&panels=${panels}` : ''}`;
mkdirSync(out, { recursive: true });

const t0 = Date.now();
const lines = [];
const say = (s) => {
  const line = `${((Date.now() - t0) / 1000).toFixed(1).padStart(6)}s ${s}`;
  lines.push(line);
  console.log(line);
};
const results = [];
const consoleErrors = [];
// Every request to the data API ({ who, at, method, url, status }): failed ones go to results.json.
const apiCalls = [];

if (!process.argv[3]) {
  say(`seeding world ${world}`);
  execSync(`npm --prefix tests/backend run seed -- --world=${world} --connected`, { stdio: 'pipe' });
}

// ── helpers ─────────────────────────────────────────────────────────────────────────────

async function read(page, id) {
  const text = await page.getByTestId(id).first().textContent({ timeout: 2000 });
  return JSON.parse(text);
}

async function until(page, id, pred, label, timeout = 30000) {
  const start = Date.now();
  let last;
  while (Date.now() - start < timeout) {
    try {
      last = await read(page, id);
      if (pred(last)) return { value: last, ms: Date.now() - start };
    } catch {
      // not rendered yet
    }
    await page.waitForTimeout(150);
  }
  throw new Error(`timed out after ${timeout} ms: ${label}. Last ${id}: ${JSON.stringify(last)?.slice(0, 700)}`);
}

async function check(name, fn) {
  say(`- ${name}`);
  try {
    const detail = await fn();
    results.push({ name, ok: true, detail });
    say(`  PASS ${JSON.stringify(detail)?.slice(0, 400) ?? ''}`);
  } catch (e) {
    results.push({ name, ok: false, error: String(e.message ?? e) });
    say(`  FAIL ${String(e.message ?? e).slice(0, 900)}`);
  }
}

async function shot(pages, tag) {
  for (const [who, page] of Object.entries(pages)) {
    if (!page || page.isClosed()) continue;
    await page.screenshot({ path: `${out}/${tag}-${who}.png`, fullPage: true }).catch(() => {});
  }
}

function watch(page, who) {
  page.on('console', (m) => {
    if (m.type() === 'error') consoleErrors.push(`[${who}] ${m.text().slice(0, 300)}`);
  });
  page.on('pageerror', (e) => consoleErrors.push(`[${who}] pageerror: ${e.message.slice(0, 300)}`));
  page.on('request', (r) => {
    if (r.url().includes('/rest/v1/')) apiCalls.push({ who, at: Date.now(), method: r.method(), url: r.url(), status: null, request: r });
  });
  page.on('response', (r) => {
    const call = apiCalls.find((c) => c.request === r.request());
    if (call) call.status = r.status();
  });
}

// Signing in remounts the navigator (the gate shows nothing while the profile loads) and
// lands on / -> Network or /name, so open the harness again afterwards.
async function signIn(ctx, who, key, expect = 'ready') {
  const page = await ctx.newPage();
  page.setDefaultTimeout(15000);
  watch(page, who);
  await page.goto(harness(), { waitUntil: 'domcontentloaded' });
  await page.getByTestId(key === 'new' ? 'signup-new' : `signin-${key}`).click();
  await page.waitForURL(/\/(network|name|meet)/, { timeout: 20000 });
  await page.goto(harness(), { waitUntil: 'domcontentloaded' });
  await until(page, 'session', (s) => s.status === expect, `${who} session ${expect}`);
  return page;
}

async function openHarness(ctx, who) {
  const page = await ctx.newPage();
  page.setDefaultTimeout(15000);
  watch(page, who);
  await page.goto(harness(), { waitUntil: 'domcontentloaded' });
  await until(page, 'session', (s) => s.status === 'ready', `${who} ready`);
  return page;
}

const live = (r) => r.status === 'live';
const bubbles = (chat) => chat.items.filter((i) => i.type === 'bubble');
const withText = (chat, text) => chat.items.filter((i) => i.text === text);

// ── run ─────────────────────────────────────────────────────────────────────────────────

const browser = await chromium.launch();
const ctxA = await browser.newContext({ viewport: { width: 600, height: 900 } });
const ctxS = await browser.newContext({ viewport: { width: 600, height: 900 } });
const ctxP = await browser.newContext({ viewport: { width: 600, height: 900 } });
let A;
let S;
let P;
const pages = () => ({ agrim: A, sam: S, priya: P });
let conversationId = null;

try {
  await check('sign in: Agrim, Sam and Priya each reach status ready', async () => {
    A = await signIn(ctxA, 'agrim', 'agrim');
    S = await signIn(ctxS, 'sam', 'sam');
    P = await signIn(ctxP, 'priya', 'priya');
    const [a, s, p] = await Promise.all([read(A, 'session'), read(S, 'session'), read(P, 'session')]);
    return [a.profile.first_name, s.profile.first_name, p.profile.first_name];
  });

  await check('realtime: the live channel is joined on every page', async () => {
    const r = await Promise.all([A, S, P].map((page, i) => until(page, 'realtime', live, `realtime live ${i}`, 45000)));
    return r.map((x) => `${x.value.status} after ${x.ms} ms`);
  });

  await check('sign out, then sign in again (Agrim)', async () => {
    await A.getByTestId('signout').click();
    const out1 = await until(A, 'session', (s) => s.status === 'signedOut', 'signed out');
    const url = A.url();
    await A.close();
    A = await signIn(ctxA, 'agrim', 'agrim');
    const back = await read(A, 'session');
    await until(A, 'realtime', live, 'realtime live again', 45000);
    return { signedOutAfterMs: out1.ms, stayedOn: url.replace(base, ''), again: back.status, profile: back.profile?.first_name };
  });

  await check('onboarding: a new account drafts tags and finishing creates the profile', async () => {
    const ctxN = await browser.newContext({ viewport: { width: 600, height: 900 } });
    const N = await signIn(ctxN, 'new', 'new', 'needsOnboarding');
    await N.getByTestId('onb-name').fill('Nadia');
    await N.getByTestId('onb-adult').click();
    await N.getByTestId('onb-name-next').click();
    // A first name makes the profile; the sentence and the tags are saved at the end.
    await until(N, 'session', (s) => s.status === 'ready' && s.profile, 'profile created');
    await N.getByTestId('onb-sentence').fill('I have raised two seed rounds and I know a lot of angel investors in Toronto.');
    await N.getByTestId('onb-sentence-next').click();
    const drafted = await until(N, 'onb-tags', (t) => t.tags.length > 0 && !t.drafting, 'tags drafted', 15000);
    const nav = await read(N, 'nav-log');
    await N.getByTestId('onb-finish').click();
    const done = await until(N, 'session', (s) => s.profile?.tags?.length, 'sentence and tags saved');
    await N.screenshot({ path: `${out}/onboarding-done.png`, fullPage: true });
    await ctxN.close();
    return {
      nav,
      draftedTags: drafted.value.tags.map((t) => t.label),
      profile: done.value.profile,
      finishedAfterMs: done.ms,
    };
  });

  await check('search: keyword results at once, AI refine ends quietly (AI unavailable locally)', async () => {
    const typedAt = Date.now();
    await A.getByTestId('search-input').fill('fundraising');
    const first = await until(A, 'search', (s) => s.through.some((r) => r.mutual.firstName === 'Sam'), 'through Sam');
    const settled = await until(A, 'search', (s) => !s.refining, 'refining ends', 15000);
    return {
      keywordRowsAfterMs: first.ms,
      refiningWhileFirstShown: first.value.refining,
      refiningEndedAfterMs: Date.now() - typedAt,
      chips: settled.value.chips.map((c) => c.label),
      through: settled.value.through.map((r) => r.title),
      direct: settled.value.direct.map((r) => r.firstName),
    };
  });

  await check('ask: the Ask popup holds words from the search, send opens Inbox, Sam sees the card live', async () => {
    await A.getByTestId('ask-Sam').click();
    const ask = await until(A, 'ask', (x) => x.message.length > 0 && x.canSend, 'the ask');
    const sentAt = Date.now();
    await A.getByTestId('ask-send').click();
    const nav = await until(A, 'nav-log', (l) => l.some((x) => x.startsWith('push /inbox?segment=requests')), 'nav to inbox');
    const mine = await until(A, 'inbox', (i) => i.requests.asked?.rows?.[0]?.title === 'Sam', 'my ask');
    const sam = await until(S, 'inbox', (i) => i.requests.needsAnswer?.card?.role === 'mutual', 'Sam card', 40000);
    await shot(pages(), '1-asked');
    return {
      title: ask.value.title,
      whoSees: ask.value.whoSees,
      drafted: ask.value.drafted,
      message: ask.value.message,
      nav: nav.value[0],
      myRow: mine.value.requests.asked.rows[0],
      samSawCardAfterMs: Date.now() - sentAt,
      samCard: { title: sam.value.requests.needsAnswer.card.title, answerBy: sam.value.requests.needsAnswer.card.answerBy, segments: sam.value.segments },
    };
  });

  await check('introduce: Sam picks Priya, Priya sees "Sam wants you to meet Agrim" live, Sam waits for her', async () => {
    await S.getByTestId('card-introduce').click();
    await until(S, 'pick', (p) => p.status === 'ready' && p.sections.some((x) => x.rows.some((r) => r.firstName === 'Priya')), 'Priya in the list');
    await S.getByTestId('pick-Priya').click();
    const pick = await until(S, 'pick', (p) => p.introduce.open && p.introduce.notes[0]?.note.length > 0, 'the note');
    const at = Date.now();
    await S.getByTestId('pick-confirm').click();
    const sam = await until(S, 'inbox', (i) => !i.requests.needsAnswer && i.requests.introduced?.rows?.[0]?.line === 'Waiting for Priya', 'the ask moves under "You introduced"');
    const priya = await until(P, 'inbox', (i) => i.requests.needsAnswer?.card?.role === 'target', 'Priya card', 40000);
    await shot(pages(), '2-introduced');
    const card = priya.value.requests.needsAnswer.card;
    return {
      confirm: { title: pick.value.introduce.title, note: pick.value.introduce.notes[0].note, label: pick.value.introduce.confirmLabel },
      priyaSawCardAfterMs: Date.now() - at,
      samRow: sam.value.requests.introduced.rows[0],
      card: { title: card.title, mutual: card.mutual.firstName, requester: card.requester.firstName, note: card.note, answerBy: card.answerBy },
    };
  });

  await check('yes: Priya says yes and the group chat is there; Agrim and Sam see it live', async () => {
    const at = Date.now();
    await P.getByTestId('card-meet').click();
    // In the app the moment leads there (features/inbox/moment); the harness has none.
    const hers = await until(P, 'inbox', (i) => i.chats.rows.length > 0, 'the chat in her list');
    conversationId = hers.value.chats.rows[0].id;
    await P.getByTestId('open-href').fill(`/chat/${conversationId}`);
    await P.getByTestId('open-href-go').click();
    const chat = await until(P, 'chat', (c) => c.status === 'ready', 'Priya chat ready');
    const agrim = await until(
      A,
      'inbox',
      (i) => i.requests.asked?.rows?.[0]?.title === 'Sam introduced you to Priya' && i.chats.rows.length > 0,
      'Agrim sees whom he met and the chat',
      40000,
    );
    const sam = await until(S, 'inbox', (i) => i.chats.rows.length > 0, 'Sam sees the chat', 40000);
    await shot(pages(), '3-accepted');
    return {
      afterMs: Date.now() - at,
      priyaHeader: chat.value.header,
      priyaItems: chat.value.items.map((i) => `${i.type}/${i.kind ?? ''}: ${i.senderName ? `${i.senderName}: ` : ''}${i.text}`),
      agrimRow: agrim.value.requests.asked.rows[0],
      agrimChats: agrim.value.chats.rows.map((r) => `${r.title} | ${r.subtitle}`),
      samChats: sam.value.chats.rows.map((r) => `${r.title} | ${r.subtitle}`),
      dots: agrim.value.segments,
    };
  });

  await check('messages: Priya writes, Agrim sees it live', async () => {
    await A.getByTestId('chat-open-0').click();
    await until(A, 'chat', (c) => c.status === 'ready', 'Agrim chat ready');
    await P.getByTestId('chat-input').fill('Happy to. Thursday morning works.');
    const at = Date.now();
    await P.getByTestId('chat-send').click();
    const got = await until(A, 'chat', (c) => withText(c, 'Happy to. Thursday morning works.').length === 1, 'message arrives', 30000);
    return { afterMs: Date.now() - at, agrimHeader: got.value.header, newest: got.value.items[0] };
  });

  await check('typing: Agrim types, Priya sees "Agrim" typing, then it clears', async () => {
    const at = Date.now();
    await A.getByTestId('chat-input').pressSequentially('Thanks Priya', { delay: 120 });
    const on = await until(P, 'chat', (c) => c.typing?.name === 'Agrim', 'typing shown', 20000);
    const shownAfter = Date.now() - at;
    const off = await until(P, 'chat', (c) => c.typing === null, 'typing cleared', 20000);
    return { shownAfterMs: shownAfter, typing: on.value.typing, clearedAfterMs: off.ms };
  });

  await check('read line: under my newest message, "Read by Priya" then "Read HH:MM" when everyone read', async () => {
    await A.getByTestId('chat-input').fill('Thanks Priya, talk Thursday.');
    await A.getByTestId('chat-send').click();
    const sent = await until(A, 'chat', (c) => c.items[0]?.text === 'Thanks Priya, talk Thursday.' && c.items[0]?.key.startsWith('m:'), 'stored');
    const byPriya = await until(A, 'chat', (c) => c.items[0]?.receipt?.startsWith('Read'), 'read by Priya', 30000);
    await S.getByTestId('chat-open-0').click();
    await until(S, 'chat', (c) => c.status === 'ready', 'Sam chat ready');
    const all = await until(A, 'chat', (c) => /^Read \d{1,2}:\d\d( [AP]M)?$/.test(c.items[0]?.receipt ?? ''), 'read by all', 30000);
    const receipts = bubbles(all.value).filter((b) => b.receipt).length;
    await shot(pages(), '4-chat');
    return { firstReceipt: sent.value.items[0].receipt, afterPriya: byPriya.value.items[0].receipt, afterSam: all.value.items[0].receipt, receiptsShown: receipts };
  });

  await check('offline: a message queued offline survives a restart and is stored once', async () => {
    await ctxA.setOffline(true);
    await until(A, 'session', (s) => s.online === false, 'Agrim offline');
    await A.getByTestId('chat-input').fill('Sent while offline');
    await A.getByTestId('chat-send').click();
    const queued = await until(A, 'queue', (q) => q.some((m) => m.key === 'send_message' && m.paused), 'paused in queue');
    const shown = await read(A, 'chat');
    await A.screenshot({ path: `${out}/5-offline-agrim.png`, fullPage: true });
    await A.waitForTimeout(2000); // the persister writes at most once a second
    await A.close();
    await ctxA.setOffline(false);
    const at = Date.now();
    A = await openHarness(ctxA, 'agrim');
    const arrived = await until(P, 'chat', (c) => withText(c, 'Sent while offline').length >= 1, 'Priya gets it', 40000);
    await P.waitForTimeout(3000);
    const count = withText(await read(P, 'chat'), 'Sent while offline').length;
    if (count !== 1) throw new Error(`Priya sees it ${count} times`);
    const queueAfter = await until(A, 'queue', (q) => q.length === 0 || q.every((m) => m.status === 'success'), 'queue drained');
    return {
      queued: queued.value.map((m) => `${m.key} paused=${m.paused}`),
      shownWhileOffline: shown.items[0],
      deliveredAfterRestartMs: arrived.ms + (arrived.value ? 0 : 0),
      sinceReopenMs: Date.now() - at,
      timesStored: count,
      queueAfter: queueAfter.value,
    };
  });

  await check('offline: an answer (Pass) queued offline is sent on reconnect', async () => {
    await until(A, 'realtime', live, 'Agrim realtime live', 45000);
    // Ask Sam from his page: search no longer offers "Ask Sam" for fundraising, because
    // Priya (Sam's only match) is connected to Agrim since the accept (fresh results).
    await A.getByTestId('person-open-Sam').click();
    await until(A, 'person', (p) => p.status === 'ready' && p.askTarget, 'Sam\'s page');
    await A.getByTestId('person-ask').click();
    // From his page there are no words yet: Send holds until there are.
    await until(A, 'ask', (x) => x.message === '' && !x.canSend, 'the empty ask');
    await A.getByTestId('ask-message').fill('Someone who knows ML hiring');
    await until(A, 'ask', (x) => x.canSend, 'the ask can go');
    await A.getByTestId('ask-send').click();
    await until(S, 'inbox', (i) => i.requests.needsAnswer?.card?.role === 'mutual', 'Sam gets the second request', 40000);
    await ctxS.setOffline(true);
    await until(S, 'session', (s) => s.online === false, 'Sam offline');
    await S.getByTestId('card-pass').click();
    await S.getByTestId('pass-confirm').click();
    const offlineInbox = await until(S, 'inbox', (i) => !i.requests.needsAnswer && i.offline, 'card gone, banner shown');
    const queued = await until(S, 'queue', (q) => q.some((m) => m.key === 'pass_on_request' && m.paused), 'pass paused');
    await S.screenshot({ path: `${out}/6-offline-sam.png`, fullPage: true });
    await ctxS.setOffline(false);
    const sent = await until(S, 'queue', (q) => q.filter((m) => m.key === 'pass_on_request').every((m) => m.status === 'success'), 'pass sent', 30000);
    const past = await until(S, 'past', (p) => JSON.stringify(p.sections).includes('"You passed. '), 'past shows the pass', 30000);
    const inbox = await read(S, 'inbox');
    return {
      banner: offlineInbox.value.offline,
      queued: queued.value.map((m) => `${m.key} paused=${m.paused}`),
      sentAfterReconnectMs: sent.ms,
      notice: inbox.notice,
      pastRows: past.value.sections.flatMap((s) => s.rows.map((r) => `${s.label}: ${r.title} | ${r.subtitle}`)),
    };
  });

  await check('failed message: "Not sent" state, then retry stores it once', async () => {
    await A.getByTestId('chat-open-0').click();
    await until(A, 'chat', (c) => c.status === 'ready', 'Agrim chat ready');
    await A.route('**/rest/v1/messages*', (route) =>
      route.request().method() === 'POST' ? route.abort('failed') : route.continue(),
    );
    await A.getByTestId('chat-input').fill('This one fails first');
    const at = Date.now();
    await A.getByTestId('chat-send').click();
    const failed = await until(A, 'chat', (c) => c.items[0]?.failed === true, 'failed bubble', 40000);
    const failedAfter = Date.now() - at;
    await A.unroute('**/rest/v1/messages*');
    await A.getByTestId('chat-retry-0').click();
    const stored = await until(
      A,
      'chat',
      (c) => withText(c, 'This one fails first').length === 1 && withText(c, 'This one fails first')[0].key.startsWith('m:'),
      'stored after retry',
      30000,
    );
    await until(P, 'chat', (c) => withText(c, 'This one fails first').length === 1, 'Priya gets it once', 30000);
    await P.waitForTimeout(2000);
    const count = withText(await read(P, 'chat'), 'This one fails first').length;
    if (count !== 1) throw new Error(`Priya sees it ${count} times`);
    await shot(pages(), '7-retried');
    return { failedAfterMs: failedAfter, failedItem: failed.value.items[0], storedItem: withText(stored.value, 'This one fails first')[0], timesAtPriya: count };
  });

  await check('meet: Priya scans Agrim\'s code; a card says so on Scan, and the Connected popup opens for Agrim', async () => {
    await A.getByTestId('meet-toggle').click();
    const code = await until(A, 'meet', (m) => Boolean(m.code.link), 'Agrim code');
    await P.getByTestId('meet-toggle').click();
    await P.getByTestId('scan-input').fill(code.value.code.link);
    const at = Date.now();
    await P.getByTestId('scan-submit').click();
    const priya = await until(P, 'scan', (x) => x.met?.title === "You're connected with Agrim", 'Priya connected', 20000);
    const agrim = await until(A, 'meet', (m) => m.connected?.title === "You're connected with Priya", 'Agrim connected', 40000);
    const agrimAfter = Date.now() - at;
    const newCode = await until(A, 'meet', (m) => m.code.link && m.code.link !== code.value.code.link, 'Agrim gets a new code', 20000);
    await shot(pages(), '8-connected');
    return {
      code: { countdown: code.value.code.countdownText, seconds: code.value.code.secondsLeft },
      priyaCard: { title: priya.value.met.title, line: priya.value.met.line },
      agrimPopupAfterMs: agrimAfter,
      agrimPopup: agrim.value.connected.title,
      newCodeAfterScan: Boolean(newCode.value.code.link),
    };
  });

  await check('meet: a closed Connected popup stays closed, and Scan opens none of its own (its notification, then a reload)', async () => {
    await A.getByTestId('meet-close-connected').click();
    // The scanner is notified too; that notification must not open a popup over the card.
    // Agrim and Priya were introduced earlier in this script, so Priya's scan is an upgrade
    // (fixes F22): the notification is `upgraded`, not `connected`.
    const isUpgraded = (l) => l.includes('notification upgraded');
    await until(P, 'realtime', (r) => r.log.some(isUpgraded), 'Priya hears her own upgraded notification', 20000);
    await P.waitForTimeout(2000);
    const [pm, am] = await Promise.all([read(P, 'meet'), read(A, 'meet')]);
    if (pm.connected || am.connected) throw new Error(`reopened after close: priya ${Boolean(pm.connected)}, agrim ${Boolean(am.connected)}`);
    // Reload both inside the replay window: catch-up may replay the notification.
    const replayed = {};
    for (const [who, page] of [['priya', P], ['agrim', A]]) {
      await page.goto(harness(), { waitUntil: 'domcontentloaded' });
      await until(page, 'session', (s) => s.status === 'ready', `${who} ready after reload`);
      const r = await until(page, 'realtime', (x) => live(x) && x.log.some((l) => l.includes(' catch-up (')), `${who} caught up`, 30000);
      replayed[who] = r.value.log.some((l) => l.endsWith('notification upgraded (catch-up)'));
      await page.getByTestId('meet-toggle').click();
      await page.waitForTimeout(2500);
      const m = await read(page, 'meet');
      if (m.connected) throw new Error(`${who}: popup replayed after reload`);
    }
    return { closedStayClosed: true, catchUpReplayedTheNotification: replayed };
  });

  await check('meet: the next code is ready before zero; the link never goes empty', async () => {
    // Agrim's Meet panel is on after the reload. Watch one full switch.
    const first = await until(A, 'meet', (m) => Boolean(m.code.link), 'Agrim code');
    const start = first.value.code.link;
    const samples = [];
    const deadline = Date.now() + 70000;
    let switched = null;
    while (Date.now() < deadline) {
      const m = await read(A, 'meet');
      samples.push({ at: Date.now(), link: m.code.link, left: m.code.secondsLeft });
      if (m.code.link && m.code.link !== start) {
        switched = m.code;
        break;
      }
      await A.waitForTimeout(150);
    }
    if (!switched) throw new Error('no new code within 70 s');
    const empty = samples.filter((s) => s.link === null).length;
    if (empty) throw new Error(`link was null in ${empty} of ${samples.length} samples before the switch`);
    const lastOld = samples[samples.length - 2];
    return { samples: samples.length, lastOldSecondsLeft: lastOld?.left, newSecondsLeft: switched.secondsLeft, emptySamples: empty };
  });

  await check('chat: after a reload the cached chat loads its messages again with no 400 and no console error', async () => {
    // JSON turns "no message before this one" into null; it must not reach the server.
    const mark = Date.now();
    const consoleBefore = consoleErrors.length;
    await A.reload({ waitUntil: 'domcontentloaded' });
    await until(A, 'session', (s) => s.status === 'ready', 'Agrim ready after reload');
    // What storage gave back: how many messages, and the newest one that the server told of.
    const stored = await A.evaluate(() => {
      const raw = window.localStorage.getItem('meshfolk-query-cache');
      const queries = raw ? JSON.parse(raw).clientState?.queries ?? [] : [];
      return queries.filter((q) => q.queryKey?.[0] === 'messages').map((q) => ({ messages: q.state?.data?.list?.length, upTo: q.state?.data?.upTo }));
    });
    await A.getByTestId('chat-open-0').click();
    const chat = await until(A, 'chat', (c) => c.status === 'ready' && c.items.length > 0, 'chat ready after reload');
    const fetched = () => apiCalls.filter((c) => c.who === 'agrim' && c.at >= mark && c.url.includes('/rest/v1/rpc/get_messages') && c.method === 'POST');
    // The restored messages are stale (staleTime 30 s, last loaded minutes ago): a refetch must run.
    const start = Date.now();
    while (!fetched().some((c) => c.status !== null) && Date.now() - start < 20000) await A.waitForTimeout(250);
    const calls = fetched();
    if (!calls.some((c) => c.status !== null)) throw new Error('no messages request after the reload: the restored page was not refetched');
    const bad = calls.filter((c) => c.status >= 400);
    const newConsole = consoleErrors.slice(consoleBefore).filter((e) => e.startsWith('[agrim]'));
    if (bad.length || newConsole.length) {
      throw new Error(`after reload: ${bad.map((c) => `${c.status} ${c.url.slice(0, 160)}`).join('; ')} console: ${newConsole.join('; ')}`);
    }
    return {
      stored,
      messageRequests: calls.map((c) => c.status),
      items: chat.value.items.length,
      consoleErrors: 0,
    };
  });

  await check('ids that are not uuids: chat and person read unavailable, and no request goes out', async () => {
    const mark = Date.now();
    await A.getByTestId('open-href').fill('/person/not-a-uuid');
    await A.getByTestId('open-href-go').click();
    const person = await until(A, 'person', (p) => p.status === 'unavailable', 'person unavailable');
    await A.getByTestId('open-href').fill('/chat/not-a-uuid');
    await A.getByTestId('open-href-go').click();
    const chat = await until(A, 'chat', (c) => c.status === 'unavailable', 'chat unavailable');
    await A.waitForTimeout(1000);
    const sent = apiCalls.filter((c) => c.at >= mark && c.url.includes('not-a-uuid'));
    if (sent.length) throw new Error(`requests went out: ${sent.map((c) => c.url).join('; ')}`);
    return { person: person.value.error, chat: chat.value.error, requests: 0 };
  });

  await check('block: Agrim blocks Sam; /person/<Sam> is unavailable in the app and after a reload; Sam leaves every list', async () => {
    const network = await read(A, 'network');
    const sam = network.bloom.people.find((p) => p.firstName === 'Sam');
    if (!sam) throw new Error('Sam is not in the bloom');
    await A.getByTestId('search-input').fill('branding');
    await until(A, 'search', (s) => s.direct.some((r) => r.firstName === 'Sam'), 'search finds Sam (branding) before the block');
    await A.getByTestId('person-open-Sam').click();
    await until(A, 'person', (p) => p.status === 'ready' && p.person?.firstName === 'Sam', 'Sam profile');
    await A.getByTestId('person-block-confirm').click();
    await until(A, 'nav-log', (l) => l[0] === 'back /network', 'onBlocked goes back (Network when nothing is underneath)');
    // In-app navigation back to his page, as a fresh screen (another page first, so it remounts).
    await A.getByTestId('open-href').fill('/person/not-a-uuid');
    await A.getByTestId('open-href-go').click();
    await until(A, 'person', (p) => p.status === 'unavailable' && !p.safetyPerson, 'another page');
    await A.getByTestId('open-href').fill(`/person/${sam.id}`);
    await A.getByTestId('open-href-go').click();
    const inApp = await until(A, 'person', (p) => p.status === 'unavailable', 'unavailable in the app');
    if (inApp.value.person || inApp.value.safetyPerson) throw new Error('blocked profile data still drawn');
    const lists = await Promise.all([read(A, 'network'), read(A, 'people'), read(A, 'search')]);
    const leftIn = [];
    if (lists[0].bloom.people.some((p) => p.firstName === 'Sam')) leftIn.push('bloom');
    if (lists[1].rows.some((r) => r.firstName === 'Sam' || r.name === 'Sam')) leftIn.push('people');
    if (lists[2].through.some((r) => r.mutual.firstName === 'Sam') || lists[2].direct.some((r) => r.firstName === 'Sam')) leftIn.push('search');
    if (leftIn.length) throw new Error(`Sam still shows in: ${leftIn.join(', ')}`);
    // Reload: nothing about Sam comes back from storage.
    await A.waitForTimeout(1500); // the persister writes at most once a second
    await A.reload({ waitUntil: 'domcontentloaded' });
    await until(A, 'session', (s) => s.status === 'ready', 'ready after reload');
    const restored = await until(A, 'network', (n) => n.status !== 'loading', 'network after reload');
    if (restored.value.bloom.people.some((p) => p.firstName === 'Sam')) throw new Error('Sam came back from storage in the bloom');
    await A.getByTestId('open-href').fill(`/person/${sam.id}`);
    await A.getByTestId('open-href-go').click();
    const afterReload = await until(A, 'person', (p) => p.status === 'unavailable', 'unavailable after reload');
    if (afterReload.value.person) throw new Error('blocked profile drawn after reload');
    await shot(pages(), '9-blocked');
    return { inApp: inApp.value.error, afterReload: afterReload.value.error, listsWithoutSam: ['bloom', 'people', 'search', 'bloom after reload'] };
  });

  // ── A code opened as a link never connects by itself (product rule 1) ─────────────────────
  const connectedCount = async () => (await read(A, 'realtime')).log.filter((l) => l.includes('notification connected')).length;
  async function agrimToken(minLeft = 25) {
    if ((await A.getByTestId('meet').count()) === 0) await A.getByTestId('meet-toggle').click();
    const m = await until(A, 'meet', (x) => Boolean(x.code.link) && x.code.secondsLeft >= minLeft, 'Agrim live code', 70000);
    return decodeURIComponent(m.value.code.link.split('/c/')[1]);
  }
  async function onboardNew(ctx, name) {
    const page = await signIn(ctx, name.toLowerCase(), 'new', 'needsOnboarding');
    await page.getByTestId('onb-name').fill(name);
    await page.getByTestId('onb-adult').click();
    await page.getByTestId('onb-name-next').click();
    await until(page, 'session', (s) => s.status === 'ready' && s.profile, `${name} profile created`);
    await page.getByTestId('onb-sentence').fill('I have raised two seed rounds and I know a lot of angel investors in Toronto.');
    await page.getByTestId('onb-sentence-next').click();
    await until(page, 'onb-tags', (t) => t.tags.length > 0 && !t.drafting, `${name} tags drafted`, 15000);
    await page.getByTestId('onb-finish').click();
    await until(page, 'session', (s) => s.profile?.tags?.length, `${name} sentence and tags saved`);
    return page;
  }
  const pressTitle = 'Connect with them?';
  /** Agrim's harness is asked, and says yes. */
  async function agrimSaysYes(name) {
    await until(A, 'meet', (m) => m.ask?.title === `${name} scanned your code`, `Agrim is asked about ${name}`, 30000);
    await A.getByTestId('meet-ask-yes').click();
  }

  await check(`link: /c/<live code> connects after "Connect" and the owner's yes; "Not now" and a framed page do nothing`, async () => {
    await until(A, 'realtime', live, 'Agrim realtime live', 45000);
    const ctxL = await browser.newContext({ viewport: { width: 600, height: 900 } });
    const LH = await onboardNew(ctxL, 'Lina');
    const before = await connectedCount();
    // 1. Open the link signed in: "Connect" waits, nobody is asked.
    let token = await agrimToken();
    const L = await ctxL.newPage();
    watch(L, 'lina');
    await L.goto(`${base}/c/${encodeURIComponent(token)}`, { waitUntil: 'domcontentloaded' });
    await L.getByRole('button', { name: 'Connect', exact: true }).waitFor({ timeout: 20000 });
    await L.getByText(pressTitle).waitFor();
    await L.waitForTimeout(3000);
    if ((await connectedCount()) !== before) throw new Error('connected without "Connect"');
    // 2. "Not now": goes to Network, connects nothing.
    await L.getByRole('button', { name: 'Not now', exact: true }).click();
    await L.waitForURL(/\/network/, { timeout: 15000 });
    await L.waitForTimeout(2000);
    if ((await connectedCount()) !== before) throw new Error('"Not now" connected');
    // 3. Framed (same site, signed in): an empty page, and the code still works.
    token = await agrimToken();
    await LH.evaluate((src) => {
      const f = document.createElement('iframe');
      f.id = 'framed';
      f.src = src;
      f.style.width = '420px';
      f.style.height = '700px';
      document.body.prepend(f);
    }, `${base}/c/${encodeURIComponent(token)}`);
    const frame = LH.frameLocator('#framed');
    await frame.locator('body').waitFor({ timeout: 15000 });
    await LH.waitForTimeout(6000);
    const framedSignedIn = await LH.evaluate(() => Object.keys(document.querySelector('#framed').contentWindow.localStorage).some((k) => k.endsWith('-auth-token')));
    const framedButtons = await frame.getByRole('button', { name: 'Connect', exact: true }).count();
    const framedTitle = await frame.getByText(pressTitle).count();
    if (framedButtons || framedTitle) throw new Error(`framed page offers to connect (${framedButtons} buttons)`);
    if ((await connectedCount()) !== before) throw new Error('the framed page connected');
    await LH.reload({ waitUntil: 'domcontentloaded' });
    const lina = await until(LH, 'network', (n) => n.status !== 'loading', 'Lina network');
    if (lina.value.bloom.people.length) throw new Error(`Lina has connections: ${lina.value.bloom.people.map((p) => p.firstName)}`);
    // 4. "Connect" asks, Agrim says yes, both see Connected.
    token = await agrimToken();
    await L.goto(`${base}/c/${encodeURIComponent(token)}`, { waitUntil: 'domcontentloaded' });
    await L.getByRole('button', { name: 'Connect', exact: true }).click();
    await L.getByRole('heading', { name: 'Waiting for their yes' }).waitFor({ timeout: 15000 });
    if ((await connectedCount()) !== before) throw new Error('connected without the owner');
    await agrimSaysYes('Lina');
    await L.waitForURL(/\/meet/, { timeout: 20000 });
    await L.getByText("You're connected with Agrim").waitFor({ timeout: 15000 });
    const agrim = await until(A, 'meet', (m) => m.connected?.title === "You're connected with Lina", 'Agrim sees Lina', 30000);
    await shot({ lina: L, linaHarness: LH }, '10-link');
    await ctxL.close();
    return {
      notNowConnected: false,
      framed: { signedIn: framedSignedIn, buttons: framedButtons, title: framedTitle },
      linaNetworkBeforeConnect: lina.value.bloom.people.length,
      afterConnect: { lina: "You're connected with Agrim", agrim: agrim.value.connected.title },
    };
  });

  await check('link kept while signed out: after sign up, the person is sent to "Connect"; nobody is asked by itself', async () => {
    await A.getByTestId('meet-close-connected').click().catch(() => undefined);
    const ctxK = await browser.newContext({ viewport: { width: 600, height: 900 } });
    const token = await agrimToken(40);
    const K0 = await ctxK.newPage();
    watch(K0, 'kofi');
    await K0.goto(`${base}/c/${encodeURIComponent(token)}`, { waitUntil: 'domcontentloaded' });
    // Signed out, the page of the code holds the ways in.
    await K0.getByRole('button', { name: 'Continue with email', exact: true }).waitFor({ timeout: 20000 });
    let kept = null;
    for (let i = 0; i < 40 && !kept; i += 1) {
      await K0.waitForTimeout(250);
      kept = await K0.evaluate(() => JSON.parse(window.localStorage.getItem('meshfolk-local:pending-connect') ?? 'null')?.claim ?? null);
    }
    if (!kept) throw new Error('no claim was kept');
    await K0.close();
    const before = await connectedCount();
    const K = await onboardNew(ctxK, 'Kofi');
    // The harness records navigation instead of doing it: the session asks to go to /c/<token>.
    const navLog = await until(K, 'nav-log', (l) => l.some((x) => x.startsWith('replace /c/')), 'sent to the page of the code', 15000);
    await K.waitForTimeout(2000);
    if ((await connectedCount()) !== before) throw new Error('the kept code connected by itself');
    const target = navLog.value.find((x) => x.startsWith('replace /c/')).slice('replace '.length);
    await K.goto(`${base}${target}`, { waitUntil: 'domcontentloaded' });
    await K.getByRole('button', { name: 'Connect', exact: true }).waitFor({ timeout: 20000 });
    await K.getByRole('button', { name: 'Not now', exact: true }).click();
    await K.waitForURL(/\/network/, { timeout: 15000 });
    await K.waitForTimeout(1500);
    if ((await connectedCount()) !== before) throw new Error('"Not now" connected');
    await ctxK.close();
    return { kept: Boolean(kept), sentTo: target.replace(/\/c\/.{6}.*/, '/c/<token>'), connected: false };
  });

  await check('leave: after Sam leaves the group chat he hears nothing on it, and it reopens read only', async () => {
    await S.reload({ waitUntil: 'domcontentloaded' });
    await until(S, 'session', (s) => s.status === 'ready', 'Sam ready');
    await until(S, 'realtime', live, 'Sam realtime live', 45000);
    await S.getByTestId('chat-open-0').click();
    const group = await until(S, 'chat', (c) => c.status === 'ready' && c.menu, 'Sam in the group chat');
    if (!group.value.header.title.includes('Agrim')) throw new Error(`chat-open-0 is not the group chat: ${group.value.header.title}`);
    const chatId = (await S.getByText(/^Chat [0-9a-f-]{36}$/).first().textContent()).slice('Chat '.length);
    await S.getByTestId('chat-leave').click();
    await until(S, 'nav-log', (l) => l[0]?.startsWith('back'), 'Sam leaves and goes back');
    const left = await until(S, 'chat', (c) => c.composer === null, 'Sam reads only');
    // Priya types in the chat: Sam, still on the page, must not see it.
    await P.getByTestId('chat-open-0').click();
    await until(P, 'chat', (c) => c.status === 'ready' && c.header.title.includes('Agrim'), 'Priya in the group chat');
    const priyaTyping = async () => {
      const heard = [];
      for (let i = 0; i < 8; i += 1) {
        await P.getByTestId('chat-input').pressSequentially('x', { delay: 50 });
        const s = await read(S, 'chat');
        if (s.typing) heard.push(s.typing);
        await S.waitForTimeout(500);
      }
      await P.getByTestId('chat-input').fill('');
      return heard;
    };
    const heard = await priyaTyping();
    if (heard.length) throw new Error(`Sam (left) still hears typing: ${JSON.stringify(heard[0])}`);
    // Reopened read only after a reload: no composer, no menu, no More, the count without Sam,
    // and still nothing heard (no channel joined).
    await S.reload({ waitUntil: 'domcontentloaded' });
    await until(S, 'session', (s) => s.status === 'ready', 'Sam ready again');
    await S.getByTestId('open-href').fill(`/chat/${chatId}`);
    await S.getByTestId('open-href-go').click();
    const reopened = await until(S, 'chat', (c) => c.status === 'ready', 'reopened');
    const r = reopened.value;
    if (r.composer || r.menu || r.header.onMore) throw new Error(`reopened with controls: ${JSON.stringify({ composer: r.composer, menu: Boolean(r.menu), onMore: r.header.onMore })}`);
    const heardAgain = await priyaTyping();
    if (heardAgain.length) throw new Error('Sam (left) hears typing after reopening');
    const priyaSubtitle = (await read(P, 'chat')).header.subtitle;
    return {
      afterLeave: { composer: left.value.composer, menu: left.value.menu, onMore: left.value.header.onMore ?? null, subtitle: left.value.header.subtitle },
      reopened: { composer: r.composer, menu: r.menu, onMore: r.header.onMore ?? null, subtitle: r.header.subtitle },
      othersSee: priyaSubtitle,
      typingHeard: heard.length + heardAgain.length,
    };
  });

  // ── The cache and the offline queue belong to one person ──────────────────────────────────
  await check('cache owner: another person\'s session in storage gets none of Agrim\'s cache or queued message', async () => {
    const agrimId = (await read(A, 'session')).userId;
    const priyaId = (await read(P, 'session')).userId;
    await A.getByTestId('chat-open-0').click();
    await until(A, 'chat', (c) => c.status === 'ready', 'Agrim chat ready');
    await ctxA.setOffline(true);
    await until(A, 'session', (s) => s.online === false, 'Agrim offline');
    const text = 'Queued by Agrim, must never be sent';
    await A.getByTestId('chat-input').fill(text);
    await A.getByTestId('chat-send').click();
    await until(A, 'queue', (q) => q.some((m) => m.key === 'send_message' && m.paused), 'queued');
    await A.waitForTimeout(2000); // the cache is written at most once a second, the queue at once
    const saved = await A.evaluate(() => {
      const c = JSON.parse(window.localStorage.getItem('meshfolk-query-cache') ?? 'null');
      const q = JSON.parse(window.localStorage.getItem('meshfolk-offline-queue') ?? 'null');
      return { owner: c?.owner, queueOwner: q?.owner, queued: q?.items?.length ?? 0, queries: c?.clientState?.queries?.length ?? 0 };
    });
    if (saved.owner !== agrimId || saved.queueOwner !== agrimId || saved.queued < 1) throw new Error(`stored cache not Agrim's with the queue: ${JSON.stringify(saved)}`);
    // The session changes while the app is not running: put Priya's stored session in place
    // of Agrim's, close the app (still offline, so nothing was sent), then start it online.
    const priyaSession = await P.evaluate(() => {
      const key = Object.keys(window.localStorage).find((k) => k.startsWith('sb-') && k.endsWith('-auth-token'));
      return { key, value: window.localStorage.getItem(key) };
    });
    await A.evaluate(({ key, value }) => window.localStorage.setItem(key, value), priyaSession);
    await A.close();
    await ctxA.setOffline(false);
    A = await ctxA.newPage();
    A.setDefaultTimeout(15000);
    watch(A, 'agrim-device');
    await A.goto(harness(), { waitUntil: 'domcontentloaded' });
    const now = await until(A, 'session', (s) => s.status === 'ready', 'ready as the stored person');
    if (now.value.userId !== priyaId) throw new Error(`session is ${now.value.userId}, not Priya`);
    await A.waitForTimeout(3000);
    const queue = await read(A, 'queue');
    const after = await A.evaluate((id) => {
      const c = JSON.parse(window.localStorage.getItem('meshfolk-query-cache') ?? 'null');
      const keys = (c?.clientState?.queries ?? []).map((q) => JSON.stringify(q.queryKey));
      const saved = window.localStorage.getItem('meshfolk-offline-queue');
      return { owner: c?.owner ?? null, savedQueue: saved, agrimKeys: keys.filter((k) => k.includes(id)) };
    }, agrimId);
    if (after.savedQueue) throw new Error(`Agrim's queue is still on the device: ${after.savedQueue}`);
    if (queue.length) throw new Error(`queue restored: ${JSON.stringify(queue)}`);
    if (after.agrimKeys.length || (after.owner && after.owner !== priyaId)) throw new Error(`Agrim's cache came back: ${JSON.stringify(after)}`);
    // The queued message never reaches the chat (Priya is in it).
    await P.getByTestId('chat-open-0').click();
    await until(P, 'chat', (c) => c.status === 'ready', 'Priya chat ready');
    await P.waitForTimeout(5000);
    const seen = withText(await read(P, 'chat'), text).length;
    if (seen) throw new Error('Agrim\'s queued message was sent');
    return { before: saved, afterReload: { session: 'Priya', queue: queue.length, ...after }, messageSent: false };
  });
} finally {
  const failedCalls = apiCalls
    .filter((c) => c.status !== null && c.status >= 400)
    .map(({ who, at, method, url, status }) => ({ who, t: ((at - t0) / 1000).toFixed(1), method, status, url: url.slice(0, 200) }));
  writeFileSync(`${out}/results.json`, JSON.stringify({ world, results, consoleErrors, failedCalls }, null, 2));
  writeFileSync(`${out}/run.log`, lines.join('\n'));
  const failed = results.filter((r) => !r.ok);
  say(`${results.length - failed.length} passed, ${failed.length} failed. Console errors: ${consoleErrors.length}`);
  for (const e of consoleErrors.slice(0, 20)) say(`  console: ${e}`);
  await browser.close();
  process.exitCode = failed.length ? 1 : 0;
}
