import { useSession } from '@/features/auth/session';
import { useStore } from '@/lib/store';

import { knotStore, knotted } from './connected';
import { tieOf, type TieVM } from './model';

/** The props of <TieScene> for me and somebody I just got connected with. */
export type TieModel = TieVM & {
  /** Its knot closed on this screen before: the finished picture. */
  still: boolean;
  onKnot: () => void;
};

export function useTie(them: { contactId: string; firstName: string; face: number } | null): TieModel | null {
  const { userId, profile } = useSession();
  const tied = useStore(knotStore);
  if (!them || !userId || !profile) return null;
  return {
    ...tieOf({ id: userId, face: profile.avatar }, { id: them.contactId, face: them.face, name: them.firstName }),
    still: tied === them.contactId,
    onKnot: () => knotted(them.contactId),
  };
}
