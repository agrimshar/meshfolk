// "What can people come to you for?" is still to be asked on this device: right after the name, or,
// when the person joined by scanning a code, once they have met the person in front of them. Asked
// once: "Later" ends it, and Your profile keeps the place for it. Signing out forgets it.
import { createStore } from '@/lib/store';

import { EMPTY_DRAFT, type OnboardingDraft } from './model';

/** Which way the person came to it; null: not due. */
export const aboutStore = createStore<'name' | 'connection' | null>(null, { persistKey: 'about-due' });

/** What was typed and tapped so far, on this device, until it is saved. */
export const onboardingDraft = createStore<OnboardingDraft>(EMPTY_DRAFT, { persistKey: 'joining' });
