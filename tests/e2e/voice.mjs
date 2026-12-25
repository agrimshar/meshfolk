// Voice input (handoff F5; the shared mic of F23) in real browsers, through the UI.
//
//   node tests/e2e/voice.mjs [--base=http://localhost:8081] [--out=<dir>] [--world=voice]
//                            [--part=gallery,onboarding,profile]   (default: all three)
//                            [--engines=chromium,webkit]
//
// No microphone ever opens. lib/speech.mjs replaces SpeechRecognition and
// webkitSpeechRecognition before the app loads (addInitScript), every page is checked for
// the stand-in after it loads, and the test speaks through window.__speech.
//
// gallery     /dev/gallery?only=Field, the "Live voice sample" (the real hook, a 1.5 s
//             stand-in tidy). Chromium and WebKit. Start, partial words, stop after 2 s of
//             silence, "Tidying…", the result; a tap on stop with no words; nothing heard
//             for 6 s; the 30 s cap; a refusal; no recognizer (Firefox); a recognizer with no
//             speech service (Brave); refused earlier.
//             Needs the dev server (the gallery is in development builds only).
// onboarding  A new account e2e<stamp>.voice@meshfolk.test (one per browser) reaches the
//             sentence step and says it. The `ai` function is mocked (page.route), so the
//             run needs no AI key: first bio_from_speech answers, and step 3 shows its tags
//             with no tags_from_bio call; then bio_from_speech is held past 4 s, and the words
//             go in cut to 120 at a word, and tags_from_bio runs on Continue. Nothing is
//             saved before "Looks right". Then one more, long sentence (the field grows)
//             at 390x844 (nothing moves), 320x568 and 375x553 (Safari with its bars,
//             dark): the field's last line and the line under it stay in view above
//             Continue while it listens, tidies and after the result. Chromium and WebKit. At
//             rest on those short windows the topics come first and the field starts below them.
// profile     <world>.agrim@meshfolk.test (seed it first:
//             npm --prefix tests/backend run seed -- --world=voice) opens "What can people
//             come to you for?" on Your profile and says a new sentence. Nothing is saved
//             before Save; Save stores it; "Add a tag" suggests its AI tags; closing the
//             popup while it listens stops the recognizer. Chromium. It changes the account's
//             sentence: seed again to reset it.
//
// Prints one line per check, saves screenshots and results.json into --out, exits 1 if any
// check failed. Needs the app at --base (`npm run web`), the local stack from .env.local
// (onboarding, profile), Chromium for tests/e2e, and WebKit where it is (lib/engines.mjs).
import { mkdirSync } from 'node:fs';
import path from 'node:path';

import { launch, pickEngines } from './lib/engines.mjs';
import { defaultOutDir, parseArgs, readEnv } from './lib/env.mjs';
import { createAccount, formatTag, signIn } from './lib/flows.mjs';
import { Person, sleep, waitFor } from './lib/person.mjs';
import { createReport, expect } from './lib/report.mjs';
import { assertNoRealMic, braveStub, micDeniedStub, micPromptStub, noSpeechStub, speechStub } from './lib/speech.mjs';

const args = parseArgs();
const base = String(args.base ?? process.env.MESHFOLK_WEB_URL ?? 'http://localhost:8081').replace(/\/$/, '');
const stamp = Date.now().toString(36);
const out = path.resolve(String(args.out ?? defaultOutDir(`voice-${stamp}`)));
const world = String(args.world ?? 'voice');
const parts = args.part ? String(args.part).split(',') : ['gallery', 'onboarding', 'profile'];
mkdirSync(out, { recursive: true });
const env = readEnv();
const R = createReport(out);
R.note(`base ${base}, out ${out}, parts ${parts.join(', ')}`);

