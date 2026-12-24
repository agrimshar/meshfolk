import { type MyData, myData } from '../contract/export.ts';
import { myProfile, type MyProfile, myProfileOrNone, type TipId, tipIds, type UpdateProfileInput } from '../contract/profile.ts';
import { isoDateTime, type IsoDateTime, nothing } from '../contract/schema.ts';
import { MONSTERS } from '../look.ts';
import { type ApiContext, unwrap } from './context.ts';

/** My own profile, my account, and what I have already seen. */
export function profileApi({ client }: ApiContext) {
  return {
    /**
     * Signed in. My profile row, or null if onboarding is not finished. unauthenticated when
     * the session belongs to an account that was deleted (never null for it).
     */
    async getMyProfile(): Promise<MyProfile | null> {
      return unwrap('get_my_profile', myProfileOrNone, client.rpc('get_my_profile'));
    },

    /** Signed in. Creates my profile at the end of onboarding (first_name required) or updates it. Returns it. */
    async updateProfile(input: UpdateProfileInput): Promise<MyProfile> {
      return unwrap(
        'update_profile',
        myProfile,
        client.rpc('update_profile', {
          p_first_name: input.first_name,
          p_bio: input.bio,
          p_tags: input.tags,
          // As it is, in two parts: a number that is no look stays one, and the server says no.
          p_avatar: input.avatar === undefined ? undefined : input.avatar % MONSTERS,
          p_wears: input.avatar === undefined ? undefined : Math.floor(input.avatar / MONSTERS),
          p_ai_enabled: input.ai_enabled,
          p_adult: input.adult,
        }),
      );
    },

    /** Onboarded. Turns the AI helper on or off for me. The server checks it on every AI call. Returns my profile. */
    async setAiEnabled(on: boolean): Promise<MyProfile> {
      return unwrap('set_ai_enabled', myProfile, client.rpc('set_ai_enabled', { p_on: on }));
    },

    /**
     * Onboarded. The time zone this phone is in, an IANA name ("Europe/Berlin"), so that reminders
     * come by day. Call it when the app starts and when it comes back to the front. Nobody else
     * sees it. A name the server does not know: invalid_input.
     */
    async setTimeZone(zone: string): Promise<void> {
      await unwrap('set_time_zone', nothing, client.rpc('set_time_zone', { p_zone: zone }));
    },

    /** Onboarded. Everything meshfolk holds that is mine, for "Download my data". 5 in 24 hours (then rate_limited). */
    async exportMyData(): Promise<MyData> {
      return unwrap('export_my_data', myData, client.rpc('export_my_data'));
    },

    /**
     * Signed in. Deletes my account and everything that hangs off it, for good (see
     * supabase/migrations/20261205000700_delete_account.sql). Needs the server: never queue it.
     * Sign out on this device afterwards.
     */
    async deleteAccount(): Promise<void> {
      await unwrap('delete_account', nothing, client.rpc('delete_account'));
    },

    /** Onboarded. The guided tour is finished or skipped, on every device. Returns tour_done_at; a repeat call returns the first time. */
    async markTourDone(): Promise<IsoDateTime> {
      return unwrap('mark_tour_done', isoDateTime, client.rpc('mark_tour_done'));
    },

    // First-time tips. The app no longer calls these: the guided tour replaced the tips (fixes
    // F17). Kept while build 1 is in use; tests/backend covers them.

    /** Signed in. The tips I already closed, on any device. */
    async getTips(): Promise<TipId[]> {
      return unwrap('get_tips', tipIds, client.rpc('get_tips'));
    },

    /** Signed in. Closes these tips (build 1 passed one, or all three). Returns the closed set. */
    async dismissTips(tips: TipId[]): Promise<TipId[]> {
      return unwrap('dismiss_tips', tipIds, client.rpc('dismiss_tips', { p_tips: tips }));
    },
  };
}
