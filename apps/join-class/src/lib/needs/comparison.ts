import { CLASS_COMPARISONS_COLLECTION, NEEDS_PART, needsStudentDocId } from '@freedi/shared-types';
import type { ClassComparison, ClassNeedsGame } from '@freedi/shared-types';
import { isSeatMoved } from '../classroom/seatMoved';
import { db, deleteField, doc, updateDoc } from '../firebase';
import { t } from '../i18n';
import { captureException } from '../sentry';
import { partAt } from './gameState';

/** Which proposal a student put under each need: needId -> key. */
export type Placements = Record<string, string>;

const SEPARATOR = '|';

/** The letter of the n-th dealt proposal, in this screen's language. */
export const letterOf = (index: number): string =>
	t('needs.compare.letters').split(SEPARATOR)[index] ?? String(index + 1);

export const isCompareOpen = (game: ClassNeedsGame): boolean =>
	partAt(game)?.key === NEEDS_PART.place;

/** Only what this set still holds: the teacher may hide a proposal while the class compares. */
export function placedOf(
	{ rows, dealt }: Pick<ClassComparison, 'rows' | 'dealt'>,
	placements: Placements = {},
): Placements {
	return Object.fromEntries(
		Object.entries(placements).filter(
			([needId, key]) => rows.includes(needId) && dealt.some((one) => one.key === key),
		),
	);
}

export const isAllPlaced = ({ rows }: Pick<ClassComparison, 'rows'>, placed: Placements): boolean =>
	rows.every((needId) => needId in placed);

/** Saves this student's placements. The rules take them only while the class compares. */
export async function savePlacements(set: ClassComparison, placements: Placements): Promise<void> {
	if (isSeatMoved()) return;
	const placed = placedOf(set, placements);
	try {
		await updateDoc(doc(db, CLASS_COMPARISONS_COLLECTION, needsStudentDocId(set.mainId, set.uid)), {
			placements: placed,
			doneAt: isAllPlaced(set, placed) ? Date.now() : deleteField(),
		});
	} catch (error) {
		captureException(error, { operation: 'needs.savePlacements', mainId: set.mainId });
		throw error;
	}
}
