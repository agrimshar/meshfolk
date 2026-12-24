// App flows shared by the steps of done-means.mjs: sign up and onboarding, the live code,
// a camera scan, the tabs, search, chats. Each one drives the UI only.
import { writeFileSync } from 'node:fs';

import { decodeQr, writeY4m } from './camera.mjs';
import { sleep, waitFor } from './person.mjs';

/** "react-native" -> "React native" (src/lib/tags.ts formatTag). */
export const formatTag = (t) => {
  const s = t.replace(/-/g, ' ');
  return s.charAt(0).toUpperCase() + s.slice(1);
};

export const tab = (p, name) => p.page.getByRole('tab', { name: new RegExp(`^${name}`) }).filter({ visible: true });

/** True when the Inbox tab carries its dot ("Inbox, new"). */
export async function inboxDot(p) {
  return (await p.page.getByRole('tab', { name: 'Inbox, new', exact: true }).filter({ visible: true }).count()) > 0;
}

/** "I'm 18 or older", on whichever screen asks for it; nothing where it is ticked already or not asked. */
export async function tickAdult(p) {
  const box = p.role('checkbox', "I'm 18 or older");
  if ((await box.count()) > 0 && !(await box.first().isChecked())) await p.tap(box, "I'm 18 or older");
}

/** From the ways in (Sign in, or the page of a scanned code) to a new account with an email. Ends on the name step. */
export async function createAccount(p) {
  await tickAdult(p);
  await p.tap(p.button('Continue with email'), 'Continue with email');
  if (!(await waitFor(async () => (await p.seen('Create your account')) || (await p.seen('Sign in with email'))))) {
    throw new Error(`Continue with email: at ${p.path()}`);
  }
  // Someone who just scanned a code is asked to make an account first.
  if (await p.seen('Sign in with email')) await p.tap(p.button('New here? Create an account'), 'Create an account');
  await p.waitSeen('Create your account');
  await p.fill('Email', p.email);
  await p.fill('Password', p.password);
  await p.tap(p.button('Create account'), 'Create account');
  if (!(await waitFor(async () => p.path() === '/name', { timeout: 30000 }))) {
    throw new Error(`after Create account: expected /name, at ${p.path()}`);
  }
}

/**
 * Sign up through the email screen and finish onboarding. Ends on Meet, the guided tour
 * skipped (keepTour: left on screen).
 * want: stored tags that must be on the profile; drop: tags that must not be.
 */
export async function signUpAndOnboard(p, { sentence, want = [], drop = [] }, R, { keepTour = false } = {}) {
  await p.goto('/', { ready: () => p.seen('Continue with email') });
  await R.shot(p.page, `${p.label}-sign-in`);
  await createAccount(p);
  return onboard(p, { sentence, want, drop }, R, { keepTour });
}

/**
 * The guided tour: wait for its card, press "Skip tour" ("Got it" on a part of one step, "Done" on
 * the last one), wait until it is gone. Returns the step it showed ("1 of 2 Your code"), or null when no tour came
 * before the timeout or before the person left the tab roots (a kept code goes on to /c/<token>).
 */
export async function skipTour(p, { timeout = 10000 } = {}) {
  const onTabRoot = () => ['/meet', '/network', '/inbox'].includes(p.path());
  let shown = null;
  await waitFor(async () => !onTabRoot() || Boolean((shown = await p.tourStep())), { timeout });
  if (!shown || !onTabRoot()) return shown;
  await p.page.locator('[data-testid="tour-card"]').getByRole('button', { name: /^(Skip tour|Got it|Done)$/ }).click();
  if (!(await waitFor(async () => !(await p.tourStep()), { timeout: 5000 }))) throw new Error('the tour did not close');
  // The profile cache reaches storage at most 1 s later; a reload before that shows onboarding.
  await sleep(1500);
  return shown;
}

/** profiles.tour_done_at of the signed-in person (get_my_profile), or null. */
export async function tourDoneAt(p) {
  const s = await p.session();
  const res = await fetch(`${p.env.supabaseUrl}/rest/v1/rpc/get_my_profile`, {
    method: 'POST',
    headers: { apikey: p.env.anonKey, Authorization: `Bearer ${s.accessToken}`, 'Content-Type': 'application/json' },
    body: '{}',
  });
  const body = await res.json();
  return body?.tour_done_at ?? null;
}

/**
 * From the name step to the end. Ends on Meet, where the guided tour starts: it is skipped here
 * (p.firstTour keeps the step it showed first). A kept code link goes to /c/<token> right after the
 * name: then this returns null, and the sentence and the tags come once they have met (about()).
 */
