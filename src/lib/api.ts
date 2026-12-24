// Meshfolk backend contract. The app talks to Supabase only through createApi(client).
//
//   const api = createApi(supabase);
//   const inbox = await api.getInbox();
//
// Every method needs a signed-in client unless it says otherwise, and throws ApiError on
// failure (see ApiErrorCode in api.types.ts). Methods map one to one to the Postgres
// functions in supabase/migrations, plus the direct table reads and the one insert the app
// may do (messages, my notifications; sending a message) and the `ai` Edge Function.
//
// The methods live in src/lib/api/<domain>.ts, and what the server answers in
// src/lib/contract/<domain>.ts: one schema per answer, checked on every call, and the type read
// from it. A new feature adds those two files, one line in createApi below, one line with its
// types in api.types.ts, and a case per method in tests/backend/contract.test.ts.
//
// No runtime import from node_modules, and relative imports end in .ts, so plain Node can load
// this file (tests/backend/seed-dev.ts).

import { aiApi } from './api/ai.ts';
import { chatsApi, chatsRealtime } from './api/chats.ts';
import { connectApi } from './api/connect.ts';
import { createContext, type MeshfolkClient } from './api/context.ts';
import { introduceApi } from './api/introduce.ts';
import { createLive } from './api/live.ts';
import { memoryApi } from './api/memory.ts';
import { networkApi } from './api/network.ts';
import { nextStepApi } from './api/nextStep.ts';
import { notificationsApi, notificationsRealtime } from './api/notifications.ts';
import { profileApi } from './api/profile.ts';
import { requestsApi } from './api/requests.ts';
import { safetyApi } from './api/safety.ts';
import { versionsApi } from './api/versions.ts';

export { conversationTopic } from './api/chats.ts';
export { ApiError, isApiError, type MeshfolkClient } from './api/context.ts';
export { liveTopic } from './api/live.ts';
export { configureContract, type ContractBreak } from './contract/check.ts';

export function createApi(client: MeshfolkClient, renewed?: () => Promise<void>) {
  const context = createContext(client, renewed);
  const live = createLive(context);
  return {
    ...profileApi(context),
    ...connectApi(context),
    ...networkApi(context),
    ...memoryApi(context),
    ...requestsApi(context),
    ...introduceApi(context),
    ...nextStepApi(context),
    ...chatsApi(context),
    ...notificationsApi(context),
    ...safetyApi(context),
    ...versionsApi(context),
    ai: aiApi(context),
    realtime: {
      /** Whether live updates arrive now. */
      status: live.status,
      ...notificationsRealtime(live),
      ...chatsRealtime(context, live),
    },
  };
}

export type MeshfolkApi = ReturnType<typeof createApi>;
