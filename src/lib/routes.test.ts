import { describe, expect, it } from 'vitest';

import { backTarget, hasScreenBelow, isCodePath, isRouteId, linkPath, returnPathFromLink, routes, type BackState } from './routes';

describe('ids from routes', () => {
  it('accepts a uuid in any case', () => {
    expect(isRouteId('3f1c2a4e-8b7d-4c3a-9e2f-1a2b3c4d5e6f')).toBe(true);
    expect(isRouteId('3F1C2A4E-8B7D-4C3A-9E2F-1A2B3C4D5E6F')).toBe(true);
  });
  it('refuses anything else, so no request goes out', () => {
    for (const id of [undefined, null, '', 'sam', '123', '3f1c2a4e-8b7d-4c3a-9e2f-1a2b3c4d5e6', '3f1c2a4e8b7d4c3a9e2f1a2b3c4d5e6f', ' 3f1c2a4e-8b7d-4c3a-9e2f-1a2b3c4d5e6f']) {
      expect(isRouteId(id)).toBe(false);
    }
  });
});

describe('Back', () => {
  it('pops the history when there is one, whatever the parent', () => {
    expect(backTarget(true, routes.meet)).toBeNull();
    expect(backTarget(true)).toBeNull();
  });
  it('replaces with the logical parent when the page was opened by URL or reloaded', () => {
    expect(backTarget(false, routes.meet)).toBe('/meet');
    expect(backTarget(false, routes.inboxChats)).toBe('/inbox?segment=chats');
    expect(backTarget(false, routes.inboxRequests)).toBe('/inbox?segment=requests');
    expect(backTarget(false, routes.signIn)).toBe('/sign-in');
    expect(backTarget(false, routes.name)).toBe('/name');
    expect(backTarget(false, routes.sentence)).toBe('/sentence');
  });
  it('goes to Network when the caller names no parent', () => {
    expect(backTarget(false)).toBe('/network');
  });
});

// Navigation states as React Navigation holds them: the root stack, the tabs, each tab's stack.
const stack = (index: number, ...routes: { state?: BackState }[]): BackState => ({ type: 'stack', index, routes });
const tabs = (index: number, ...routes: { state?: BackState }[]): BackState => ({ type: 'tab', index, routes });
const screen = {};
const tabsAt = (state: BackState) => ({ state });

describe('Back goes back only to a screen below in its own stack (hasScreenBelow)', () => {
  it('Scan opened by link: nothing under it in Meet, so Close replaces with Meet (not the Network tab)', () => {
    // The tab history holds Network (backBehavior firstRoute), but that is not a screen below.
    const state = stack(0, tabsAt(tabs(1, { state: stack(0, screen) }, { state: stack(0, screen) })));
    expect(hasScreenBelow(state)).toBe(false);
    expect(backTarget(hasScreenBelow(state), routes.meet)).toBe('/meet');
  });
  it('Scan opened from Meet: Meet is below, so Close pops', () => {
    const state = stack(0, tabsAt(tabs(1, { state: stack(0, screen) }, { state: stack(1, screen, screen) })));
    expect(hasScreenBelow(state)).toBe(true);
  });
  it('a person page pushed over All people pops back to All people', () => {
    const state = stack(1, tabsAt(tabs(0, { state: stack(1, screen, screen) })), screen);
    expect(hasScreenBelow(state)).toBe(true);
  });
  it('a chat opened by link is alone in the root stack: replace with its parent', () => {
    expect(hasScreenBelow(stack(0, screen))).toBe(false);
    expect(backTarget(hasScreenBelow(stack(0, screen)), routes.inboxChats)).toBe('/inbox?segment=chats');
  });
  it('Past requests opened by link: alone in the Inbox stack', () => {
    const state = stack(0, tabsAt(tabs(2, { state: stack(0, screen) }, { state: stack(0, screen) }, { state: stack(0, screen) })));
    expect(hasScreenBelow(state)).toBe(false);
  });
  it('Past requests opened from Inbox pops back to Inbox', () => {
    const state = stack(0, tabsAt(tabs(2, { state: stack(0, screen) }, { state: stack(0, screen) }, { state: stack(1, screen, screen) })));
    expect(hasScreenBelow(state)).toBe(true);
  });
  it('the email screen over Sign in pops; alone (opened by URL) it replaces', () => {
    expect(hasScreenBelow(stack(0, { state: stack(1, screen, screen) }))).toBe(true);
    expect(hasScreenBelow(stack(0, { state: stack(0, screen) }))).toBe(false);
  });
  it('a partial state from a link (no type, no index) counts as a stack at its last route', () => {
    expect(hasScreenBelow({ routes: [{ state: { routes: [{}] } }] })).toBe(false);
    expect(hasScreenBelow({ routes: [{}, {}] })).toBe(true);
    expect(hasScreenBelow(undefined)).toBe(false);
  });
});

