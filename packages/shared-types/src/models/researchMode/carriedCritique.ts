import { DialogicType, EvidenceRelation, EvidenceStatus } from '../TypeEnums';
import type { Statement } from '../statement/StatementTypes';
import { BETA_PRIOR_VALIDITY } from './researchModeModel';
import { isScoredArgument } from './researchModeTree';

/** Passing a test a text was rewritten to pass is a weaker test. */
export const CARRIED_SEVERITY = 0.5;

const EVEN = 0.5;

function isCritique(argument: Statement): boolean {
	return argument.relation === undefined
		? argument.dialecticType === DialogicType.critique
		: argument.relation === EvidenceRelation.falsify;
}

function isUnexamined({ researchValidity }: Statement): boolean {
	return (
		researchValidity?.alpha === BETA_PRIOR_VALIDITY.alpha &&
		researchValidity?.beta === BETA_PRIOR_VALIDITY.beta
	);
}

/**
 * Critiques a new text has to answer: those that stand, and those nobody
 * examined yet, or rewording would wash an objection away.
 */
export function critiquesToCarry(parentId: string, below: readonly Statement[]): Statement[] {
	return below.filter(
		(argument) =>
			argument.parentId === parentId &&
			argument.hide !== true &&
			isScoredArgument(argument) &&
			isCritique(argument) &&
			(isUnexamined(argument) || (argument.researchValidity?.stands ?? EVEN) > EVEN),
	);
}

/** The same id every time, so doing it again makes no second copy. */
function carriedId(original: Statement, parentId: string): string {
	return `${original.researchCarriedFrom ?? original.statementId}--${parentId}`;
}

/** The critiques as they stand on the new text: nobody was asked about it yet. */
export function carryCritiques(
	originals: readonly Statement[],
	parent: { statementId: string; parents: string[] },
	now: number,
): Statement[] {
	const newIds = new Map(
		originals.map((original) => [original.statementId, carriedId(original, parent.statementId)]),
	);

	return originals.map((original) => {
		const { force, severity, sameAs, separatedFrom } = original.researchValidity ?? {};
		const onNew = (ids: string[] | undefined): string[] =>
			(ids ?? []).flatMap((id) => newIds.get(id) ?? []);
		const same = onNew(sameAs);
		const separated = onNew(separatedFrom);

		return {
			statementId: carriedId(original, parent.statementId),
			statement: original.statement,
			statementType: original.statementType,
			parentId: parent.statementId,
			parents: [...parent.parents, parent.statementId],
			topParentId: original.topParentId,
			creatorId: original.creatorId,
			creator: original.creator,
			createdAt: now,
			lastUpdate: now,
			consensus: 0,
			...(original.accessScope !== undefined && { accessScope: original.accessScope }),
			...(original.sourceApp !== undefined && { sourceApp: original.sourceApp }),
			...(original.dialecticType !== undefined && { dialecticType: original.dialecticType }),
			...(original.relation !== undefined && { relation: original.relation }),
			evidenceStatus: original.evidenceStatus ?? EvidenceStatus.pending,
			researchDocumentId: original.researchDocumentId,
			researchCarriedFrom: original.researchCarriedFrom ?? original.statementId,
			...(original.researchSourceUrl && { researchSourceUrl: original.researchSourceUrl }),
			researchValidity: {
				...BETA_PRIOR_VALIDITY,
				...(force !== undefined && { force }),
				...(severity !== undefined && { severity }),
				...(same.length > 0 && { sameAs: same }),
				...(separated.length > 0 && { separatedFrom: separated }),
			},
		};
	});
}
