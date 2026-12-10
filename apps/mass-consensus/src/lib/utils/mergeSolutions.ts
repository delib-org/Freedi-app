import { Statement } from '@freedi/shared-types';

/**
 * Add freshly fetched options to the ones already on screen.
 *
 * The cards a participant is looking at stay where they are, rated or not;
 * only options that are not shown yet are appended. A fresh batch leaves out
 * what the participant already rated, so replacing the list with it would
 * make rated cards vanish and the list shrink.
 */
export function appendNewSolutions(current: Statement[], incoming: Statement[]): Statement[] {
  const shown = new Set(current.map((s) => s.statementId));
  const added = incoming.filter((s) => !shown.has(s.statementId));

  return added.length === 0 ? current : [...current, ...added];
}
