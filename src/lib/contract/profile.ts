// My own profile, and build 1's first-time tips.
import { person, tags } from './people.ts';
import { bool, type Infer, isoDateTime, list, nullable, object, oneOf, text } from './schema.ts';

export const myProfile = object({
  ...person.fields,
  bio: nullable(text),
  tags,
  created_at: isoDateTime,
  updated_at: isoDateTime,
  /** When I finished or skipped the guided tour, on any device (markTourDone). null: show it. */
  tour_done_at: nullable(isoDateTime),
  /** My choice about AI. null: not asked yet, which counts as no. */
  ai_enabled: nullable(bool),
  /** When I said I am 18 or older. null: not asked yet. */
  adult_confirmed_at: nullable(isoDateTime),
});
/** My own profile row. */
export type MyProfile = Infer<typeof myProfile>;

/** getMyProfile(): null until onboarding is finished. */
export const myProfileOrNone = nullable(myProfile);

/** Arguments of updateProfile(). Leave a field out to keep it. bio '' clears it; tags [] clears them. */
export interface UpdateProfileInput {
  /** Another one after onboarding: 3 times in 30 days (rate_limited). It also goes into the lines of my group chats. */
  first_name?: string;
  bio?: string;
  tags?: string[];
  /** A look, 0 to 79: the monster and what it wears (src/lib/look.ts). */
  avatar?: number;
  /** My choice about AI. Send it with the profile at the end of onboarding; later, setAiEnabled(). */
  ai_enabled?: boolean;
  /** I am 18 or older. The time of the first yes is kept, and no later call moves it. */
  adult?: true;
}

export const tipId = oneOf('network', 'meet', 'inbox');
export type TipId = Infer<typeof tipId>;
export const tipIds = list(tipId);
