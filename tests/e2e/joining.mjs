// Joining, end to end in a browser: two people who meet, and one who forgot a password. Needs the
// local stack (with its mail inbox) and `npm run web`; makes accounts of its own; about 3 minutes.
//   node tests/e2e/joining.mjs --out=<dir> [--base=http://localhost:8081] [--only=<part>,...]
//
// Parts: first   Olga joins alone: 18, name and monster, topics, tags, the two hints on Meet.
//        scan    Jon opens Olga's code signed out. Only a first name stands before "Connect";
//                counts his taps, keys and seconds (before: 11 taps, 97 keys, 50 s). The sentence
//                and the tags come after, then the search hint. Nothing is asked twice.
//        errors  Every button that cannot go on says why; a wrong password, with both ways out; a
//                slip in the address; offline.
//        account "Use another account" on the name step: a scanned code, the name and the monster stay.
//        forgot  "Forgot password?" with the code from the email.
//        confirm The server asks for a confirmed address (as hosted may), with the emails of
//                supabase/templates: Mia scans a code, types the code from her email, and still
//                connects. Starts a second auth server of its own (Docker).
//        edges   The keyboard of a phone comes up while someone types; the phone goes offline and
//                back; tags go and come with the keyboard; the browser's Back after the last step.
//        keys    A whole sign-up with the keyboard alone, focus on the title of each step.
//        shots   Every screen, light and dark, 390x844 and 320x568, and 200% text at 320.
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import http from 'node:http';
import path from 'node:path';

import { chromium } from 'playwright';

import { lookOf, lookWords } from '../../src/lib/look.ts';
import { defaultOutDir, parseArgs, readEnv, repoRoot } from './lib/env.mjs';
import { createAccount, emailSignInForm, readLiveCode, signIn, skipTour, tab, tickAdult, tourDoneAt } from './lib/flows.mjs';
import { Person, sleep, waitFor } from './lib/person.mjs';
import { createReport, expect } from './lib/report.mjs';

const args = parseArgs();
const base = String(args.base ?? process.env.MESHFOLK_WEB_URL ?? 'http://localhost:8081').replace(/\/$/, '');
const MAIL = String(args.mail ?? 'http://127.0.0.1:55324');
const stamp = Date.now().toString(36);
const R = createReport(path.resolve(String(args.out ?? defaultOutDir(stamp))));
const env = readEnv();
const only = args.only ? String(args.only).split(',') : null;
const part = (name) => !only || only.includes(name);
const browser = await chromium.launch();
const people = [];

async function person(name, options = {}) {
  const email = `joining-${stamp}.${name.toLowerCase()}@meshfolk.test`;
  const p = await new Person({ browser, name, email, password: 'meshfolk-dev', base, env, scale: 1, ...options }).open();
  people.push(p);
  return p;
}

const at = (p, pathname, timeout = 20000) => waitFor(() => p.path() === pathname, { timeout });
const card = (p) => p.page.locator('[data-testid="tour-card"]').filter({ visible: true });
const label = (p) => p.page.evaluate(() => document.activeElement?.getAttribute('aria-label') ?? '');
const focused = (p) => p.page.evaluate(() => document.activeElement?.textContent || document.activeElement?.getAttribute('aria-label') || document.activeElement?.tagName);

/** The digits in the newest email to `to`: written in it, or worked out from its link (the stack's own template has only the link). */
async function mailCode(to, after) {
  const message = await waitFor(async () => {
    const list = await (await fetch(`${MAIL}/api/v1/search?query=${encodeURIComponent(`to:${to}`)}`)).json();
    return list.messages?.find((m) => Date.parse(m.Created) >= after);
  });
  expect(message, `no email to ${to}`);
  const { HTML } = await (await fetch(`${MAIL}/api/v1/message/${message.ID}`)).json();
  const written = />\s*(\d{6,8})\s*</.exec(HTML)?.[1];
  if (written) return written;
  const hash = /token=(?:pkce_)?([0-9a-f]{56})/.exec(HTML)?.[1];
  for (let n = 0; hash && n < 1e6; n++) {
    const code = String(n).padStart(6, '0');
    if (createHash('sha224').update(to + code).digest('hex') === hash) return code;
  }
  throw new Error('no code and no link in the email');
}

