// Voice input (fixes handoff F5, F23). See the reference at the top of useSpeechInput.ts.
export { useSpeechInput, type SpeechInput, type SpeechInputOptions } from './useSpeechInput';
export type { SpeechPhase } from './controller';
export { speechCopy, type SpeechCopy } from './copy';
export { MAX_TRANSCRIPT, cutAtWord } from './text';
