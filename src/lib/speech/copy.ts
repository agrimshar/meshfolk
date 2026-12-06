// The words of voice input (fixes handoff F5). "Tidying…", "Microphone access is off" and
// "Open Settings" are the handoff's own words. The two labels of the mic button are not in
// the frames or the handoff (F13 asks every icon-only button for one).
export const speechCopy = {
  /** MicButton, idle (screen readers). */
  dictate: 'Dictate',
  /** MicButton while it listens. */
  stop: 'Stop dictation',
  /** Under the field while the AI tidies the words. */
  tidying: 'Tidying…',
  /** Under the field when the mic permission is off for good (iOS and Android only). */
  micOff: 'Microphone access is off',
  /** Text button next to it: the app's page in the phone's Settings. */
  openSettings: 'Open Settings',
} as const;

export type SpeechCopy = typeof speechCopy;
