// The code on its way (emailStep.ts), kept on this device. Signing out forgets it.
import { createStore } from '@/lib/store';

import type { EmailStep } from './emailStep';

export const emailStepStore = createStore<EmailStep | null>(null, { persistKey: 'email-step' });