export async function onboard(p, { sentence, want = [], drop = [] }, R, { keepTour = false } = {}) {
  await p.waitSeen('What should people call you?');
  await p.fill('First name', p.name);
  await p.tap(p.button('Continue'), 'Continue');
  if (!(await waitFor(async () => p.path() === '/sentence' || p.path().startsWith('/c/'), { timeout: 30000 }))) {
    throw new Error(`after the name: expected /sentence or /c/, at ${p.path()}`);
  }
  if (p.path() !== '/sentence') return null;
  const have = await about(p, { sentence, want, drop }, R, { end: '/meet' });
  if (!keepTour) p.firstTour = await skipTour(p);
  return have;
}

/** "What can people come to you for?" and the tags, from /sentence to `end`. Returns the tags' labels. */
export async function about(p, { sentence, want = [], drop = [] }, R, { end }) {
  await p.fill('What can people come to you for', sentence);
  await p.tap(p.button('Continue'), 'Continue');
  if (!(await waitFor(async () => p.path() === '/tags'))) throw new Error(`expected /tags, at ${p.path()}`);
  // Tags show at once from the local draft (AI is off until the person says yes).
  const chips = () => p.page.getByRole('button', { name: /^Remove / }).filter({ visible: true }).evaluateAll((els) => els.map((e) => e.getAttribute('aria-label').slice(7)));
  await waitFor(async () => (await chips()).length > 0, { timeout: 10000 });
  await sleep(800);
  let have = await chips();
  for (const t of drop) {
    if (have.includes(formatTag(t))) {
      await p.tap(p.button(`Remove ${formatTag(t)}`), `Remove ${t}`);
      await sleep(300);
    }
  }
  for (const t of want) {
    have = await chips();
    if (!have.includes(formatTag(t))) {
      await p.tap(p.button('Add a tag'), 'Add a tag');
      await p.fill('Tag', t);
      await p.tap(p.page.getByRole('dialog').getByRole('button', { name: 'Add tag', exact: true }), 'Add tag');
      await waitFor(async () => (await chips()).includes(formatTag(t)), { timeout: 8000 });
    }
  }
  have = await chips();
  await R.shot(p.page, `${p.label}-onboarding-tags`);
  await p.tap(p.button('Looks right'), 'Looks right');
  if (!(await waitFor(async () => p.path() === end, { timeout: 30000 }))) {
    throw new Error(`after Looks right: expected ${end}, at ${p.path()}`);
  }
  return have;
}

/**
 * The email form, on "Sign in with email". On a phone that nobody signed in on yet it opens on
 * "Create your account".
 */
export async function emailSignInForm(p) {
  if (!(await waitFor(async () => (await p.seen('Create your account')) || (await p.seen('Sign in with email'))))) {
    throw new Error(`no email form: at ${p.path()}`);
  }
  if (await p.seen('Create your account')) await p.tap(p.button('Have an account? Sign in'), 'Have an account? Sign in');
  await p.waitSeen('Sign in with email');
}

/** Sign in through the email screen (a returning person). */
export async function signIn(p) {
  await p.goto('/', { ready: () => p.seen('Continue with email') });
  await p.tap(p.button('Continue with email'), 'Continue with email');
  await emailSignInForm(p);
  await p.fill('Email', p.email);
  await p.fill('Password', p.password);
  await p.tap(p.button('Sign in'), 'Sign in');
  if (!(await waitFor(async () => !['/email', '/sign-in', '/'].includes(p.path()), { timeout: 30000 }))) {
    throw new Error(`sign in did not leave ${p.path()}`);
  }
}

/** Seconds left on my code ("New code in 42s"), or null. */
export async function secondsLeft(p) {
  const t = await p.page.getByText(/^New code in \d+s$/).filter({ visible: true }).first().textContent({ timeout: 2000 }).catch(() => null);
  const m = t && /(\d+)s$/.exec(t);
  return m ? Number(m[1]) : null;
}

/**
 * Wait until the owner's code on Meet has at least `minLeft` seconds, screenshot it and
 * decode it. Returns { link, token, png, left }.
 */
