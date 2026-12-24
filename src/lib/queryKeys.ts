// Every TanStack Query key in the app, in one place, so invalidation never misses one.
// Add a key here before using it in src/features/<feature>/hooks.ts.
export const queryKeys = {
  /** My own profiles row (null = no row yet = onboarding). */
  myProfile: (userId: string | undefined) => ['profile', 'me', userId ?? 'none'] as const,
  network: ['network'] as const,
  /** My live code on Meet (F21). In memory only: src/lib/query.ts never persists it. */
  qrToken: ['qr-token'] as const,
  /** People who opened my code as a link and wait for my yes (get_link_asks). */
  linkAsks: ['link-asks'] as const,
  /** What became of the ask I sent for this code (my_link_ask knows the newest one only). */
  myLinkAsk: (token: string) => ['my-link-ask', token] as const,
  profile: (contactId: string) => ['profile', contactId] as const,
  /** The dated facts a contact and I share (get_story). */
  story: (contactId: string) => ['story', contactId] as const,
  storyAll: ['story'] as const,
  /** Every search result; invalidate with searchAll. */
  search: (text: string, tags: readonly string[]) => ['search', text, ...tags] as const,
  searchAll: ['search'] as const,
  /** The tags AI matched for an ask. */
  searchAiTags: (text: string) => ['search-ai-tags', text] as const,
  inbox: ['inbox'] as const,
  pastRequests: ['past-requests'] as const,
  /** Introductions of two people, for the Inbox (get_inbox_introductions). */
  inboxIntroductions: ['inbox-introductions'] as const,
  /** Introductions I made, and the threads in my network picture (get_introductions). */
  introductions: ['introductions'] as const,
  /** The introductions I can still say thank you for (get_open_thanks). */
  openThanks: ['open-thanks'] as const,
  /** The asks I keep (get_kept_asks). */
  keptAsks: ['kept-asks'] as const,
  /** The one card on Network (get_next_step). */
  nextStep: ['next-step'] as const,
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
  /** What my phones may be told (get_notification_settings). */
  notificationSettings: ['notification-settings'] as const,
  /** My ask limits and the mutuals I may not ask now (get_ask_status, fixes F24). */
  askStatus: ['ask-status'] as const,
  /** Tags the people a mutual can introduce me to hold (get_ask_topics, fixes F23). */
  askTopics: (mutualId: string) => ['ask-topics', mutualId] as const,
  /** Every mutual's topics; invalidate with this. */
  askTopicsAll: ['ask-topics'] as const,
  /** AI suggested asks for a mutual and its topics (suggest_asks, fixes F23). */
  suggestedAsks: (mutualId: string, tags: readonly string[]) => ['suggested-asks', mutualId, ...tags] as const,
  /** Every suggested-asks entry for one mutual (dropped when they leave my network, F20). */
  suggestedAsksFor: (mutualId: string) => ['suggested-asks', mutualId] as const,
  /** Every intro draft to one mutual (dropped when they leave my network, F20). */
  introDraftsFor: (mutualId: string) => ['draft', 'intro', mutualId] as const,
  /** The version of each list that live updates watch (src/lib/realtime/versions.ts). Not a call. */
  versions: ['versions'] as const,
} as const;