let olga;
if (part('first') || part('scan') || part('account') || part('confirm')) {
  olga = await person('Olga');
  await R.check('Olga joins alone: 18, email, a name and a monster, topics, tags', async () => {
    await olga.goto('/', { ready: () => olga.seen('Continue with email') });
    await createAccount(olga);
    const monster = olga.page.getByRole('button', { name: /^Another monster/ });
    const before = await monster.getAttribute('aria-label');
    await olga.tap(monster, 'another monster');
    expect((await monster.getAttribute('aria-label')) !== before, 'the monster did not change');
    const shown = await monster.getAttribute('aria-label');
    expect((await olga.role('checkbox', "I'm 18 or older").count()) === 0, 'asked for 18 twice');
    await olga.fill('First name', '  Olga ');
    await olga.tap(olga.button('Continue'));
    expect(await at(olga, '/sentence'), `at ${olga.path()}`);
    await olga.tap(olga.role('checkbox', 'Cooking'));
    await olga.tap(olga.role('checkbox', 'Fixing things'));
    const field = olga.page.getByLabel('What can people come to you for', { exact: true });
    expect((await field.inputValue()) === 'Come to me for cooking and fixing things.', await field.inputValue());
    await olga.tap(olga.button('Continue'));
    expect(await at(olga, '/tags'), `at ${olga.path()}`);
    // Her sentence is made of topics: nothing to ask an AI about.
    expect(!(await olga.seen('No thanks')), 'the AI question came without words of her own');
    await olga.tap(olga.button('Add Hiring'));
    await olga.tap(olga.button('Looks right'));
    expect(await at(olga, '/meet'), `at ${olga.path()}`);
    const me = (await olga.rpc('get_my_profile')).body;
    expect(me.first_name === 'Olga' && shown === `Another monster. Now: ${lookWords(lookOf(me.avatar, me.wears))}` && me.adult_confirmed_at, JSON.stringify(me));
    expect(me.tags.join() === 'cooking,fixing-things,hiring' && me.ai_enabled === null, JSON.stringify(me));
    return `${me.bio} ${me.tags.join(', ')}, ${shown.slice(22)}`;
  });
  await R.check('two hints on Meet, once, and never again after a reload', async () => {
    expect(await waitFor(() => card(olga).count()), 'no hint');
    // It is measured first, and nobody can see it or press it until it stands at its place.
    expect(await waitFor(() => card(olga).evaluate((el) => getComputedStyle(el).pointerEvents !== 'none')), 'the hint cannot be pressed');
    expect(/1 of 2\s+Your code/.test(await card(olga).innerText()), await card(olga).innerText());
    // It comes up where it stays: it does not travel over the screen while it fades in.
    const first = (await card(olga).boundingBox()).y;
    await sleep(700);
    const stays = (await card(olga).boundingBox()).y;
    expect(Math.abs(first - stays) < 2, `the hint came up at ${Math.round(first)} and went to ${Math.round(stays)}`);
    await olga.tap(card(olga).getByRole('button', { name: 'Next' }));
    expect(/2 of 2\s+Scan theirs/.test(await card(olga).innerText()), await card(olga).innerText());
    await olga.tap(card(olga).getByRole('button', { name: 'Done' }));
    expect(await waitFor(async () => (await card(olga).count()) === 0), 'still there');
    expect(await waitFor(() => tourDoneAt(olga)), 'the server does not know');
    await tab(olga, 'Network').click();
    await sleep(1800);
    expect((await card(olga).count()) === 0, 'a hint on an empty Network, where there is nothing to point at');
    await olga.goto('/meet', { ready: () => olga.seen('Scan') });
    await sleep(2000);
    expect((await card(olga).count()) === 0, 'the hints came again');
  });
}

