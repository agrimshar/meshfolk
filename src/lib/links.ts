// Links that leave the app.
import { env } from './env';

/**
 * The link inside the QR code: `${EXPO_PUBLIC_WEB_URL}/c/<token>`. A phone camera opens
 * it in the web build (app/c/[token].tsx). Inside the app the same route also answers
 * `meshfolk://c/<token>`.
 */
export function connectUrl(token: string): string {
  return `${env.webUrl}/c/${encodeURIComponent(token)}`;
}