describe('after sign in, the route a link opened (returnPathFromLink)', () => {
  const web = (path: string, queryParams = {}) => ({ scheme: 'http', hostname: 'localhost', path, queryParams });
  it('keeps signed-in routes, with their query', () => {
    expect(returnPathFromLink(web('chat/8e462ec5-2b5c-4991-bb15-15635f999e8c'))).toBe('/chat/8e462ec5-2b5c-4991-bb15-15635f999e8c');
    expect(returnPathFromLink(web('person/3f6fbc63-b6ea-47e0-93fb-fd65267355da'))).toBe('/person/3f6fbc63-b6ea-47e0-93fb-fd65267355da');
    expect(returnPathFromLink(web('inbox/past-requests'))).toBe('/inbox/past-requests');
    expect(returnPathFromLink(web('profile'))).toBe('/profile');
    expect(returnPathFromLink(web('pick/3f6fbc63-b6ea-47e0-93fb-fd65267355da'))).toBe('/pick/3f6fbc63-b6ea-47e0-93fb-fd65267355da');
    expect(returnPathFromLink(web('ask', { from: 'r1' }))).toBe('/ask?from=r1');
    expect(returnPathFromLink(web('inbox', { segment: 'requests' }))).toBe('/inbox?segment=requests');
    expect(returnPathFromLink(web('meet/scan'))).toBe('/meet/scan');
  });
  it('drops everything else: the start, Sign in, onboarding, a code link, dev pages', () => {
    for (const path of [null, '', 'sign-in', 'email', 'name', 'sentence', 'tags', 'c/abc', 'dev/gallery', 'profiles', 'networking']) {
      expect(returnPathFromLink(web(path as string))).toBeNull();
    }
  });
  it('reads Expo Go links (prefix removed by parse) and the app scheme (first part in hostname)', () => {
    expect(returnPathFromLink({ scheme: 'exp', hostname: null, path: 'chat/x1', queryParams: {} })).toBe('/chat/x1');
    expect(returnPathFromLink({ scheme: 'meshfolk', hostname: 'chat', path: 'x1', queryParams: {} })).toBe('/chat/x1');
    expect(returnPathFromLink({ scheme: 'meshfolk', hostname: 'profile', path: null, queryParams: {} })).toBe('/profile');
    expect(returnPathFromLink({ scheme: 'exp', hostname: null, path: null, queryParams: {} })).toBeNull();
  });
});

describe('the path a launch link opens (linkPath, isCodePath)', () => {
  it('keeps code links apart: they land on their own screen, whatever the session', () => {
    const code = linkPath({ scheme: 'exp', hostname: null, path: 'c/AbC123', queryParams: {} });
    expect(code).toBe('/c/AbC123');
    expect(isCodePath(code)).toBe(true);
    expect(returnPathFromLink({ scheme: 'exp', hostname: null, path: 'c/AbC123', queryParams: {} })).toBeNull();
    expect(isCodePath('/c/')).toBe(false);
    expect(isCodePath('/chat/x')).toBe(false);
  });
  it('drops list values from the query', () => {
    expect(linkPath({ scheme: 'https', hostname: 'meshfolk.app', path: 'inbox', queryParams: { segment: 'chats', x: ['a', 'b'] } })).toBe('/inbox?segment=chats');
  });
});

describe('introduce two people', () => {
  it('names each step in the address, so Back and a reload land on it', () => {
    expect(routes.introduce({})).toBe('/introduce');
    expect(routes.introduce({ first: 'a' })).toBe('/introduce?with=a');
    expect(routes.introduce({ first: 'a', second: 'b' })).toBe('/introduce?with=a&and=b');
    expect(routes.introduce({ first: 'a', second: 'b', see: true, from: 'list' })).toBe('/introduce?with=a&and=b&see=1&from=list');
  });
});