if (part('scan')) {
  const jon = await person('Jon');
  const { token } = await readLiveCode(olga, { minLeft: 30 });
  let keys = 0;
  const type = async (label, text) => {
    await jon.page.getByLabel(label, { exact: true }).filter({ visible: true }).first().pressSequentially(text);
    keys += text.length;
  };
  await jon.goto(`/c/${token}`, { ready: () => jon.seen('Continue with email') });
  await R.shot(jon.page, 'scan-page');
  let start;
  await R.check('Jon scans, signed out: only a first name stands before Connect', async () => {
    start = Date.now();
    const taps = await jon.measure('scan to connect', async () => {
      await tickAdult(jon);
      await jon.tap(jon.button('Continue with email'), 'Continue with email');
      expect(await jon.waitSeen('Create your account'), 'a scan does not open on making an account');
      // The email field has the focus already; Return goes on to the password and sends the form.
      await type('Email', jon.email);
      await jon.page.keyboard.press('Enter');
      await type('Password', jon.password);
      await jon.page.keyboard.press('Enter');
      expect(await at(jon, '/name'), `at ${jon.path()}`);
      expect(await jon.seen('Then you can connect.'), 'nothing says what comes next');
      await R.shot(jon.page, 'scan-name');
      // One thing to type, with Olga standing there: the field has the focus already.
      expect(await waitFor(async () => (await focused(jon)) === 'First name'), `focus on ${await focused(jon)}`);
      await jon.page.keyboard.type('Jon');
      keys += 3;
      await jon.page.keyboard.press('Enter');
      expect(await waitFor(() => jon.path() === `/c/${token}`), `after the name: ${jon.path()}`);
      await jon.tap(jon.button('Connect'), 'Connect');
    });
    expect(await jon.waitSeen('Waiting for their yes', 10000, { exact: false }).catch(() => true), 'not asked');
    const asked = (Date.now() - start) / 1000;
    expect(taps.length === 3, `${taps.length} taps: ${taps.join(', ')}`);
    await R.shot(jon.page, 'scan-asked');
    return `${taps.length} taps (${taps.join(', ')}), ${keys + 3} keys (${jon.email.length} of them the address), ${asked.toFixed(1)} s until Olga is asked`;
  });
  await R.check('Olga says yes; both are connected', async () => {
    expect(await olga.waitSeen('Jon scanned your code', 15000), 'Olga is not asked');
    await sleep(800);
    await olga.tap(olga.page.getByRole('dialog').getByRole('button', { name: 'Connect', exact: true }));
    expect(await jon.waitSeen("You're connected with Olga", 15000), `Jon at ${jon.path()}`);
    const seconds = (Date.now() - start) / 1000;
    await R.shot(jon.page, 'scan-connected');
    expect((await card(jon).count()) === 0, 'a hint over the popup');
    return `${seconds.toFixed(1)} s from the page to the connection`;
  });
  await R.check('only then: what can people come to you for, in two steps, then his people', async () => {
    await sleep(1500);
    expect(jon.path() !== '/sentence', 'the sentence came over the connection');
    await jon.closePopups();
    expect(await at(jon, '/sentence', 10000), `at ${jon.path()}`);
    expect((await jon.page.getByRole('progressbar').getAttribute('aria-valuemax')) !== '3', 'counts three steps');
    await R.shot(jon.page, 'after-sentence');
    await jon.fill('What can people come to you for', 'I repair old bicycles and teach people to ride in traffic.');
    await jon.tap(jon.button('Continue'));
    expect(await at(jon, '/tags'), `at ${jon.path()}`);
    expect(await jon.seen('Turn on the AI helper?'), 'the AI question is not asked for his own words');
    await jon.tap(jon.button('No thanks'));
    expect(await jon.waitGone('No thanks'), 'the question stays');
    await R.shot(jon.page, 'after-tags');
    await jon.tap(jon.button('Looks right'));
    expect(await at(jon, '/network'), `at ${jon.path()}`);
    const me = (await jon.rpc('get_my_profile')).body;
    expect(me.ai_enabled === false && me.tags.length > 0 && me.adult_confirmed_at, JSON.stringify(me));
    return `${me.bio} ${me.tags.join(', ')}`;
  });
  await R.check('the search bar is explained the first time there is one; the page in his network never comes back to the steps', async () => {
    await jon.closePopups();
    // One thing at a time: a card that asked something first makes the hint wait for the next visit.
    if (!(await waitFor(() => card(jon).count(), { timeout: 3000 }))) {
      await tab(jon, 'Inbox').click();
      await sleep(500);
      await tab(jon, 'Network').click();
      expect(await waitFor(() => card(jon).count(), { timeout: 5000 }), 'no hint');
    }
    expect(/Ask for help/.test(await card(jon).innerText()), await card(jon).innerText());
    await sleep(500);
    await R.shot(jon.page, 'search-hint');
    await jon.page.keyboard.press('Enter');
    expect(await waitFor(async () => (await card(jon).count()) === 0), `Enter does not close it (focus on ${await focused(jon)})`);
    await jon.goto('/network', { ready: () => jon.seen('All people') });
    await sleep(1800);
    expect(jon.path() === '/network' && (await card(jon).count()) === 0, `at ${jon.path()}`);
  });
  await R.check('the first request to answer is explained when it is there, not before', async () => {
    await tab(jon, 'Inbox').click();
    await sleep(1800);
    expect((await card(jon).count()) === 0, 'a hint with no request');
    const mutual = (await jon.session()).userId;
    const asked = await olga.rpc('create_intro_request', { p_mutual: mutual, p_message: 'Hi Jon, who could fix my bicycle?', p_tags: [] });
    expect(asked.status === 200, JSON.stringify(asked));
    await jon.goto('/inbox?segment=requests', { ready: () => jon.seen('Olga asks you') });
    expect(await waitFor(() => card(jon).count(), { timeout: 5000 }), 'no hint');
    expect(/Yours to answer/.test(await card(jon).innerText()), await card(jon).innerText());
    await sleep(500);
    await R.shot(jon.page, 'request-hint');
    await jon.tap(card(jon).getByRole('button', { name: 'Got it' }));
    expect(await waitFor(async () => (await card(jon).count()) === 0), 'Got it does not close it');
    expect(await jon.seen('Introduce someone'), 'the request is gone');
  });
}

