// Speech recognition in the browser: the Web Speech API, window.SpeechRecognition or
// webkitSpeechRecognition (Safari). Chrome sends the audio to Google's speech service and
// Safari to Apple's; Firefox has neither, so the mic hides there. Brave has the class and no
// speech service behind it (see noService), so the mic hides there too. Metro uses this file
// instead of engine.ts for the web bundle, so no native code reaches the web.
//
// expo-speech-recognition's own web code is not used: it reads a global SpeechRecognition
// that Firefox lacks, and logs a warning on every permission call.
import { joinTranscript } from './text';
import type { SpeechEngine, SpeechFault, SpeechPermission, SpeechSession } from './types';

/** The part of the Web Speech API this file uses (TypeScript's DOM types lack the class). */
type WebRecognition = {
  lang: string;
  interimResults: boolean;
  continuous: boolean;
  maxAlternatives: number;
  onstart: (() => void) | null;
  onresult: ((event: SpeechRecognitionEvent) => void) | null;
  onerror: ((event: SpeechRecognitionErrorEvent) => void) | null;
  onend: (() => void) | null;
  start: () => void;
  stop: () => void;
  abort: () => void;
};
type WebRecognitionClass = new () => WebRecognition;

/** A refusal or a missing service in this page: the mic stays hidden until the page reloads. */
let hiddenForPage = false;
let current: SpeechSession | null = null;

/**
 * Brave ships the recognizer class without Google's speech service and without an on-device
 * model: every session starts, then ends with a `network` error in under a second, and no
 * word arrives (seen in Brave 1.99, Chromium 157, with real speech). A page cannot ask
 * whether the service exists (SpeechRecognition.available() answers "available" there), so
 * this reads the name Brave gives itself: navigator.brave.
 */
function noService(): boolean {
  return typeof (navigator as { brave?: { isBrave?: unknown } }).brave?.isBrave === 'function';
}

function recognitionClass(): WebRecognitionClass | null {
  if (typeof window === 'undefined') return null; // static rendering (export:web)
  if (noService()) return null;
  const w = window as unknown as { SpeechRecognition?: WebRecognitionClass; webkitSpeechRecognition?: WebRecognitionClass };
  return w.SpeechRecognition ?? w.webkitSpeechRecognition ?? null;
}

/** null: not a fault ('aborted' is our own abort). */
function faultOf(error: string): SpeechFault | null {
  switch (error) {
    case 'aborted':
      return null;
    case 'not-allowed':
    case 'service-not-allowed':
    case 'audio-capture':
    case 'language-not-supported':
    case 'network':
      return 'unsupported';
    default:
      return 'other';
  }
}

async function permission(): Promise<SpeechPermission> {
  try {
    const status = await navigator.permissions.query({ name: 'microphone' as PermissionName });
    return status.state === 'denied' ? 'unsupported' : 'ask';
  } catch {
    return 'ask'; // the browser cannot tell: it asks on start
  }
}

export const engine: SpeechEngine | null = {
  available: () => !hiddenForPage && recognitionClass() !== null,
  promptsOnStart: true,
  permission,
  requestPermission: permission,
  start: (handlers) => {
    current?.abort();
    const Recognition = recognitionClass();
    if (!Recognition) {
      setTimeout(() => {
        handlers.onError('unsupported');
        handlers.onEnd();
      }, 0);
      return { stop: () => undefined, abort: () => undefined };
    }
    const r = new Recognition();
    r.lang = navigator.language || 'en-US';
    r.interimResults = true;
    r.continuous = true;
    r.maxAlternatives = 1;
    const session: SpeechSession = { stop: () => r.stop(), abort: () => r.abort() };
    r.onstart = () => handlers.onStart();
    r.onresult = (event) => {
      const parts: string[] = [];
      for (let i = 0; i < event.results.length; i++) parts.push(event.results[i][0]?.transcript ?? '');
      const text = joinTranscript(parts);
      if (text) handlers.onText(text);
    };
    r.onerror = (event) => {
      const fault = faultOf(event.error);
      if (!fault) return;
      if (fault === 'unsupported') hiddenForPage = true;
      handlers.onError(fault);
    };
    r.onend = () => {
      if (current === session) current = null;
      handlers.onEnd();
    };
    current = session;
    try {
      r.start();
    } catch {
      // Already started, or not allowed here: end the session after this call returns.
      setTimeout(() => {
        handlers.onError('other');
        handlers.onEnd();
      }, 0);
    }
    return session;
  },
};
