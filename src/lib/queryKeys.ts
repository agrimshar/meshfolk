// Every TanStack Query key in the app, in one place, so invalidation never misses one.
// Add a key here before using it in src/features/<feature>/hooks.ts.
export const queryKeys = {
  /** My own profiles row (null = no row yet = onboarding). */
  myProfile: (userId: string | undefined) => ['profile', 'me', userId ?? 'none'] as const,
  network: ['network'] as const,
  profile: (contactId: string) => ['profile', contactId] as const,
  /** Every search result; invalidate with searchAll. */
  search: (text: string, tags: readonly string[]) => ['search', text, ...tags] as const,
  searchAll: ['search'] as const,
  /** The tags AI matched for an ask (never persisted beyond the cache's day). */
  searchAiTags: (text: string) => ['search-ai-tags', text] as const,
  inbox: ['inbox'] as const,
  pastRequests: ['past-requests'] as const,
  vouchCandidates: (requestId: string) => ['vouch-candidates', requestId] as const,
  /** Every request's vouch candidates; invalidate with this. */
  vouchCandidatesAll: ['vouch-candidates'] as const,
  /** AI drafts: an intro request to a mutual, a vouch note. Cached so reopening a popup is instant. */
  introDraft: (mutualId: string, ask: string) => ['draft', 'intro', mutualId, ask] as const,
  vouchDraft: (requestId: string, targetId: string) => ['draft', 'vouch', requestId, targetId] as const,
  /** Tag suggestions for a sentence (onboarding, Add a tag). */
  bioTags: (sentence: string) => ['bio-tags', sentence] as const,
  chats: ['chats'] as const,
  conversation: (conversationId: string) => ['conversation', conversationId] as const,
  /** Every chat's details (members, my membership); invalidate with this. */
  conversationAll: ['conversation'] as const,
  /** Messages of one chat, an infinite query, newest first. */
  messages: (conversationId: string) => ['messages', conversationId] as const,
  messagesAll: ['messages'] as const,
  blocked: ['blocked'] as const,
  tips: (userId: string | undefined) => ['tips', userId ?? 'none'] as const,
} as const;
