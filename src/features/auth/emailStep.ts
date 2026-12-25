// A code is on its way to this address: to set a new password, or to confirm a new account. Kept on
// the device, because the person leaves for their mail app and a phone's browser may load the page
// again on the way back (emailStepStore.ts). Pure.

export type EmailStep = { for: 'reset' | 'confirm'; email: string; sentAt: number };

/** How long the code in an email works (otp_expiry in supabase/config.toml). */
export const CODE_MS = 60 * 60_000;
/** The server sends one address one email a minute (max_frequency, hosted). */
export const RESEND_MS = 60_000;

/** The step while its code can still work, else null. */
export function liveStep(step: EmailStep | null, now: number): EmailStep | null {
  return step && now - step.sentAt < CODE_MS ? step : null;
}

/** Whole seconds until the next email may be asked for; 0 when it may be now. */
export function resendIn(step: EmailStep | null, now: number): number {
  return step ? Math.max(0, Math.ceil((step.sentAt + RESEND_MS - now) / 1000)) : 0;
}

/** The digits of a code, however it was typed or pasted ("123 456"). */
export const codeDigits = (text: string): string => text.replace(/\D/g, '').slice(0, 10);