if (part('account')) {
  const inputs = async (p) => ({
    name: await p.page.getByLabel('First name', { exact: true }).inputValue(),
    face: await p.page.getByRole('button', { name: /^Another monster/ }).getAttribute('aria-label'),
  });
  await R.check('"Use another account" after a scan: back to the page of the code, and the code, the name, the monster and the tick stay', async () => {
    await olga.goto('/meet');
    await sleep(1500);
    await olga.closePopups();
    const { token } = await readLiveCode(olga, { minLeft: 30 });
    const uli = await person('Uli');
    await uli.goto(`/c/${token}`, { ready: () => uli.seen('Continue with email') });
    await createAccount(uli);
    await uli.fill('First name', 'Uli');
    await uli.tap(uli.page.getByRole('button', { name: /^Another monster/ }), 'another monster');
    const typed = await inputs(uli);
    await uli.tap(uli.button('Use another account'));
    expect(await waitFor(() => uli.path() === `/c/${token}`), `at ${uli.path()}`);
    expect(await uli.waitSeen('Continue with email'), await uli.bodyText());
    expect(!(await uli.page.evaluate(() => Object.keys(localStorage).some((k) => /auth-token/.test(k)))), 'still signed in');
    await R.shot(uli.page, 'another-account');
    // The tick is there still (createAccount would tick it again).
    expect(await uli.role('checkbox', "I'm 18 or older").first().isChecked(), 'the tick is gone');
    uli.email = `joining-${stamp}.uli2@meshfolk.test`;
    await createAccount(uli);
    const kept = await inputs(uli);
    expect(JSON.stringify(kept) === JSON.stringify(typed), `${JSON.stringify(typed)} became ${JSON.stringify(kept)}`);
    await uli.tap(uli.button('Continue'));
    expect(await waitFor(() => uli.path() === `/c/${token}`), `at ${uli.path()}`);
    expect(await waitFor(() => uli.button('Connect').count()), 'no Connect');
  });
  await R.check('without a code it goes to Sign in, and Back does not open the steps', async () => {
    const ulf = await person('Ulf');
    await ulf.goto('/', { ready: () => ulf.seen('Continue with email') });
    await createAccount(ulf);
    await ulf.fill('First name', 'Ulf');
    await ulf.tap(ulf.button('Use another account'));
    expect(await at(ulf, '/sign-in'), `at ${ulf.path()}`);
    await ulf.page.goBack();
    await sleep(1000);
    expect(ulf.path() !== '/name', `Back opens ${ulf.path()}`);
  });
}

