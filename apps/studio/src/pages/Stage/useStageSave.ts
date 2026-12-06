import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { StudioProcessStage, StudioStagePatch } from '@freedi/shared-types';
import { useTranslation } from '@freedi/shared-i18n/react';
import { studioProcessStageSave } from '@/db/processFunctions';
import { logError } from '@/utils/logError';

/**
 * Saving a stage from its screen: optimistic, one write per commit (never per
 * keystroke), with a quiet "saved" mark and a plain error line.
 *
 * `view` is the stage with the pending patch laid over it, so a state change or
 * a typed number shows at once; the overlay drops off when the stored stage
 * catches up, and is rolled back when the save fails. In a patch, an absent
 * field is unchanged and `null` clears it (the server's rule); a cleared field
 * reads as `undefined` in the overlay.
 */

/** How long the quiet "saved" mark stays. */
const SAVED_MARK_MS = 2000;

type Overlay = Partial<Record<keyof StudioProcessStage, unknown>>;

function overlayOf(patch: StudioStagePatch): Overlay {
	const overlay: Overlay = {};
	for (const [key, value] of Object.entries(patch)) {
		if (value === undefined) continue;
		overlay[key as keyof StudioProcessStage] = value === null ? undefined : value;
	}

	return overlay;
}

function sameValue(a: unknown, b: unknown): boolean {
	return JSON.stringify(a) === JSON.stringify(b);
}

export interface UseStageSave {
	/** The stage with unsaved-but-sent changes laid over it. */
	view: StudioProcessStage | null;
	/** Sends a patch. Resolves true when it was saved. */
	save: (patch: StudioStagePatch) => Promise<boolean>;
	/** True for a moment after a save went through. */
	saved: boolean;
	/** The plain sentence of the last failure, until the next save. */
	error: string;
	busy: boolean;
}

export function useStageSave(
	organizationId: string,
	processId: string,
	stage: StudioProcessStage | null,
): UseStageSave {
	const { t } = useTranslation();
	const [overlay, setOverlay] = useState<Overlay>({});
	const [saved, setSaved] = useState(false);
	const [error, setError] = useState('');
	const [busy, setBusy] = useState(false);
	// Which save last wrote each field: a failed save only undoes what it still owns.
	const sequence = useRef(0);
	const owner = useRef<Record<string, number>>({});
	const markTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

	useEffect(
		() => () => {
			if (markTimer.current) clearTimeout(markTimer.current);
		},
		[],
	);

	// The stored stage caught up with a pending field: it no longer needs the overlay.
	useEffect(() => {
		if (!stage) return;
		setOverlay((current) => {
			const kept = Object.entries(current).filter(
				([key, value]) => !sameValue(value, stage[key as keyof StudioProcessStage]),
			);

			return kept.length === Object.keys(current).length ? current : Object.fromEntries(kept);
		});
	}, [stage]);

	const stageId = stage?.stageId;

	const save = useCallback(
		async (patch: StudioStagePatch): Promise<boolean> => {
			if (!stageId) return false;
			const layer = overlayOf(patch);
			sequence.current += 1;
			const mine = sequence.current;
			for (const key of Object.keys(layer)) owner.current[key] = mine;
			setOverlay((current) => ({ ...current, ...layer }));
			setError('');
			setBusy(true);
			try {
				await studioProcessStageSave({ organizationId, processId, stageId, stage: patch });
				setSaved(true);
				if (markTimer.current) clearTimeout(markTimer.current);
				markTimer.current = setTimeout(() => setSaved(false), SAVED_MARK_MS);

				return true;
			} catch (caught) {
				logError(caught, {
					operation: 'Stage.save',
					organizationId,
					metadata: { processId, stageId, fields: Object.keys(patch) },
				});
				setOverlay((current) => {
					const next = { ...current };
					for (const key of Object.keys(layer)) {
						if (owner.current[key] === mine) delete next[key as keyof StudioProcessStage];
					}

					return next;
				});
				setError(t('Could not save. Try again.'));

				return false;
			} finally {
				setBusy(false);
			}
		},
		[organizationId, processId, stageId, t],
	);

	const view = useMemo(
		() => (stage ? ({ ...stage, ...overlay } as StudioProcessStage) : null),
		[stage, overlay],
	);

	return { view, save, saved, error, busy };
}