export async function readLiveCode(owner, { minLeft = 35, file } = {}) {
  if (owner.path() !== '/meet') await owner.goto('/meet');
  const img = owner.page.getByRole('img', { name: 'Your meshfolk code' }).filter({ visible: true }).first();
  await img.waitFor({ state: 'visible', timeout: 20000 });
  for (let i = 0; i < 80; i++) {
    const left = await secondsLeft(owner);
    if (left !== null && left >= minLeft) break;
    await sleep(1000);
  }
  await sleep(500); // the fade between codes
  const png = await img.screenshot();
  if (file) writeFileSync(file, png);
  const link = decodeQr(png);
  if (!link) throw new Error(`${owner.name}'s code on Meet did not decode`);
  const token = /\/c\/([^/?#]+)/.exec(link)?.[1] ?? null;
  return { link, token, png, left: await secondsLeft(owner) };
}

export async function videoOn(p) {
  return p.page.evaluate(() => {
    const v = document.querySelector('video');
    return !!v && v.readyState >= 2 && v.videoWidth > 0;
  });
}

/**
 * The scanner opens Scan (from wherever they are: Meet tab, then Scan) and points the fake
 * camera at the owner's live code. The scanner stays open with a card that says who it was
 * (p.closePopups() leaves it). Returns { link, ms (camera on -> card), taps }.
 */
export async function scanCode(scanner, owner, camFile, { expect = 'connected', measure = false } = {}) {
  const code = await readLiveCode(owner);
  writeY4m(camFile, code.png);
  const run = async () => {
    if (scanner.path() !== '/meet') await scanner.tap(tab(scanner, 'Meet'), 'Meet tab');
    await scanner.waitSeen('Scan');
    await scanner.tap(scanner.button('Scan'), 'Scan');
    if (!(await waitFor(() => videoOn(scanner), { timeout: 15000 }))) throw new Error(`${scanner.name}'s camera did not start (path ${scanner.path()})`);
  };
  const taps = measure ? await scanner.measure('Scan someone', run) : (await run(), null);
  const t0 = Date.now();
  let ms = null;
  if (expect === 'connected') {
    const ok = await waitFor(() => scanner.seen(`You're connected with ${owner.name}`), { timeout: 20000, step: 50 });
    ms = Date.now() - t0;
    writeY4m(camFile, null);
    if (!ok) throw new Error(`${scanner.name} never saw "You're connected with ${owner.name}" (path ${scanner.path()})`);
  } else if (expect === 'already') {
    const ok = await waitFor(() => scanner.seen(`You're already connected with ${owner.name}`), { timeout: 20000, step: 50 });
    ms = Date.now() - t0;
    writeY4m(camFile, null);
    if (!ok) throw new Error(`${scanner.name} never saw "You're already connected with ${owner.name}" (path ${scanner.path()})`);
  } else {
    const ok = await waitFor(() => scanner.seen('That code has expired'), { timeout: 20000, step: 100 });
    ms = Date.now() - t0;
    writeY4m(camFile, null);
    if (!ok) throw new Error(`${scanner.name} never saw "That code has expired" (path ${scanner.path()})`);
  }
  return { ...code, ms, taps };
}

/** Type into the network search bar (one tap on it, then typing). An earlier ask is cancelled first. */
export async function search(p, text, { clearFirst = true } = {}) {
  const box = p.role('textbox', 'Search your network');
  if (clearFirst && (await box.count()) > 0 && (await box.first().inputValue()) !== '') {
    // The open Network bar has Cancel (clears the text and closes the bar), not a clear button.
    const cancel = p.button('Cancel');
    if ((await cancel.count()) > 0) await cancel.first().click();
    await sleep(300);
  }
  await p.tap(box, 'Search bar');
  await p.page.keyboard.type(text, { delay: 20 });
}

/** Open a tab root by tapping its tab. */
export async function openTab(p, name) {
  await p.tap(tab(p, name), `${name} tab`);
  await waitFor(async () => p.path().startsWith(`/${name.toLowerCase()}`), { timeout: 10000 });
}

/** The visible composer: type and send one message. */
export async function sendMessage(p, text) {
  const box = p.role('textbox', 'Message');
  await box.first().click();
  // A new direct chat starts with a drafted hello in the composer: replace it.
  await box.first().fill('');
  await box.first().pressSequentially(text, { delay: 5 });
  await p.tap(p.button('Send'), 'Send');
}

/** The newest visible bubble texts, as seen on screen. */
export async function chatHas(p, text, timeout = 15000) {
  return waitFor(() => p.seen(text), { timeout });
}

/** The texts of the dialogs on screen now. */
export async function dialogTexts(p) {
  const texts = await p.page.getByRole('dialog').filter({ visible: true }).allInnerTexts().catch(() => []);
  return texts.map((t) => t.replace(/\s+/g, ' ').trim());
}

/**
 * A watch for popups after an action: the dialogs that appear within ms and were not on
 * screen before it (`before`, from dialogTexts; a popup that is closing is not new).
 */
export async function dialogsWithin(p, ms = 1500, before = []) {
  const end = Date.now() + ms;
  const seen = new Set();
  while (Date.now() < end) {
    for (const t of await dialogTexts(p)) if (!before.includes(t)) seen.add(t.slice(0, 120));
    await sleep(100);
  }
  return [...seen];
}