if (part('errors')) {
  const eve = await person('Eve');
  await R.check('no dead button: each says what is missing, in its own words', async () => {
    await eve.goto('/', { ready: () => eve.seen('Continue with email') });
    await eve.tap(eve.button('Continue with Google'));
    expect(await eve.waitSeen('Tick this first. meshfolk is for people who are 18 or older.'), 'Google without the tick says nothing');
    await eve.tap(eve.button('Continue with email'));
    expect(await eve.waitSeen('Create your account'), 'a phone that nobody used does not open on making an account');
    await eve.tap(eve.button('Have an account? Sign in'));
    await eve.waitSeen('Sign in with email');
    await eve.tap(eve.button('Sign in'));
    expect((await eve.waitSeen('Enter your email.')) && (await eve.seen('Enter your password.')), 'empty form');
    await eve.tap(eve.button('New here? Create an account'));
    await eve.fill('Email', eve.email);
    await eve.fill('Password', 'short');
    await eve.tap(eve.button('Create account'));
    expect((await eve.waitSeen('Use at least 8 characters.')) && (await eve.seen('Tick this first. meshfolk is for people who are 18 or older.')), 'short password and no tick');
    const password = eve.page.getByLabel('Password', { exact: true });
    await eve.tap(eve.button('Show password'));
    expect((await password.getAttribute('type')) !== 'password' && (await password.getAttribute('autocomplete')) === 'new-password', 'show password');
    await eve.fill('Password', eve.password);
    await tickAdult(eve);
    await eve.ctx.setOffline(true);
    await eve.tap(eve.button('Create account'));
    expect(await eve.waitSeen("Can't reach meshfolk right now. Check your connection, then try again."), 'offline');
    await R.shot(eve.page, 'offline');
    await eve.ctx.setOffline(false);
    await eve.tap(eve.button('Create account'));
    expect(await at(eve, '/name'), `at ${eve.path()}`);
    await eve.tap(eve.button('Continue'));
    expect(await eve.waitSeen('Type your first name.'), 'no name');
    expect((await eve.page.evaluate(() => document.activeElement?.tagName)) === 'INPUT', 'the field is not focused');
    await eve.fill('First name', 'Eve');
    await eve.tap(eve.button('Continue'));
    expect(await at(eve, '/sentence'), `at ${eve.path()}`);
    await eve.tap(eve.button('Continue'));
    expect(await eve.waitSeen('Tap one or two, or write a sentence.'), 'nothing to go on');
    expect(await eve.seen('It waits in Your profile.'), 'Later does not say where it waits');
    await eve.tap(eve.button('Later'));
    expect(await at(eve, '/meet'), `Later goes to ${eve.path()}`);
    // Kept for useAboutAgain: asked once more, another day.
    const later = await eve.page.evaluate(() => JSON.parse(localStorage.getItem('meshfolk-local:about-later') ?? 'null'));
    expect(later?.at > 0 && later.shown === null && !later.over, JSON.stringify(later));
  });
  await R.check('a new sign-in goes to the steps no more; a wrong password reads the same as an unknown address, with both ways out under it', async () => {
    await eve.goto('/meet', { ready: () => eve.seen('Scan') });
    await sleep(1500);
    expect(eve.path() === '/meet', `at ${eve.path()}`);
    const other = await person('Eve2');
    await other.goto('/', { ready: () => other.seen('Continue with email') });
    await other.tap(other.button('Continue with email'));
    await emailSignInForm(other);
    for (const email of [eve.email, `nobody-${stamp}@meshfolk.test`]) {
      await other.fill('Email', email);
      await other.fill('Password', 'not this one');
      await other.tap(other.button('Sign in'));
      expect(await other.waitSeen("That email and password don't match."), email);
      expect((await other.button('New here? Create an account').count()) === 1 && (await other.seen('Forgot password?')), 'the two ways out');
      expect(await waitFor(async () => (await focused(other)) === 'Password'), `focus on ${await focused(other)}`);
      await other.fill('Password', 'x');
    }
    await R.shot(other.page, 'mismatch');
    await other.tap(other.button('New here? Create an account'));
    const kept = await other.page.getByLabel('Password', { exact: true }).inputValue();
    expect((await other.waitSeen('Create your account')) && kept === 'x', `the password is gone: "${kept}"`);
  });
  await R.check('a slip in the address is asked about once, and never stands in the way', async () => {
    const sam = await person('Slip');
    await sam.goto('/', { ready: () => sam.seen('Continue with email') });
    await tickAdult(sam);
    await sam.tap(sam.button('Continue with email'));
    await sam.fill('Email', `slip-${stamp}@gmial.com`);
    await sam.fill('Password', 'short');
    await sam.tap(sam.button('Create account'));
    expect(await sam.waitSeen('Did you mean gmail.com?'), 'not asked');
    await R.shot(sam.page, 'slip');
    await sam.tap(sam.button('Did you mean gmail.com?'));
    const email = await sam.page.getByLabel('Email', { exact: true }).inputValue();
    expect(email === `slip-${stamp}@gmail.com` && (await sam.waitGone('Did you mean gmail.com?')), email);
    // The same slip again: the second press sends it as it is (to nobody: the answer is ours).
    let sent = null;
    await sam.ctx.route('**/auth/v1/signup**', (route) => {
      sent = route.request().postDataJSON().email;
      return route.fulfill({ status: 429, headers: { 'access-control-allow-origin': '*' }, json: { code: 429, error_code: 'over_request_rate_limit', msg: 'Too many' } });
    });
    await sam.fill('Email', `slip-${stamp}@gmial.com`);
    await sam.fill('Password', sam.password);
    await sam.tap(sam.button('Create account'));
    await sam.waitSeen('Did you mean gmail.com?');
    if (!sent) await sam.tap(sam.button('Create account'));
    expect(await waitFor(() => sent === `slip-${stamp}@gmial.com`), `sent ${sent}`);
  });
}

if (part('forgot')) {
  const ada = await person('Ada');
  await R.check('"Forgot password?": the code from the email and a new password on one screen, then in', async () => {
    await ada.goto('/', { ready: () => ada.seen('Continue with email') });
    await createAccount(ada);
    const again = await person('Ada2');
    await again.goto('/', { ready: () => again.seen('Continue with email') });
    await again.tap(again.button('Continue with email'));
    await emailSignInForm(again);
    await again.fill('Email', ada.email);
    await again.tap(again.button('Forgot password?'));
    expect((await again.page.getByLabel('Email', { exact: true }).inputValue()) === ada.email, 'the address is asked for again');
    const asked = Date.now() - 1000;
    await again.tap(again.button('Email me a code'));
    expect(await again.waitSeen('Save and sign in'), 'the code step');
    await R.shot(again.page, 'forgot-code');
    // The person goes to the mail app; the phone loads the page again on the way back.
    await again.goto('/email', { ready: () => again.seen('Save and sign in') });
    await again.fill('Code from the email', '000000');
    await again.fill('New password', 'a-new-one-9');
    await again.tap(again.button('Save and sign in'));
    expect(await again.waitSeen("That code doesn't work. Check it, or send a new one."), 'a wrong code');
    const code = await mailCode(ada.email, asked);
    await again.fill('Code from the email', `${code.slice(0, 3)} ${code.slice(3)}`);
    await again.tap(again.button('Save and sign in'));
    expect(await at(again, '/name'), `at ${again.path()}`);
    const old = await person('Ada3');
    old.email = ada.email;
    old.password = 'a-new-one-9';
    await signIn(old);
    expect(old.path() === '/name', `the new password: at ${old.path()}`);
  });
}

