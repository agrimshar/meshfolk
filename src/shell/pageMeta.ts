// The title of every route on the web: the browser tab, the history list, what a screen reader
// says after a page change, and what a messaging app shows beside a link. One table, used twice:
//
// - Each route file in app/ exports `generateMetadata`, which writes the title (and, for the
//   pages that anyone may open, a description and a link preview) into the exported HTML.
// - <PageTitle> (./PageTitle.web.tsx) sets the same title while the app runs.
//
// A title never holds a name: it stays in the browser's history. A new route adds a line here
// and its export; pageMeta.test.ts names the file that has none.
import type { Metadata } from 'expo-router/server';

export const APP_NAME = 'meshfolk';
const ABOUT = 'The private app for the people you have actually met, and who they can introduce you to.';

type PageMeta = {
  /** Without the app's name. '' for the app's name alone. */
  title: string;
  /** Only for a page that anyone may open signed out; every other page is kept out of search. */
  description?: string;
};

export const pageMeta: Record<string, PageMeta> = {
  '/': { title: '', description: ABOUT },
  '/sign-in': { title: 'Sign in', description: ABOUT },
  '/email': { title: 'Continue with email' },
  '/name': { title: 'Your name' },
  '/sentence': { title: 'Your sentence' },
  '/tags': { title: 'Your tags' },
  '/network': { title: 'Network' },
  '/network/people': { title: 'All people' },
  '/meet': { title: 'Meet' },
  '/meet/scan': { title: 'Scan' },
  '/inbox': { title: 'Inbox' },
  '/inbox/past-requests': { title: 'Past requests' },
  '/ask': { title: 'Ask someone' },
  '/asks': { title: 'Still looking for' },
  '/pick/[id]': { title: 'Introduce someone' },
  '/introduce': { title: 'Introduce two people' },
  '/introductions': { title: 'Introductions you made' },
  '/chat/[id]': { title: 'Chat' },
  '/person/[id]': { title: 'Connection' },
  '/intro/[id]': { title: 'Introduction' },
  '/profile': { title: 'Your profile' },
  '/profile/blocked': { title: 'Blocked people' },
  '/settings': { title: 'Settings' },
  '/settings/ai': { title: 'AI helper' },
  '/c/[token]': { title: 'Connect' },
  '/terms': { title: 'Terms', description: 'The rules for using meshfolk.' },
  '/privacy': { title: 'Privacy Policy', description: 'What meshfolk stores, who can see it, and what stays on your phone.' },
  '/help': { title: 'Help and contact', description: 'How to reach the people behind meshfolk, and answers to common questions.' },
  '/help/rules': { title: 'Community rules', description: 'What we expect from everyone on meshfolk, and what happens when someone breaks a rule.' },
  '/help/child-safety': { title: 'Child safety', description: 'meshfolk is for adults. How we act on child sexual abuse and exploitation, and how to report it.' },
  '/help/delete-account': { title: 'Delete your account', description: 'How to delete your meshfolk account and your data, and what is kept.' },
  '/+not-found': { title: 'Page not found' },
  '/dev/gallery': { title: 'Gallery' },
  '/dev/harness': { title: 'Harness' },
  '/dev/bump': { title: 'Bump' },
};

/** "Inbox | meshfolk". A route without a line gets the app's name. */
export function pageTitle(pattern: string): string {
  const title = pageMeta[pattern]?.title;
  return title ? `${title} | ${APP_NAME}` : APP_NAME;
}

/**
 * What a route file exports: `export const generateMetadata = () => pageMetadata('/inbox');`.
 * It runs while the web build is exported, never on a phone.
 */
export function pageMetadata(pattern: string): Metadata {
  const title = pageTitle(pattern);
  const description = pageMeta[pattern]?.description;
  const site = process.env.EXPO_PUBLIC_WEB_URL?.replace(/\/+$/, '');
  return {
    title,
    description: description ?? ABOUT,
    ...(description ? {} : { robots: { index: false } }),
    openGraph: {
      title,
      description: description ?? ABOUT,
      siteName: APP_NAME,
      type: 'website',
      ...(site ? { images: { url: `${site}/icons/link-card.png`, width: 1200, height: 630, alt: APP_NAME } } : {}),
    },
  };
}
