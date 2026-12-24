import { type Versions, versions } from '../contract/versions.ts';
import { type ApiContext, unwrap } from './context.ts';

/** What changed while the app was open. */
export function versionsApi({ client }: ApiContext) {
  return {
    /** Onboarded. A version for each of my lists: fetch again only the ones that differ. */
    async getVersions(): Promise<Versions> {
      return unwrap('get_versions', versions, client.rpc('get_versions'));
    },
  };
}
