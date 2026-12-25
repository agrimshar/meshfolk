// Typed server functions. `api` has one method per Postgres function (see
// src/lib/api.ts, owned by the backend). Screens call these only through the hooks in
// src/features/<feature>/hooks.ts, never directly from a component.
import { createApi } from './api';
import { sessionKeeper, supabase } from './supabase';

export const api = createApi(supabase, sessionKeeper.renewed);
export { supabase };
