// Voice input for one text field (fixes handoff F5 and F23). One hook and one MicButton
// (drawn by <Field speech>), shared by the sentence fields and the Ask field.
//
// ─── Reference ─────────────────────────────────────────────────────────────────────────────
// useSpeechInput({ onResult, tidy? }) -> SpeechInput
//   onResult(text)  the field's new text, once per session (after `tidy` when given).
//   tidy(raw)       optional step between listening and the field. The sentence fields pass
//                   bioFromSpeech (src/features/profile/suggest.ts); the Ask field leaves it
//                   out, so the transcript goes in as it is.
//   SpeechInput     { available, phase, transcript, blocked, busy, toggle(), openSettings(),
//                   copy }. Put it in the screen hook's model and pass it whole to
//                   <Field speech={m.speech}>. Hold Continue, Save or Send while `busy`.
// Nothing here logs the transcript or sends it anywhere: only `tidy` does, and only the
// sentence's tidy (bio_from_speech) reaches the server.
// ────────────────────────────────────────────────────────────────────────────────────────
import { useEffect, useRef, useState } from 'react';
import { AccessibilityInfo, AppState, Linking, Platform } from 'react-native';

import { haptics } from '@/lib/haptics';

import {
  INITIAL_SPEECH_STATE,
  SpeechController,
  type SpeechControllerOptions,
  type SpeechPhase,
  type SpeechState,
} from './controller';
import { speechCopy, type SpeechCopy } from './copy';
import { engine } from './engine';

export type SpeechInputOptions = SpeechControllerOptions;

export type SpeechInput = {
  /** Draw the mic: a recognizer exists here and the permission is not off for good. */
  available: boolean;
  phase: SpeechPhase;
  /** The words heard, shown in the field instead of its value while listening, stopping and tidying. Null otherwise. */
  transcript: string | null;
  /** iOS and Android: the mic permission is off for good. Field shows "Microphone access is off" and Open Settings. */
  blocked: boolean;
  /** Starting, listening, stopping or tidying: hold Continue, Save and Send. */
  busy: boolean;
  /** The MicButton's onPress: start, or stop while listening. */
  toggle: () => void;
  /** Opens the app's page in the phone's Settings. */
  openSettings: () => void;
  copy: SpeechCopy;
};

export function useSpeechInput(options: SpeechInputOptions): SpeechInput {
  const [state, setState] = useState<SpeechState>(INITIAL_SPEECH_STATE);
  const latest = useRef(options);
  const controllerRef = useRef<SpeechController | null>(null);
  useEffect(() => {
    latest.current = options;
  });

  // One controller per mount (React's dev double mount makes a second one; the first is disposed).
  useEffect(() => {
    const controller = new SpeechController({
      engine,
      options: () => latest.current,
      onState: setState,
      haptic: haptics.light,
    });
    controllerRef.current = controller;
    controller.check();
    const subscription = AppState.addEventListener('change', (next) => {
      if (next === 'background') controller.stop();
      else if (next === 'active') controller.check();
    });
    return () => {
      subscription.remove();
      controller.dispose();
      controllerRef.current = null;
    };
  }, []);

  // VoiceOver hears the caption change; TalkBack and the web read Field's live region.
  useEffect(() => {
    if (state.phase === 'tidying' && Platform.OS === 'ios') {
      AccessibilityInfo.announceForAccessibility(speechCopy.tidying);
    }
  }, [state.phase]);

  const { phase } = state;
  return {
    available: phase !== 'off',
    phase,
    transcript: state.transcript,
    blocked: state.blocked,
    busy: phase === 'starting' || phase === 'listening' || phase === 'stopping' || phase === 'tidying',
    toggle: () => controllerRef.current?.toggle(),
    openSettings: () => void Linking.openSettings(),
    copy: speechCopy,
  };
}
