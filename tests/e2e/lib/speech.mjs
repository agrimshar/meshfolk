// A stand-in for the browser's speech recognizer, so no e2e run ever opens a microphone.
//
// Give the functions to context.addInitScript before the first page loads: they run before
// any app code. speechStub replaces window.SpeechRecognition and webkitSpeechRecognition with
// FakeRecognition and adds window.__speech, which the test drives:
//   __speech.say(text, final = false)  a result event: earlier final parts, then this part
//   __speech.fail(error)               an error event ('not-allowed', 'network', ...), then end
//   __speech.deny = true               the next start() fails with 'not-allowed' (a refusal)
//   __speech.starts                    one { lang, interimResults, continuous } per start()
//   __speech.stops, __speech.aborts    counts
// FakeRecognition follows the Web Speech API: start() throws InvalidStateError when already
// started; stop() ends after the last result; abort() fires error 'aborted', then end.
//
// noSpeechStub: a browser with no recognizer (Firefox). braveStub: the name Brave gives itself
// (navigator.brave); give it with speechStub, as Brave has the recognizer class. micDeniedStub: the Permissions API
// says the person refused the microphone for this site earlier. micPromptStub: it says the
// site has not asked yet, as in a new browser. Person.open passes `permissions: []`, and
// Playwright then answers "denied" for the microphone, which hides the mic (refused earlier):
// give Person contexts micPromptStub. No test grants the real microphone permission.

export function speechStub() {
  class FakeRecognition extends EventTarget {
    constructor() {
      super();
      this.lang = '';
      this.interimResults = false;
      this.continuous = false;
      this.maxAlternatives = 1;
      this.onstart = null;
      this.onresult = null;
      this.onerror = null;
      this.onend = null;
      this._finals = [];
      this._live = false;
    }
    _fire(type, init = {}) {
      const event = Object.assign(new Event(type), init);
      this.dispatchEvent(event);
      const handler = this[`on${type}`];
      if (typeof handler === 'function') handler.call(this, event);
    }
    _end() {
      if (!this._live) return;
      this._live = false;
      if (window.__speech.current === this) window.__speech.current = null;
      this._fire('end');
    }
    _say(text, final) {
      const rows = [...this._finals.map((t) => [t, true]), [text, final]].map(([t, f]) => {
        const row = [{ transcript: t, confidence: 0.9 }];
        row.isFinal = f;
        row.item = (i) => row[i];
        return row;
      });
      if (final) this._finals.push(text);
      rows.item = (i) => rows[i];
      this._fire('result', { resultIndex: rows.length - 1, results: rows });
    }
    start() {
      if (this._live) throw new DOMException('already started', 'InvalidStateError');
      const s = window.__speech;
      this._live = true;
      s.current = this;
      s.starts.push({ lang: this.lang, interimResults: this.interimResults, continuous: this.continuous });
      if (s.deny) {
        setTimeout(() => {
          this._fire('error', { error: 'not-allowed', message: '' });
          this._end();
        }, 0);
        return;
      }
      setTimeout(() => this._fire('start'), 0);
    }
    stop() {
      if (!this._live) return;
      window.__speech.stops++;
      setTimeout(() => this._end(), 0);
    }
    abort() {
      if (!this._live) return;
      window.__speech.aborts++;
      setTimeout(() => {
        this._fire('error', { error: 'aborted', message: '' });
        this._end();
      }, 0);
    }
  }
  window.__speech = {
    starts: [],
    stops: 0,
    aborts: 0,
    current: null,
    deny: false,
    say(text, final = false) {
      window.__speech.current?._say(text, final);
    },
    fail(error) {
      const r = window.__speech.current;
      if (!r) return;
      r._fire('error', { error, message: '' });
      r._end();
    },
  };
  window.SpeechRecognition = FakeRecognition;
  window.webkitSpeechRecognition = FakeRecognition;
}

export function noSpeechStub() {
  window.SpeechRecognition = undefined;
  window.webkitSpeechRecognition = undefined;
}

export function braveStub() {
  Object.defineProperty(navigator, 'brave', { value: { isBrave: () => Promise.resolve(true) }, configurable: true });
}

export function micPromptStub() {
  const query = navigator.permissions?.query?.bind(navigator.permissions);
  if (!query) return;
  navigator.permissions.query = (d) =>
    d && d.name === 'microphone' ? Promise.resolve({ state: 'prompt', onchange: null }) : query(d);
}

export function micDeniedStub() {
  const query = navigator.permissions?.query?.bind(navigator.permissions);
  if (!query) return;
  navigator.permissions.query = (d) =>
    d && d.name === 'microphone' ? Promise.resolve({ state: 'denied', onchange: null }) : query(d);
}

/** Throws unless the page sees the stand-in (or no recognizer at all). Call after each load. */
export async function assertNoRealMic(page) {
  const seen = await page.evaluate(() => {
    const R = window.SpeechRecognition ?? window.webkitSpeechRecognition;
    return R === undefined ? 'none' : R.name;
  });
  if (seen !== 'FakeRecognition' && seen !== 'none') {
    throw new Error(`refusing to go on: the page has a real speech recognizer (${seen})`);
  }
}
