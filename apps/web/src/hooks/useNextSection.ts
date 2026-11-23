import { useEffect, useState } from 'react';
import { getDoc } from 'firebase/firestore';
import type { AdvisorState } from '@cherrytree/shared';

import { FIRST_INTERVIEW_SECTION } from '../constants/dashboard.ts';
import { advisorStateRef } from '../lib/firebase.ts';

/** The section of the question on screen, where the interview picks up; null once it's complete. */
export function nextSectionName(state: AdvisorState): string | null {
  if (state.complete) return null;
  const current = state.screens.at(-1)?.section;
  return state.sections.find((section) => section.id === current)?.name ?? null;
}

/**
 * The interview section a project resumes at, read once from `advisor/state` (members can read
 * it); the first section before the first session. Null while loading, when `enabled` is false or
 * if the read fails: the card simply leaves the line out.
 */
export function useNextSection(projectId: string, enabled: boolean): string | null {
  const [loaded, setLoaded] = useState<{ projectId: string; name: string | null } | null>(null);

  useEffect(() => {
    if (!enabled) return;
    let active = true;
    getDoc(advisorStateRef(projectId)).then(
      (snapshot) => {
        const state = snapshot.data();
        if (active)
          setLoaded({ projectId, name: state ? nextSectionName(state) : FIRST_INTERVIEW_SECTION });
      },
      (cause: unknown) => console.error('Next section failed to load:', cause),
    );
    return () => {
      active = false;
    };
  }, [projectId, enabled]);

  return enabled && loaded?.projectId === projectId ? loaded.name : null;
}