// What the person says, and what the mocked bio_from_speech answers.
const SAID = "I've raised two seed rounds and I'm good at pitch decks and talking to investors";
const SAID_LONG = `${SAID}, and I also mentor first time founders in Toronto`;
const SAID_LONG_CUT = `${SAID}, and I also mentor first time founders`;
const SAID_GROWS = `${SAID_LONG} and help them hire their first engineers`;
const AI_BIO = "I've raised two seed rounds and I'm good at pitch decks and investor talks.";
// 'zither-tuning' is a tag the local word list never makes: seeing it proves the AI's tags.
const AI_TAGS = ['fundraising', 'venture-capital', 'pitch-decks', 'zither-tuning'];
const PROFILE_SAID = 'I can help you plan a data pipeline and give honest feedback on a hackathon project';
const PROFILE_BIO = 'I help plan data pipelines and give honest feedback on hackathon projects.';
const PROFILE_TAGS = ['data-engineering', 'hackathons', 'zither-tuning'];

const LIVE = 'Live voice sample';
const FIELD = 'What can people come to you for';
const HINT = 'One sentence is enough.';
const CORS = {
  'access-control-allow-origin': '*',
  'access-control-allow-headers': '*',
  'access-control-allow-methods': 'POST, OPTIONS',
};

/**
 * Mock the `ai` function for one person. mode.bio: 'ok' answers after 800 ms (so "Tidying…"
 * shows), 'slow' holds the call 5 s and then fails it (past the app's 4 s cap).
 * tags_from_bio always answers unavailable (the app then uses its word list).
 */
async function mockAi(p, mode) {
  p.ai = [];
  await p.ctx.route('**/functions/v1/ai', async (route) => {
    const req = route.request();
    if (req.method() === 'OPTIONS') return route.fulfill({ status: 204, headers: CORS });
    const body = JSON.parse(req.postData() ?? '{}');
    p.ai.push({ action: body.action, body, at: Date.now() });
    const json = (data) => route.fulfill({ status: 200, headers: { ...CORS, 'content-type': 'application/json' }, body: JSON.stringify(data) });
    if (body.action === 'bio_from_speech') {
      if (mode.bio === 'slow') {
        await sleep(5000);
        return route.abort().catch(() => {});
      }
      await sleep(800);
      return json({ status: 'ok', bio: mode.answer, tags: mode.tags });
    }
    return json({ status: 'unavailable' });
  });
}

/** Count the saves (update_profile) this person's page makes. */
function watchSaves(p) {
  p.saves = 0;
  p.page.on('request', (r) => {
    if (/\/rest\/v1\/rpc\/update_profile/.test(r.url())) p.saves++;
  });
}

const speech = (page) => page.evaluate(() => ({ ...window.__speech, current: Boolean(window.__speech.current) }));
const fieldOf = (scope, label) => scope.getByLabel(label, { exact: true }).filter({ visible: true }).first();
const micIn = (field, name) => field.locator('xpath=..').getByRole('button', { name, exact: true });
const disabled = async (locator) => (await locator.getAttribute('aria-disabled')) === 'true';

/**
 * The sentence step: the field, the line under it (`line`: the hint or "Tidying…") and the
 * scroll area above Continue, in window px, with the area's scroll offset. `{ missing }`
 * names the first of the three that is not on the page.
 */
const sentenceView = (page, line) =>
  page.evaluate(
    ({ label, line }) => {
      const shown = (e) => e.getClientRects().length > 0;
      const field = [...document.querySelectorAll('textarea')].find((e) => e.getAttribute('aria-label') === label && shown(e));
      let area = field?.parentElement;
      while (area && !/(auto|scroll)/.test(getComputedStyle(area).overflowY)) area = area.parentElement;
      const text = [...document.querySelectorAll('div, span')].find((e) => e.textContent === line && e.childElementCount === 0 && shown(e));
      if (!field || !area || !text) return { missing: !field ? 'the field' : !area ? 'its scroll area' : `"${line}"` };
      const box = (e) => {
        const r = e.getBoundingClientRect();
        return { top: Math.round(r.top), bottom: Math.round(r.bottom) };
      };
      return { scrolled: Math.round(area.scrollTop), area: box(area), field: box(field), line: box(text) };
    },
    { label: FIELD, line },
  );
/** The field ends, and the line under it shows whole, inside the scroll area. */
const sentenceInView = (v) => !v.missing && v.field.bottom <= v.area.bottom + 1 && v.line.top >= v.area.top - 1 && v.line.bottom <= v.area.bottom + 1;
const span = (b) => `${b.top}-${b.bottom}`;

