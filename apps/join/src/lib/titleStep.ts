import { stepTitle, currentHistoryTitle, resetTitleHistory, type TitleStep } from './titleHistory';

export type TitleStepResult = 'saved' | 'conflict' | 'none';

export interface TitleStepIO {
	readTitle: (statementId: string) => Promise<string | null>;
	/** Must throw when the write is refused. */
	writeTitle: (statementId: string, title: string) => Promise<void>;
}

/**
 * Undo or redo one saved title, as a real write. Reads the stored title first:
 * if it is not the title this history says is current, someone else renamed the
 * question, so nothing is written and the history is reset. When the write
 * throws, the cursor is put back so the same step is still on offer.
 */
export async function applyTitleStep(
	statementId: string,
	step: TitleStep,
	io: TitleStepIO,
): Promise<TitleStepResult> {
	const expected = currentHistoryTitle(statementId);
	if (expected === null) return 'none';

	const stored = await io.readTitle(statementId);
	if (stored === null || stored.trim() !== expected.trim()) {
		resetTitleHistory(statementId);

		return 'conflict';
	}

	const target = stepTitle(statementId, step);
	if (target === null) return 'none';

	try {
		await io.writeTitle(statementId, target);
	} catch (err) {
		stepTitle(statementId, step === 'undo' ? 'redo' : 'undo');
		throw err;
	}

	return 'saved';
}
