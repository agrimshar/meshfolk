// What a browser is told about hearing from Meshfolk. Pure: webNoticeModel.test.ts.
export const webNoticeCopy = {
  title: 'Here you only hear when you open meshfolk',
  getApp: 'Get the app',
  how: 'What you can do',
  close: 'Close',
} as const;

const body = {
  app: 'Nothing can reach you in a browser. The app tells you when someone asks for your help, says yes or writes to you.',
  /** Nobody finds "Add to Home Screen" by themselves, so it names the way there. */
  iphone: 'Nothing can reach you in a browser, so look in now and then. To keep it one tap away, press Share, then Add to Home Screen.',
  android: "Nothing can reach you in a browser, so look in now and then. To keep it one tap away, open your browser's menu, then press Add to Home screen.",
  /** A computer, or already on the home screen. */
  other: 'Nothing can reach you here while it is closed, so look in now and then.',
} as const;

export type WebNotice = { body: string; /** The app in the store of this phone, or null. */ store: string | null };

export function webNotice(i: { userAgent: string; installed: boolean; store: string | null }): WebNotice {
  if (i.store) return { body: body.app, store: i.store };
  const place = i.installed ? 'other' : /android/i.test(i.userAgent) ? 'android' : /iphone|ipad|ipod/i.test(i.userAgent) ? 'iphone' : 'other';
  return { body: body[place], store: null };
}