if (part('forgot')) {
  const ned = await person('Ned');
  await R.check('a server that cannot send email says so, calmly, and keeps the way back', async () => {
    await ned.ctx.route('**/auth/v1/recover**', (route) =>
      route.fulfill({ status: 500, headers: { 'access-control-allow-origin': '*' }, json: { code: 500, error_code: 'unexpected_failure', msg: 'Error sending recovery email' } }),
    );
    await ned.goto('/email', { ready: () => ned.seen('Create your account') });
    await emailSignInForm(ned);
    await ned.tap(ned.button('Forgot password?'));
    await ned.fill('Email', ned.email);
    await ned.tap(ned.button('Email me a code'));
    expect(await ned.waitSeen("We can't send email right now, so a new password has to wait. Your old one still works."), await ned.bodyText());
    await R.shot(ned.page, 'forgot-no-mail');
    await ned.tap(ned.button('Back'));
    expect(await ned.waitSeen('Sign in with email'), 'Back');
  });
}

if (part('confirm')) {
  const { startOAuthStub } = await import('../backend/helpers/oauthStub.ts');
  const { listenAddress } = await import('../backend/helpers/aiStub.ts');
  const files = http.createServer((req, res) => {
    res.end(readFileSync(path.join(repoRoot, 'supabase/templates', path.basename(req.url ?? ''))));
  });
  await new Promise((resolve) => files.listen(0, listenAddress(), resolve));
  const template = (name) => `http://host.docker.internal:${files.address().port}/${name}.html`;
  const auth = await startOAuthStub({
    name: 'meshfolk_joining_auth',
    settings: {
      GOTRUE_MAILER_AUTOCONFIRM: 'false',
      GOTRUE_MAILER_TEMPLATES_CONFIRMATION: template('confirmation'),
      GOTRUE_MAILER_TEMPLATES_RECOVERY: template('recovery'),
    },
  });
  const theirs = [];
  const viaAuth = (p) => {
    theirs.push(p.ctx);
    return p.ctx.route(`${env.supabaseUrl}/auth/v1/**`, async (route) => {
      const response = await route.fetch({ url: route.request().url().replace(`${env.supabaseUrl}/auth/v1`, auth.url) });
      await route.fulfill({ response, headers: { ...response.headers(), 'access-control-allow-origin': '*' } });
    });
  };
  try {
    await R.check('an address must be confirmed: the code from the email, on the same screen, and the scanned code still waits', async () => {
      // "You're connected with Jon" may still wait for her on Meet, over the code.
      await olga.goto('/meet');
      await sleep(1500);
      await olga.closePopups();
      const { token } = await readLiveCode(olga, { minLeft: 30 });
      const mia = await person('Mia');
      await viaAuth(mia);
      await mia.goto(`/c/${token}`, { ready: () => mia.seen('Continue with email') });
      await tickAdult(mia);
      await mia.tap(mia.button('Continue with email'));
      await mia.fill('Email', mia.email);
      await mia.fill('Password', mia.password);
      const asked = Date.now() - 1000;
      await mia.tap(mia.button('Create account'));
      expect(await mia.waitSeen('Check your email'), `at ${mia.path()}: ${await mia.bodyText()}`);
      await R.shot(mia.page, 'confirm-code');
      const code = await mailCode(mia.email, asked);
      // The phone's browser loads the page again on the way back from the mail app.
      await mia.goto('/email', { ready: () => mia.seen('Check your email') });
      await mia.fill('Code from the email', code);
      await mia.tap(mia.button('Continue'));
      expect(await at(mia, '/name'), `at ${mia.path()}`);
      expect((await mia.role('checkbox', "I'm 18 or older").count()) === 0, 'asked for 18 twice');
      await mia.fill('First name', 'Mia');
      await mia.tap(mia.button('Continue'));
      expect(await waitFor(() => mia.path() === `/c/${token}`), `at ${mia.path()}`);
      expect(await mia.waitSeen('Connect'), 'no Connect');
      return `code ${code.replace(/\d/g, '#')} read from the email's own words`;
    });
    await R.check('the email for a new password carries a code that works', async () => {
      const mia = await person('Mia2');
      mia.email = `joining-${stamp}.mia@meshfolk.test`;
      await viaAuth(mia);
      await mia.goto('/email', { ready: () => mia.seen('Create your account') });
      await emailSignInForm(mia);
      await mia.tap(mia.button('Forgot password?'));
      await mia.fill('Email', mia.email);
      const asked = Date.now() - 1000;
      await mia.tap(mia.button('Email me a code'));
      expect(await mia.waitSeen('Save and sign in'), 'the code step');
      await mia.fill('Code from the email', await mailCode(mia.email, asked));
      await mia.fill('New password', 'another-one-7');
      await mia.tap(mia.button('Save and sign in'));
      expect(await waitFor(() => !['/email', '/sign-in'].includes(mia.path())), `at ${mia.path()}`);
    });
  } finally {
    // First their pages: a page left open still calls the server that goes away.
    for (const ctx of theirs) await ctx.close();
    auth.stop();
    files.close();
  }
}

