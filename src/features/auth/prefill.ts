// The first name Apple gave at sign in. Apple sends it once, on the very first
// authorization, and never puts it in the ID token, so it is kept on this device until
// onboarding uses it (cleared when the profile exists, and on sign out). Nothing is sent to
// the server until the person taps Continue on the name step.
import { createStore } from '@/lib/store';

export const applePrefillStore = createStore<string | null>(null, { persistKey: 'apple-first-name' });