async function galleryPart(name, browser) {
  const open = async (scripts, { scheme = 'light' } = {}) => {
    const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, colorScheme: scheme });
    for (const s of scripts) await ctx.addInitScript(s);
    const page = await ctx.newPage();
    await page.goto(`${base}/dev/gallery?only=Field`, { waitUntil: 'domcontentloaded', timeout: 90000 });
    await fieldOf(page, LIVE).waitFor({ timeout: 60000 });
    await assertNoRealMic(page);
    await sleep(500);
    return { ctx, page };
  };

  const { ctx, page } = await open([speechStub]);
  const field = fieldOf(page, LIVE);
  const value = () => field.inputValue();
  try {
    await R.check(`${name} gallery: the live field shows the mic ("Dictate")`, async () => {
      expect((await micIn(field, 'Dictate').count()) === 1, 'no Dictate button in the field');
    });
    const stillTidying = await page.getByText('Tidying…', { exact: true }).count();
    await R.check(`${name} gallery: a tap starts the recognizer at once, with interim results`, async () => {
      await micIn(field, 'Dictate').click();
      await sleep(150);
      const s = await speech(page);
      expect(s.starts.length === 1, `${s.starts.length} starts`);
      expect(s.starts[0].interimResults && s.starts[0].continuous && s.starts[0].lang, JSON.stringify(s.starts[0]));
      expect((await micIn(field, 'Stop dictation').count()) === 1, 'no Stop dictation button while listening');
      return JSON.stringify(s.starts[0]);
    });
    await R.check(`${name} gallery: partial words stream into the field, quiet and read only`, async () => {
      await page.evaluate(() => window.__speech.say("I've raised two seed rounds", true));
      await page.evaluate(() => window.__speech.say("and I'm good at pitch decks and talking to investors"));
      await sleep(150);
      expect((await value()) === SAID, `field: "${await value()}"`);
      expect(await field.evaluate((el) => el.readOnly), 'the field can be typed in while listening');
      await R.shot(page, `${name}-gallery-listening`);
    });
    const quiet = await field.evaluate((el) => getComputedStyle(el).color);
    await R.check(`${name} gallery: 2 s of silence stops it, "Tidying…" shows, then the result`, async () => {
      await sleep(2300);
      expect((await speech(page)).stops === 1, 'no stop after 2 s of silence');
      await sleep(200);
      const tidying = await page.getByText('Tidying…', { exact: true }).count();
      expect(tidying === stillTidying + 1, `"Tidying…" ${tidying} times, ${stillTidying} from the still sample`);
      await R.shot(page, `${name}-gallery-tidying`);
      await waitFor(async () => !(await field.evaluate((el) => el.readOnly)), { timeout: 4000 });
      expect((await value()) === SAID, `field: "${await value()}"`);
      const normal = await field.evaluate((el) => getComputedStyle(el).color);
      expect(normal !== quiet, `same colour ${normal} while listening and after`);
      expect((await micIn(field, 'Dictate').count()) === 1, 'no Dictate after the result');
    });
    await R.check(`${name} gallery: a tap on stop with no words leaves the field as it was`, async () => {
      await micIn(field, 'Dictate').click();
      await sleep(150);
      await micIn(field, 'Stop dictation').click();
      await sleep(300);
      expect((await speech(page)).stops === 2, 'stop was not called');
      expect((await value()) === SAID, `field: "${await value()}"`);
    });
    await R.check(`${name} gallery: nothing heard for 6 s drops the session`, async () => {
      await micIn(field, 'Dictate').click();
      await sleep(6400);
      expect((await speech(page)).aborts === 1, 'no abort after 6 s');
      expect((await micIn(field, 'Dictate').count()) === 1, 'no Dictate after the drop');
      expect((await value()) === SAID, `field: "${await value()}"`);
    });
    await R.check(`${name} gallery: over 120 characters, the words are cut at a word`, async () => {
      await micIn(field, 'Dictate').click();
      await sleep(150);
      await page.evaluate((t) => window.__speech.say(t, true), SAID_LONG);
      await sleep(150);
      await micIn(field, 'Stop dictation').click();
      await waitFor(async () => (await value()) !== SAID_LONG && !(await field.evaluate((el) => el.readOnly)), { timeout: 4000 });
      expect((await value()) === SAID_LONG_CUT, `field: "${await value()}"`);
    });
    await R.check(`${name} gallery: speech that goes on stops at 30 s`, async () => {
      const before = (await speech(page)).stops;
      await micIn(field, 'Dictate').click();
      const t0 = Date.now();
      for (let i = 0; i < 33 && (await speech(page)).stops === before; i++) {
        await page.evaluate((n) => window.__speech.say(`word ${n}`), i);
        await sleep(1000);
      }
      const ms = Date.now() - t0;
      expect((await speech(page)).stops === before + 1 && ms > 29000 && ms < 32500, `stopped after ${ms} ms`);
      await waitFor(async () => (await micIn(field, 'Dictate').count()) === 1, { timeout: 4000 });
      return `${ms} ms`;
    });
    await R.check(`${name} gallery: a refusal hides the mic and shows no line (web)`, async () => {
      const lines = await page.getByText('Microphone access is off', { exact: true }).count();
      await page.evaluate(() => (window.__speech.deny = true));
      await micIn(field, 'Dictate').click();
      await sleep(400);
      expect((await field.locator('xpath=..').getByRole('button').count()) === 0, 'the mic still shows');
      const after = await page.getByText('Microphone access is off', { exact: true }).count();
      expect(after === lines, `${after - lines} new "Microphone access is off" lines`);
    });
  } finally {
    await ctx.close();
  }

  {
    const { ctx: c, page: p } = await open([noSpeechStub]);
    await R.check(`${name} gallery: with no recognizer (Firefox) there is no mic and typing works`, async () => {
      const f = fieldOf(p, LIVE);
      expect((await f.locator('xpath=..').getByRole('button').count()) === 0, 'a mic shows');
      await f.fill('typed by hand');
      expect((await f.inputValue()) === 'typed by hand', 'typing failed');
    });
    await c.close();
  }
  {
    const { ctx: c, page: p } = await open([speechStub, braveStub]);
    await R.check(`${name} gallery: with a recognizer and no speech service (Brave) there is no mic and typing works`, async () => {
      const f = fieldOf(p, LIVE);
      expect((await f.locator('xpath=..').getByRole('button').count()) === 0, 'a mic shows');
      await f.fill('typed by hand');
      expect((await f.inputValue()) === 'typed by hand', 'typing failed');
      expect((await speech(p)).starts.length === 0, 'the recognizer started');
    });
    await c.close();
  }
  {
    const { ctx: c, page: p } = await open([speechStub, micDeniedStub], { scheme: 'dark' });
    await R.check(`${name} gallery: refused earlier (Permissions API) shows no mic`, async () => {
      expect((await fieldOf(p, LIVE).locator('xpath=..').getByRole('button').count()) === 0, 'a mic shows');
    });
    await c.close();
  }
}

