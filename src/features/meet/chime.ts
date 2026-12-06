// The Connected chime (F12): assets/sounds/connected.m4a, made by scripts/make-chime.mjs.
// - Native: expo-audio, played the "ambient" way: the iOS silent switch mutes it
//   (playsInSilentMode false), and it mixes with music already playing. Android: silent and
//   vibrate modes mute it.
// - Web: a browser plays sound only after a tap on the page. prepareChime() makes the player and
//   unlocks it on the first click, touch or key press anywhere; Scan, "Scan again" and "Connect"
//   unlock it too (unlockChime). Still blocked: the chime is skipped without a word.
// Never throws: a missing or blocked sound never stops a connection.
import { createAudioPlayer, setAudioModeAsync, type AudioPlayer } from 'expo-audio';
import { Platform } from 'react-native';

const CHIME: number = require('@/assets/sounds/connected.m4a');
const UNLOCK_EVENTS = ['click', 'touchend', 'keydown'] as const;

const web = Platform.OS === 'web';
let player: AudioPlayer | null = null;
let unlocked = !web;
let listening = false;

function getPlayer(): AudioPlayer | null {
  if (player) return player;
  if (web && typeof window === 'undefined') return null; // web static rendering
  try {
    player = createAudioPlayer(CHIME);
  } catch {
    player = null;
  }
  return player;
}

/**
 * Web, inside a tap: play muted and stop at once. After that the page may play this sound
 * without a tap (Safari needs it per sound; Chrome needs any tap on the page).
 */
export function unlockChime(): void {
  if (unlocked) return;
  const p = getPlayer();
  if (!p) return;
  try {
    p.muted = true;
    p.play();
    p.pause();
    p.muted = false;
    void p.seekTo(0);
    unlocked = true;
  } catch {
    // Try again on the next tap.
  }
}

function onFirstGesture() {
  unlockChime();
  if (!unlocked) return;
  for (const type of UNLOCK_EVENTS) document.removeEventListener(type, onFirstGesture, true);
  listening = false;
}

/** Make the player early (Meet mounts), and on the web unlock it on the first tap anywhere. */
export function prepareChime(): void {
  getPlayer();
  if (!web || unlocked || listening || typeof document === 'undefined') return;
  listening = true;
  for (const type of UNLOCK_EVENTS) document.addEventListener(type, onFirstGesture, true);
}

/** Play once from the start. Skipped quietly when the browser blocks it or audio fails. */
export async function playChime(): Promise<void> {
  const p = getPlayer();
  if (!p) return;
  try {
    if (!web) await setAudioModeAsync({ playsInSilentMode: false, interruptionMode: 'mixWithOthers' });
    await p.seekTo(0);
    p.play();
  } catch {
    // No sound this time.
  }
}
