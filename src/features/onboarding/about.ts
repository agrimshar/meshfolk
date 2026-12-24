// "What can people come to you for?" is still to be asked on this device: right after the name, or,
// when the person joined by scanning a code, once they have met the person in front of them. "Later"
// ends the steps; one line asks once more the next day (useAboutAgain.ts), and Your profile keeps
// the place for it. Signing out forgets it all.
import { createStore } from '@/lib/store';

import { EMPTY_DRAFT, type AboutLater, type OnboardingDraft } from './model';

/** Which way the person came to it; null: not due. */
export const aboutStore = createStore<'name' | 'connection' | null>(null, { persistKey: 'about-due' });

/** "Later" was pressed; null: it was not. */
export const aboutLaterStore = createStore<AboutLater | null>(null, { persistKey: 'about-later' });

/** What was typed and tapped so far, on this device, until it is saved. */
export const onboardingDraft = createStore<OnboardingDraft>(EMPTY_DRAFT, { persistKey: 'joining' });