async function onboardingPart(name, browser) {
  const p = new Person({ browser, name: 'Voice', label: `${name}-voice`, email: `e2e${stamp}${name[0]}.voice@meshfolk.test`, password: `e2e-${stamp}-pw`, base, env });
  await p.open();
  await p.ctx.addInitScript(speechStub);
  await p.ctx.addInitScript(micPromptStub);
  const mode = { bio: 'ok', answer: AI_BIO, tags: AI_TAGS };
  await mockAi(p, mode);
  watchSaves(p);
  try {
    const signedUp = await R.check(`${name} onboarding: sign up and reach the sentence step`, async () => {
      await p.goto('/', { ready: () => p.seen('Continue with email') });
      await assertNoRealMic(p.page);
      await createAccount(p);
      await p.fill('First name', 'Voice');
      await p.tap(p.button('Continue'));
      expect(await waitFor(async () => p.path() === '/sentence'), `at ${p.path()}`);
      // The AI tidies what is said only for someone who said yes to it.
      expect((await p.rpc('set_ai_enabled', { p_on: true })).ok, 'set_ai_enabled');
      await p.goto('/sentence', { ready: () => fieldOf(p.page, FIELD).count() });
      await sleep(1500);
      // The name step made the profile; from here on nothing is saved before "Looks right".
      p.saves = 0;
      return p.email;
    });
    if (!signedUp) return;
    const field = fieldOf(p.page, FIELD);
    const cont = p.button('Continue');
    await R.check(`${name} onboarding: saying the sentence fills it with the AI's sentence`, async () => {
      await p.fill(FIELD, 'Typed first');
      expect(!(await disabled(cont)), 'Continue is off with a typed sentence');
      await p.tap(micIn(field, 'Dictate'));
      await sleep(200);
      expect(await disabled(cont), 'Continue is on while the mic listens');
      await p.page.evaluate((t) => window.__speech.say(t, true), SAID);
      await R.shot(p.page, `${name}-onboarding-listening`);
      expect(await p.waitSeen('Tidying…', 4000), 'no "Tidying…"');
      expect(await disabled(cont), 'Continue is on while tidying');
      await R.shot(p.page, `${name}-onboarding-tidying`);
      expect(await waitFor(async () => (await field.inputValue()) === AI_BIO, { timeout: 5000 }), `field: "${await field.inputValue()}"`);
      const call = p.ai.find((c) => c.action === 'bio_from_speech');
      expect(call && call.body.transcript === SAID, `bio_from_speech got ${JSON.stringify(call?.body)}`);
      expect(await waitFor(async () => !(await disabled(cont)), { timeout: 2000 }), 'Continue stays off');
      expect(p.saves === 0, `${p.saves} saves before Looks right`);
      await R.shot(p.page, `${name}-onboarding-done`);
    });
    await R.check(`${name} onboarding: step 3 shows the AI's tags with no tags_from_bio call`, async () => {
      await p.tap(cont);
      expect(await waitFor(async () => p.path() === '/tags'), `at ${p.path()}`);
      const want = formatTag('zither-tuning');
      expect(await waitFor(() => p.button(`Remove ${want}`).count(), { timeout: 8000 }), `no ${want} chip`);
      const asked = p.ai.filter((c) => c.action === 'tags_from_bio');
      expect(asked.length === 0, `${asked.length} tags_from_bio calls`);
      await R.shot(p.page, `${name}-onboarding-tags-ai`);
    });
    await R.check(`${name} onboarding: without the AI (over 4 s) the words go in cut at a word, then tags_from_bio runs`, async () => {
      await p.tap(p.button('Back'));
      expect(await waitFor(async () => p.path() === '/sentence'), `at ${p.path()}`);
      mode.bio = 'slow';
      await p.tap(micIn(field, 'Dictate'));
      await sleep(200);
      await p.page.evaluate((t) => window.__speech.say(t, true), SAID_LONG);
      const t0 = Date.now();
      await p.tap(micIn(field, 'Stop dictation'));
      expect(await waitFor(async () => (await field.inputValue()) === SAID_LONG_CUT, { timeout: 7000 }), `field: "${await field.inputValue()}"`);
      const ms = Date.now() - t0;
      expect(ms > 3800 && ms < 6000, `fallback after ${ms} ms`);
      expect(SAID_LONG_CUT.length <= 120, 'cut too long');
      await p.tap(cont);
      expect(await waitFor(async () => p.path() === '/tags'), `at ${p.path()}`);
      expect(await waitFor(async () => p.ai.some((c) => c.action === 'tags_from_bio' && c.body.sentence === SAID_LONG_CUT), { timeout: 5000 }), 'no tags_from_bio for the cut sentence');
      for (const t of ['fundraising', 'venture-capital']) {
        expect(await waitFor(() => p.button(`Remove ${formatTag(t)}`).count(), { timeout: 8000 }), `no ${formatTag(t)} chip`);
      }
      expect(p.saves === 0, `${p.saves} saves before Looks right`);
      await R.shot(p.page, `${name}-onboarding-tags-fallback`);
      return `fallback after ${ms} ms: "${SAID_LONG_CUT}" (${SAID_LONG_CUT.length})`;
    });
    await R.check(`${name} onboarding: on a short window the field's last line and the line under it stay in view above Continue while it listens, tidies and after the result; at 390x844 nothing moves`, async () => {
      await p.tap(p.button('Back'));
      expect(await waitFor(async () => p.path() === '/sentence'), `at ${p.path()}`);
      mode.bio = 'ok';
      const seen = [];
      for (const [w, h, scheme] of [[390, 844, 'light'], [320, 568, 'light'], [375, 553, 'dark']]) {
        await p.page.emulateMedia({ colorScheme: scheme });
        await p.page.setViewportSize({ width: w, height: h });
        await sleep(600);
        // Start at rest, as a person who arrives on the step.
        await p.page.evaluate(() => {
          let area = document.querySelector('textarea')?.parentElement;
          while (area && !/(auto|scroll)/.test(getComputedStyle(area).overflowY)) area = area.parentElement;
          if (area) area.scrollTop = 0;
        });
        await sleep(300);
        const rest = await sentenceView(p.page, HINT);
        expect(!rest.missing, `${w}x${h} at rest: no ${rest.missing}`);
        // The topics come first. At rest a tall window shows the whole field and its hint, a short one its first line (16 and 24px).
        expect(h === 844 ? sentenceInView(rest) : rest.field.top + 40 <= rest.area.bottom, `${w}x${h} ${scheme} at rest: field ${span(rest.field)}, "${HINT}" ${span(rest.line)}, area ${span(rest.area)}`);
        // Waits for the scroll to settle, but less than the 2 s of silence that stops the mic.
        const look = async (phase, line) => {
          const v = await waitFor(async () => {
            const now = await sentenceView(p.page, line);
            return sentenceInView(now) ? now : null;
          }, { timeout: 1200 });
          const last = v || (await sentenceView(p.page, line));
          const where = last.missing
            ? `no ${last.missing}`
            : `field ${span(last.field)}, "${line}" ${span(last.line)}, area ${span(last.area)}, scrolled ${last.scrolled}`;
          if (h !== 844) await R.shot(p.page, `${name}-onboarding-${w}x${h}-${phase}`);
          expect(v, `${w}x${h} ${scheme} ${phase}: ${where}`);
          if (h === 844) expect(v.scrolled === 0 && v.field.top === rest.field.top, `${w}x${h} ${phase} moved: ${where} (at rest: field ${span(rest.field)})`);
          seen.push(`${w}x${h} ${phase}: ${where}`);
        };
        await p.tap(micIn(field, 'Dictate'));
        await sleep(200);
        // Long enough to grow the field at both short sizes: a tap that scrolled to reach the
        // mic does not keep its end in view then.
        await p.page.evaluate((t) => window.__speech.say(t, true), SAID_GROWS);
        await look('listening', HINT);
        await p.tap(micIn(field, 'Stop dictation'));
        expect(await p.waitSeen('Tidying…', 4000), `${w}x${h}: no "Tidying…"`);
        await look('tidying', 'Tidying…');
        expect(await waitFor(async () => (await field.inputValue()) === AI_BIO, { timeout: 5000 }), `${w}x${h}: field "${await field.inputValue()}"`);
        await look('result', HINT);
      }
      return seen.join('; ');
    });
    await p.page.emulateMedia({ colorScheme: 'light' });
    await p.page.setViewportSize({ width: 390, height: 844 });
  } finally {
    for (const line of p.logs) R.note(line);
    await p.close();
  }
}