if (part('edges')) {
  const ida = await person('Ida');
  const field = ida.page.getByLabel('What can people come to you for', { exact: true });
  const said = (words) => ida.page.locator('[role="status"]').filter({ hasText: words }).count();
  await R.check("a phone's keyboard makes the page short while she types: the field keeps the focus and every letter", async () => {
    await ida.goto('/', { ready: () => ida.seen('Continue with email') });
    await createAccount(ida);
    await ida.fill('First name', 'Ida');
    await ida.tap(ida.button('Continue'));
    expect(await at(ida, '/sentence'), `at ${ida.path()}`);
    await field.click();
    await ida.page.keyboard.type('I bake ');
    await ida.page.setViewportSize({ width: 390, height: 480 });
    await sleep(500);
    const [box, foot] = [await field.boundingBox(), await ida.button('Continue').boundingBox()];
    expect(box.y >= 0 && box.y + box.height <= foot.y, `the field is at ${box.y} to ${box.y + box.height}, the button at ${foot.y}`);
    await R.shot(ida.page, 'typing');
    await ida.page.keyboard.type('bread and ');
    await ida.page.setViewportSize({ width: 390, height: 844 });
    await sleep(500);
    await ida.page.keyboard.type('fix bicycles.');
    expect((await field.inputValue()) === 'I bake bread and fix bicycles.', `"${await field.inputValue()}"`);
    await ida.tap(ida.button('Continue'));
    expect(await at(ida, '/tags'), `at ${ida.path()}`);
  });
  await R.check('offline she is told once; the line goes when the phone is back', async () => {
    const line = "You're offline. Try again when you're back.";
    await ida.ctx.setOffline(true);
    await ida.tap(ida.button('Looks right'));
    expect(await ida.waitSeen(line), 'nothing said');
    await ida.ctx.setOffline(false);
    expect(await ida.waitGone(line), 'the line stays');
    expect(ida.path() === '/tags', `at ${ida.path()}`);
  });
  await R.check('a tag that goes or comes is said, and the focus moves to the next chip', async () => {
    const first = (await ida.page.getByRole('button', { name: /^Remove / }).first().getAttribute('aria-label')).slice(7);
    await ida.page.getByRole('button', { name: `Remove ${first}` }).focus();
    await ida.page.keyboard.press('Enter');
    expect(await waitFor(() => said(`${first} removed`)), 'the removal is not said');
    expect(/^(Remove |Add a tag)/.test(await label(ida)), `focus on ${await label(ida)}`);
    const more = ida.page.getByRole('button', { name: /^Add (?!a tag)/ }).first();
    const next = (await more.getAttribute('aria-label')).slice(4);
    await more.focus();
    await ida.page.keyboard.press('Enter');
    expect(await waitFor(() => said(`${next} added`)), 'the new tag is not said');
    expect(/^(Remove|Add) /.test(await label(ida)), `focus on ${await label(ida)}`);
  });
  await R.check("the browser's Back after the last step does not open the steps again", async () => {
    await ida.tap(ida.button('Looks right'));
    expect(await at(ida, '/meet'), `at ${ida.path()}`);
    await skipTour(ida);
    const before = (await ida.rpc('get_my_profile')).body;
    await ida.page.goBack();
    await sleep(1500);
    expect(['/meet', '/network'].includes(ida.path()), `Back opens ${ida.path()}`);
    const after = (await ida.rpc('get_my_profile')).body;
    expect(after.bio === before.bio && after.tags.join() === before.tags.join(), JSON.stringify(after));
  });
}

