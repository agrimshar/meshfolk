import {
  type ContactProfile,
  contactProfile,
  network,
  type NetworkContact,
  type SearchInput,
  type SearchResult,
  searchResult,
} from '../contract/network.ts';
import { nothing, type Uuid } from '../contract/schema.ts';
import { type ApiContext, unwrap } from './context.ts';

/** My network, one contact, and search. */
export function networkApi({ client }: ApiContext) {
  return {
    /** Onboarded. My met contacts (closest first) and my introduced contacts. Nobody else. */
    async getNetwork(): Promise<NetworkContact[]> {
      return unwrap('get_network', network, client.rpc('get_network'));
    },

    /** Onboarded. One contact's profile; the sentence only for met contacts. Others: not_allowed. */
    async getProfile(contactId: Uuid): Promise<ContactProfile> {
      return unwrap('get_profile', contactProfile, client.rpc('get_profile', { p_contact: contactId }));
    },

    /**
     * Onboarded. Remove a contact from my network (fixes F20): my row only, or with `both` theirs
     * too. Nobody is told. Open requests through the two of us close. Not connected: not_allowed.
     */
    async removeConnection(contactId: Uuid, both: boolean): Promise<void> {
      await unwrap('remove_connection', nothing, client.rpc('remove_connection', { p_contact: contactId, p_both: both }));
    },

    /**
     * Onboarded. Keyword (and optional tag) search: contacts by name, second hop as counts per
     * mutual, the closest first. The first 12 words that mean something count. `signal` drops a
     * search nobody waits for any more. At most 120 searches an hour and 500 a day (then rate_limited).
     */
    async searchNetwork(input: SearchInput, { signal }: { signal?: AbortSignal } = {}): Promise<SearchResult> {
      const search = client.rpc('search_network', { p_tags: input.tags ?? [], p_text: input.text ?? '' });
      return unwrap('search_network', searchResult, signal ? search.abortSignal(signal) : search);
    },
  };
}
