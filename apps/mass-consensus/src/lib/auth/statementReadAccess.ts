import type { NextRequest } from 'next/server';
import {
  Collections,
  OPEN_ACCESS_SCOPE,
  QUARANTINED_ACCESS_SCOPE,
  Role,
  Statement,
  StatementType,
  Survey,
} from '@freedi/shared-types';
import { getFirestoreAdmin } from '../firebase/admin';
import { administersStatement } from '../firebase/surveys/questionAdminAccess';
import { getVerifiedUserId } from './requestIdentity';
import { resolveSurveyAccess } from './surveyAccess';

/**
 * Who may read one statement by its id.
 *
 * The Admin SDK skips the Firestore rules, so this repeats what they say: a
 * statement in a private space (`accessScope` is that space's id) is for the
 * space's members. The people of a survey also read the survey's questions,
 * which their edit form loads one by one.
 */
const MEMBER_ROLES: readonly string[] = [Role.admin, Role.creator, Role.member];

async function isMemberOf(userId: string, scopeId: string): Promise<boolean> {
  const snapshot = await getFirestoreAdmin()
    .collection(Collections.statementsSubscribe)
    .doc(`${userId}--${scopeId}`)
    .get();

  return snapshot.exists && MEMBER_ROLES.includes(snapshot.data()?.role);
}

async function isInSurveyOf(userId: string, statement: Statement): Promise<boolean> {
  const isOption = statement.statementType === StatementType.option;
  const questionId = isOption ? statement.parentId : statement.statementId;
  const { docs } = await getFirestoreAdmin()
    .collection(Collections.surveys)
    .where('questionIds', 'array-contains', questionId)
    .get();
  const accesses = await Promise.all(docs.map((doc) => resolveSurveyAccess(doc.data() as Survey, userId)));

  return accesses.some((access) => access !== null);
}

export async function mayReadStatement(request: NextRequest, statement: Statement): Promise<boolean> {
  const { accessScope } = statement;
  if (!accessScope || accessScope === OPEN_ACCESS_SCOPE) return true;

  const userId = await getVerifiedUserId(request);
  if (!userId) return false;
  if (await administersStatement(userId, statement)) return true;
  if (accessScope === QUARANTINED_ACCESS_SCOPE) return false;

  return (await isMemberOf(userId, accessScope)) || isInSurveyOf(userId, statement);
}
