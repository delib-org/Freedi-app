import { useEffect, useRef, useState } from 'react';
import { Statement } from '@freedi/shared-types';
import { BALLOT } from '@/constants/common';
import { listenSynthesisProgress } from '@/controllers/db/synthesis/listenSynthesisProgress';
import { triggerSynthesizeSelected } from '@/controllers/db/synthesis/synthesisOperations';
import type { SynthesisProgress } from '@/controllers/db/synthesis/types';

export type CombineOutcome = 'done' | 'failed';

export interface CombineAnswers {
	/** A run is going on, started here or by another host. */
	isRunning: boolean;
	checked: number;
	total: number;
	/** How the run started here ended. */
	outcome: CombineOutcome | undefined;
	start: () => Promise<void>;
}

/** Asks the AI to join the answers that say the same thing, and follows the run. */
export function useCombineAnswers(questionId: string, answers: Statement[]): CombineAnswers {
	const [progress, setProgress] = useState<SynthesisProgress | null>(null);
	const [isStarting, setIsStarting] = useState(false);
	const [outcome, setOutcome] = useState<CombineOutcome>();
	// waiting: asked for here, not seen running yet (the doc may still show the last run).
	const runRef = useRef<'none' | 'waiting' | 'seen'>('none');
	const status = progress?.status;
	const isActive = status === 'running' || status === 'paused';

	useEffect(() => listenSynthesisProgress(questionId, setProgress), [questionId]);

	useEffect(() => {
		if (isActive && runRef.current === 'waiting') runRef.current = 'seen';
		if (isActive || runRef.current !== 'seen') return;
		runRef.current = 'none';
		setOutcome(status === 'completed' ? 'done' : 'failed');
	}, [isActive, status]);

	async function start(): Promise<void> {
		setIsStarting(true);
		setOutcome(undefined);
		runRef.current = 'waiting';
		try {
			await triggerSynthesizeSelected(
				questionId,
				answers.slice(0, BALLOT.MAX_COMBINE).map((answer) => answer.statementId),
			);
		} catch {
			// triggerSynthesizeSelected already logged it with context.
			runRef.current = 'none';
			setOutcome('failed');
		} finally {
			setIsStarting(false);
		}
	}

	return {
		isRunning: isStarting || isActive,
		checked: (progress?.processedCount ?? 0) + (progress?.failedCount ?? 0),
		total: progress?.enqueuedCount ?? 0,
		outcome,
		start,
	};
}
