import { describe, expect, it } from 'vitest';

import { webNotice, webNoticeCopy } from './webNoticeModel';

const iphone = 'Mozilla/5.0 (iPhone; CPU iPhone OS 26_1 like Mac OS X) AppleWebKit/605.1.15 Version/26.1 Mobile/15E148 Safari/604.1';
const android = 'Mozilla/5.0 (Linux; Android 16; Pixel 10) AppleWebKit/537.36 Chrome/143.0.0.0 Mobile Safari/537.36';
const mac = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 Chrome/143.0.0.0 Safari/537.36';
const at = (userAgent: string, o: { installed?: boolean; store?: string | null } = {}) => webNotice({ userAgent, installed: false, store: null, ...o });

describe('what a browser is told about hearing', () => {
  it('names the way to the home screen of that phone', () => {
    expect(at(iphone).body).toContain('press Share, then Add to Home Screen');
    expect(at(android).body).toContain("browser's menu");
  });
  it('leaves it out on a computer and where it is there already', () => {
    for (const { body } of [at(mac), at(iphone, { installed: true })]) expect(body).not.toMatch(/home screen/i);
  });
  it('the app, where this phone can get it, and then nothing else', () => {
    expect(at(iphone, { store: 'https://store.test/app' })).toEqual({ body: expect.not.stringMatching(/home screen/i), store: 'https://store.test/app' });
  });
  it('uses none of the banned words', () => {
    const words = [webNoticeCopy.title, at(iphone).body, at(android).body, at(mac).body, at(mac, { store: 'x' }).body].join(' ');
    expect(words).not.toMatch(/verified|trusted|secure|proves|friends|followers|declined|rejected|expired|!/i);
  });
});