if (part('keys')) {
  const kim = await person('Kim');
  const { keyboard } = kim.page;
  /** Tab until the control with this name has the focus; it must show it. */
  const tabTo = async (name) => {
    for (let i = 0; i < 40; i++) {
      await keyboard.press('Tab');
      const here = await kim.page.evaluate(() => {
        const el = document.activeElement;
        return { name: el?.getAttribute('aria-label') || el?.textContent?.trim() || '', ring: el ? getComputedStyle(el).outlineStyle !== 'none' || getComputedStyle(el).boxShadow !== 'none' : false };
      });
      if (here.name === name) return here;
    }
    throw new Error(`Tab never reached "${name}"`);
  };
  await R.check('a whole sign-up with the keyboard; an email form starts in its field, the steps at their title', async () => {
    await kim.goto('/', { ready: () => kim.seen('Continue with email') });
    await tabTo("I'm 18 or older");
    await keyboard.press('Space');
    await tabTo('Continue with email');
    await keyboard.press('Enter');
    await kim.waitSeen('Create your account');
    expect(await waitFor(async () => (await focused(kim)) === 'Email'), `focus on ${await focused(kim)}`);
    await keyboard.type(kim.email);
    await keyboard.press('Enter');
    await keyboard.type(kim.password);
    await keyboard.press('Enter');
    expect(await at(kim, '/name'), `at ${kim.path()}`);
    expect(await waitFor(async () => (await focused(kim)) === 'What should people call you?'), `focus on ${await focused(kim)}`);
    await tabTo('First name');
    await keyboard.type('Kim');
    await keyboard.press('Enter');
    expect(await at(kim, '/sentence'), `at ${kim.path()}`);
    expect(await waitFor(async () => (await focused(kim)) === 'What can people come to you for?'), `focus on ${await focused(kim)}`);
    await tabTo('Writing');
    await keyboard.press('Space');
    expect(await kim.role('checkbox', 'Writing').isChecked(), 'Space does not pick a topic');
    await tabTo('Continue');
    await keyboard.press('Enter');
    expect(await at(kim, '/tags'), `at ${kim.path()}`);
    expect(await waitFor(async () => (await focused(kim)) === 'This is how people will find you.'), `focus on ${await focused(kim)}`);
    await tabTo('Looks right');
    await keyboard.press('Enter');
    expect(await at(kim, '/meet'), `at ${kim.path()}`);
    expect(await waitFor(() => card(kim).count()), 'no hint');
    await keyboard.press('ArrowRight');
    await keyboard.press('Enter');
    expect(await waitFor(async () => (await card(kim).count()) === 0), 'the hints do not end with the keyboard');
  });
}

if (part('shots')) {
  const looks = [
    ['light', {}],
    ['dark', { dark: true }],
    ['light-320', { viewport: { width: 320, height: 568 } }],
    ['dark-320', { dark: true, viewport: { width: 320, height: 568 } }],
    ['big-320', { viewport: { width: 320, height: 568 }, big: true }],
  ];
  for (const [look, options] of looks) {
    await R.check(`every screen, ${look}: nothing wider than the window`, async () => {
      const p = await person(`Nadezhda-${look}`, options);
      if (options.big) {
        await p.ctx.addInitScript(() => {
          const put = () => document.documentElement && (document.documentElement.style.fontSize = '32px');
          if (!put()) new MutationObserver((_, o) => put() && o.disconnect()).observe(document, { childList: true });
        });
      }
      const shot = async (name) => {
        await sleep(700);
        await R.shot(p.page, `${look}-${name}`);
        const wide = await p.page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
        expect(wide <= 0, `${name} is ${wide}px too wide`);
      };
      await p.goto('/', { ready: () => p.seen('Continue with email') });
      await shot('sign-in');
      await tickAdult(p);
      await p.tap(p.button('Continue with email'));
      await emailSignInForm(p);
      await shot('email-sign-in');
      await p.tap(p.button('Forgot password?'));
      await p.waitSeen('Set a new password');
      await shot('email-forgot');
      await p.tap(p.button('Back'));
      await p.tap(p.button('New here? Create an account'));
      await p.tap(p.button('Create account'));
      await p.waitSeen('Enter your email.');
      await shot('email-create-errors');
      await p.fill('Email', p.email);
      await p.fill('Password', p.password);
      await p.tap(p.button('Create account'));
      expect(await at(p, '/name'), `at ${p.path()}`);
      await shot('name');
      await p.fill('First name', 'Nadezhda-Alexandrovna');
      await p.tap(p.button('Continue'));
      expect(await at(p, '/sentence'), `at ${p.path()}`);
      await shot('sentence');
      await p.tap(p.role('checkbox', 'Design'));
      await p.tap(p.role('checkbox', 'Music'));
      await shot('sentence-picked');
      await p.fill('What can people come to you for', 'I design posters for small theatres and know most of the printers between here and Kraków, and I like a good argument.');
      await shot('sentence-typed');
      await p.tap(p.button('Continue'));
      expect(await at(p, '/tags'), `at ${p.path()}`);
      await shot('tags');
      await p.page.getByRole('button', { name: 'No thanks' }).scrollIntoViewIfNeeded();
      await shot('tags-ai');
      await p.tap(p.button('Add a tag'));
      await p.page.getByRole('dialog').waitFor();
      await shot('tags-add');
      await p.closePopups();
      await p.tap(p.button('Looks right'));
      expect(await at(p, '/meet'), `at ${p.path()}`);
      expect(await waitFor(() => card(p).count()), 'no hint');
      await shot('hint-code');
      await p.tap(card(p).getByRole('button', { name: 'Next' }));
      await shot('hint-scan');
    });
  }
}

const noise = /Failed to load resource|net::ERR_INTERNET_DISCONNECTED|WebSocket/;
const logs = people.flatMap((p) => p.logs).filter((l) => !noise.test(l));
R.record('no errors in the console', logs.length === 0, logs.slice(0, 6).join(' | '));
const ok = R.finish();
for (const p of people) await p.close();
await browser.close();
process.exit(ok ? 0 : 1);
