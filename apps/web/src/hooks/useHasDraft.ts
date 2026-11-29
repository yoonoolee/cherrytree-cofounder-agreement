import { useEffect, useState } from 'react';
import { onSnapshot } from 'firebase/firestore';

import { draftRef } from '../lib/firebase.ts';

/**
 * Whether the project has a saved draft, live; `null` until known. If it can't be read, assumes
 * there is one, so a draft is never replaced without asking.
 */
export function useHasDraft(projectId: string): boolean | null {
  const [hasDraft, setHasDraft] = useState<boolean | null>(null);

  useEffect(
    () =>
      onSnapshot(
        draftRef(projectId),
        (snapshot) => setHasDraft(snapshot.exists()),
        (error) => {
          console.error('Checking for a draft failed:', error);
          setHasDraft(true);
        },
      ),
    [projectId],
  );

  return hasDraft;
}
