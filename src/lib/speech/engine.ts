// Speech recognition on iOS and Android: the native module of expo-speech-recognition.
//
// Expo Go does not contain that module. requireOptionalNativeModule (from `expo`) returns
// null there instead of throwing, so `engine` is null and the mic hides. Never import the
// package's JavaScript ('expo-speech-recognition' without `import type`): its index calls
// requireNativeModule when it loads and throws in Expo Go. Only its types are imported here.
// engine.web.ts replaces this file in the web bundle (Metro picks .web.ts), so the web never
// loads any of this.
//
// On-device recognition when the phone has it (F5); if it fails before any word (the
// language has no on-device model), the session starts once more on the platform's server
// (Apple or Google) and on-device is not tried again until the app restarts.
import { requireOptionalNativeModule } from 'expo';
import type { ExpoSpeechRecognitionErrorCode, ExpoSpeechRecognitionModule } from 'expo-speech-recognition';

import { joinTranscript } from './text';
import type { SpeechEngine, SpeechFault, SpeechPermission } from './types';

type NativeSpeech = typeof ExpoSpeechRecognitionModule;

const native = requireOptionalNativeModule<NativeSpeech>('ExpoSpeechRecognition');

/** Errors that mean "no on-device model for this language" when they come before any word. */
const ON_DEVICE_FAILURES: ReadonlySet<ExpoSpeechRecognitionErrorCode> = new Set([
  'not-allowed',
  'language-not-supported',
  'service-not-allowed',
]);

let onDeviceWorks = true;

/** The phone's language, e.g. "en-CA" (BCP 47, no extensions). */
function deviceLanguage(): string {
  try {
    return new Intl.DateTimeFormat().resolvedOptions().locale.split('-u-')[0] || 'en-US';
  } catch {
    return 'en-US';
  }
}

function toPermission(response: { granted: boolean; canAskAgain: boolean }): SpeechPermission {
  if (response.granted) return 'granted';
  return response.canAskAgain ? 'ask' : 'blocked';
}

/** null: not a fault ('aborted' is our own abort). */
function faultOf(code: ExpoSpeechRecognitionErrorCode): SpeechFault | null {
  if (code === 'aborted') return null;
  if (code === 'not-allowed') return 'blocked';
  if (code === 'service-not-allowed' || code === 'language-not-supported') return 'unsupported';
  return 'other';
}

function createEngine(mod: NativeSpeech): SpeechEngine {
  const supportsOnDevice = () => {
    try {
      return mod.supportsOnDeviceRecognition();
    } catch {
      return false;
    }
  };
  return {
    available: () => {
      try {
        return mod.isRecognitionAvailable();
      } catch {
        return false;
      }
    },
    promptsOnStart: false,
    permission: async () => toPermission(await mod.getPermissionsAsync()),
    requestPermission: async () => toPermission(await mod.requestPermissionsAsync()),
    start: (handlers) => {
      const finals: string[] = [];
      let interim = '';
      let heard = false;
      // The module is one recognizer for the whole app: an 'end' that reaches these listeners
      // before this session's own 'start' or error belongs to an older session.
      let opened = false;
      let retry = false;
      let onDevice = onDeviceWorks && supportsOnDevice();
      const subscriptions: { remove: () => void }[] = [];
      const begin = () =>
        mod.start({
          lang: deviceLanguage(),
          interimResults: true,
          continuous: true,
          maxAlternatives: 1,
          requiresOnDeviceRecognition: onDevice,
          addsPunctuation: true,
          iosTaskHint: 'dictation',
          androidAudioFocus: true,
        });
      subscriptions.push(
        mod.addListener('start', () => {
          opened = true;
          handlers.onStart();
        }),
        mod.addListener('result', (event) => {
          const text = event.results[0]?.transcript ?? '';
          if (event.isFinal) {
            if (text.trim()) finals.push(text);
            interim = '';
          } else {
            interim = text;
          }
          const all = joinTranscript([...finals, interim]);
          if (!all) return;
          heard = true;
          handlers.onText(all);
        }),
        mod.addListener('error', (event) => {
          opened = true;
          if (onDevice && !heard && !retry && ON_DEVICE_FAILURES.has(event.error)) {
            retry = true;
            onDeviceWorks = false;
            return;
          }
          const fault = faultOf(event.error);
          if (fault) handlers.onError(fault);
        }),
        mod.addListener('end', () => {
          if (!opened) return;
          if (retry) {
            retry = false;
            opened = false;
            onDevice = false;
            begin();
            return;
          }
          for (const s of subscriptions) s.remove();
          handlers.onEnd();
        }),
      );
      begin();
      return { stop: () => mod.stop(), abort: () => mod.abort() };
    },
  };
}

/** null in Expo Go and in any build without the module: the mic hides. */
export const engine: SpeechEngine | null = native ? createEngine(native) : null;