async function profilePart(name, browser) {
  const p = new Person({ browser, name: 'Agrim', label: `${name}-agrim`, email: `${world}.agrim@meshfolk.test`, password: 'meshfolk-dev', base, env });
  await p.open();
  await p.ctx.addInitScript(speechStub);
  await p.ctx.addInitScript(micPromptStub);
  await mockAi(p, { bio: 'ok', answer: PROFILE_BIO, tags: PROFILE_TAGS });
  watchSaves(p);
  const bio = async () => (await p.rpc('get_my_profile')).body?.bio ?? null;
  try {
    let before = null;
    const opened = await R.check(`${name} profile: open "What can people come to you for?"`, async () => {
      await signIn(p);
      expect((await p.rpc('set_ai_enabled', { p_on: true })).ok, 'set_ai_enabled');
      await assertNoRealMic(p.page);
      // An earlier run in the same world left the sentence that this one saves.
      if ((await bio()) === PROFILE_BIO) expect((await p.rpc('update_profile', { p_bio: 'I plan data projects.' })).ok, 'update_profile');
      before = await bio();
      expect(before, `no sentence on ${p.email}: seed the world first`);
      await p.goto('/profile', { ready: () => p.button(before).count() });
      await p.tap(p.button(before));
      expect(await p.waitSeen('What can people come to you for?'), 'no popup');
      return `sentence before: "${before}"`;
    });
    if (!opened) return;
    const dialog = p.page.getByRole('dialog').filter({ visible: true });
    const field = fieldOf(dialog, FIELD);
    const save = dialog.getByRole('button', { name: 'Save', exact: true });
    await R.check(`${name} profile: saying a sentence replaces the text; nothing is saved before Save`, async () => {
      await p.tap(micIn(field, 'Dictate'));
      await sleep(200);
      expect(await disabled(save), 'Save is on while the mic listens');
      await p.page.evaluate((t) => window.__speech.say(t, true), PROFILE_SAID);
      await p.tap(micIn(field, 'Stop dictation'));
      expect(await p.waitSeen('Tidying…', 3000), 'no "Tidying…"');
      expect(await waitFor(async () => (await field.inputValue()) === PROFILE_BIO, { timeout: 5000 }), `field: "${await field.inputValue()}"`);
      expect(p.saves === 0 && (await bio()) === before, `saved before Save (${p.saves} calls)`);
      await R.shot(p.page, `${name}-profile-popup-done`);
    });
    await R.check(`${name} profile: Save stores the sentence`, async () => {
      await p.tap(save);
      expect(await p.waitGone('What can people come to you for?'), 'popup still open');
      expect(await waitFor(async () => (await bio()) === PROFILE_BIO, { timeout: 5000 }), `stored: "${await bio()}"`);
    });
    await R.check(`${name} profile: "Add a tag" suggests the AI's tags for it, with no tags_from_bio call`, async () => {
      await p.tap(p.button('Add a tag'));
      expect(await p.waitSeen('Suggested from your sentence', 5000), 'no suggestions');
      expect(await p.waitSeen(formatTag('zither-tuning'), 3000), `no ${formatTag('zither-tuning')} suggestion`);
      const asked = p.ai.filter((c) => c.action === 'tags_from_bio');
      expect(asked.length === 0, `${asked.length} tags_from_bio calls`);
      await R.shot(p.page, `${name}-profile-add-tag`);
      await p.closePopups();
    });
    await R.check(`${name} profile: closing the popup while it listens stops the recognizer and keeps the stored text`, async () => {
      await p.tap(p.button(PROFILE_BIO));
      expect(await p.waitSeen('What can people come to you for?'), 'no popup');
      await p.tap(micIn(fieldOf(dialog, FIELD), 'Dictate'));
      await sleep(200);
      await p.page.evaluate(() => window.__speech.say('something else entirely'));
      await p.closePopups();
      expect(await waitFor(async () => !(await speech(p.page)).current, { timeout: 3000 }), 'the recognizer is still running');
      expect((await bio()) === PROFILE_BIO && p.saves === 1, `stored "${await bio()}", ${p.saves} saves`);
    });
  } finally {
    for (const line of p.logs) R.note(line);
    await p.close();
  }
}

const FAKE_MIC = { channel: 'chromium', args: ['--use-fake-device-for-media-stream', '--use-fake-ui-for-media-stream'] };
for (const name of await pickEngines(args, (line) => R.note(line))) {
  const browser = await launch(name, name === 'chromium' ? FAKE_MIC : undefined);
  try {
    if (parts.includes('gallery')) await galleryPart(name, browser);
    if (parts.includes('onboarding')) await onboardingPart(name, browser);
    if (parts.includes('profile') && name === 'chromium') await profilePart(name, browser);
  } catch (e) {
    R.record(`${name}: run stopped`, false, e?.message ?? String(e));
  } finally {
    await browser.close();
  }
}
process.exit(R.finish() ? 0 : 1);
