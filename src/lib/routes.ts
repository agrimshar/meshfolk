// Every place an action can send the person. Pure (no expo-router import), so the view models
// in src/features/*/model.ts can build hrefs and still run in unit tests. nav.ts re-exports it.
export const routes = {
  network: '/network',
  people: '/network/people',
  meet: '/meet',
  scan: '/meet/scan',
  inbox: '/inbox',
  /** Inbox opened on the Requests segment (after "Send to Sam", frame 20 -> 21). */
  inboxRequests: '/inbox?segment=requests',
  inboxChats: '/inbox?segment=chats',
  pastRequests: '/inbox/past-requests',
  /** Who else could help: the people I met, for an ask (src/features/inbox). */
  askSomeone: '/ask',
  askSomeoneElse: (requestId: string) => `/ask?from=${requestId}`,
  /** The asks I keep: what was found, until when (src/features/network). */
  asks: '/asks',
  /** Picking whom to introduce for one ask. */
  pick: (requestId: string) => `/pick/${requestId}`,
  /**
   * Introduce two people I met. Each step is a screen: pick (`first` is known on a person's page),
   * a line to each, what they will `see`. `from`: it began on People, or on the list of
   * introductions I made, so it ends there; without it, on the first one's page.
   */
  introduce: (to: { first?: string; second?: string; see?: boolean; from?: 'people' | 'list' }) => {
    const query = [to.first && `with=${to.first}`, to.second && `and=${to.second}`, to.see && 'see=1', to.from && `from=${to.from}`].filter(Boolean).join('&');
    return query ? `/introduce?${query}` : '/introduce';
  },
  /** The introductions I made, with the thanks. */
  introductions: '/introductions',
  profile: '/profile',
  /** Everything that is not about me: notifications, privacy, appearance, account (from Your profile). */
  settings: '/settings',
  /** The AI helper: on or off, what is sent and to whom. */
  aiHelper: '/settings/ai',
  /** The people I blocked (fixes F7), from Settings. */
  blocked: '/profile/blocked',
  signIn: '/sign-in',
  email: '/email',
  name: '/name',
  sentence: '/sentence',
  tags: '/tags',
  /** Terms and Privacy Policy, outside the gate (src/features/legal). */
  terms: '/terms',
  privacy: '/privacy',
  /** Help, open to everyone like the two above (src/features/legal). */
  help: '/help',
  rules: '/help/rules',
  childSafety: '/help/child-safety',
  deleteAccountHelp: '/help/delete-account',
  chat:(conversationId: string) => `/chat/${conversationId}`,
  person: (contactId: string) => `/person/${contactId}`,
  /** The same page with my empty private line open: for a press that said "Write a private line". */
  writeLine: (contactId: string) => `/person/${contactId}?write=1`,
  intro: (contactId: string) => `/intro/${contactId}`,
  /** The page of a scanned code opened as a link: "Connect" there asks its owner. */
  connect: (token: string) => `/c/${encodeURIComponent(token)}`,
} as const;

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/**
 * True for an id from a route (/chat/<id>, /person/<id>, /intro/<id>) that the server can read:
 * a uuid. Anything else (a typed or broken link) is shown as unavailable without a request,
 * since the server would only answer 400.
 */
export function isRouteId(id: string | undefined | null): id is string {
  return typeof id === 'string' && UUID.test(id);
}

/**
 * Where Back goes. With history, pop it (null). Without (a page opened by URL, a reload on
 * web), replace with the screen's logical parent, or Network when the caller names none.
 */
export function backTarget(canGoBack: boolean, fallback?: string): string | null {
  return canGoBack ? null : (fallback ?? routes.network);
}

/** The parts of a navigation state that Back reads (React Navigation's state, untyped). */
export type BackState = {
  type?: string;
  index?: number;
  routes: { state?: BackState }[];
};

/**
 * Is there a screen below the focused one in its own stack? Walks the focused path down to
 * the innermost stack and reads its index. Tab navigators are skipped: their history is the
 * order tabs were pressed (or the first tab), not a screen below this one, so a Scan opened
 * by link (Meet's stack holds only Scan) has nothing below and Close goes to its parent, not
 * to Network. A state not typed yet (a link's partial state) counts as a stack.
 */
export function hasScreenBelow(state: BackState | undefined): boolean {
  let below = false;
  let current = state;
  while (current && current.routes.length > 0) {
    const index = current.index ?? current.routes.length - 1;
    if (current.type !== 'tab' && current.type !== 'drawer') below = index > 0;
    current = current.routes[index]?.state;
  }
  return below;
}

/** Signed-in places a link may open: the tabs and the screens outside them. */
const SIGNED_IN_PATH = /^\/(network|meet|inbox|chat|person|intro|profile|settings|ask|asks|pick|introduce|introductions)(\/|\?|$)/;

/** expo-linking's parse() of a URL. */
export type ParsedLink = {
  scheme: string | null;
  hostname: string | null;
  path: string | null;
  queryParams?: Record<string, string | string[] | undefined> | null;
};

/**
 * The app path a link opens, with its query: web and universal links (https), Expo Go
 * (exp://host/--/chat/<id>, the prefix already removed by parse) and the app scheme
 * (meshfolk://chat/<id>, where the first part arrives as the hostname).
 */
export function linkPath(link: ParsedLink): string {
  const ownScheme = link.scheme !== null && !/^(https?|exps?)$/.test(link.scheme);
  const parts = [ownScheme ? link.hostname : null, link.path].filter((p): p is string => Boolean(p));
  const path = `/${parts.join('/').replace(/^\/+/, '')}`;
  const query = new URLSearchParams();
  for (const [key, value] of Object.entries(link.queryParams ?? {})) {
    if (typeof value === 'string') query.append(key, value);
  }
  const search = query.toString();
  return search ? `${path}?${search}` : path;
}

/** A route only a signed-in, onboarded person can open. */
export function isSignedInPath(path: string): boolean {
  return SIGNED_IN_PATH.test(path);
}

/** A scanned code opened as a link (/c/<token>): it keeps its own rule (src/features/meet). */
export function isCodePath(path: string): boolean {
  return /^\/c\/[^/?]+/.test(path);
}

/**
 * Where to land after signing in, for a link that opened the app signed out: the link's
 * path when it is a signed-in route, else null (Sign in, onboarding, `/`, a `/c/<token>`
 * code, which keeps its own rule in src/features/meet/pendingConnect.ts, and the dev pages).
 */
export function returnPathFromLink(link: ParsedLink): string | null {
  const path = linkPath(link);
  return isSignedInPath(path) ? path : null;
}
