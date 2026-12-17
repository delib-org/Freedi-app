import { useRef, useState } from 'react';
import { StatementSubscription } from '@freedi/shared-types';

type OwnRecord = StatementSubscription | null | undefined;

interface PendingRecord {
	/** The saved record with the choice being saved laid over it. */
	shown: OwnRecord;
	hasFailed: boolean;
	/** Shows `fields` at once; when `saving` ends, the saved record speaks again. */
	save: (fields: Partial<StatementSubscription>, saving: Promise<void>) => void;
}

/**
 * Shows a choice the moment it is pressed. A first choice is saved in two steps
 * (create the record, then write the choice), and neither the wait nor the
 * half-saved record should be seen. A refused save goes back to the saved one.
 */
export function usePendingRecord(record: OwnRecord): PendingRecord {
	const [pending, setPending] = useState<Partial<StatementSubscription>>();
	const [hasFailed, setHasFailed] = useState(false);
	const latestSave = useRef<Promise<void>>();

	const save: PendingRecord['save'] = (fields, saving) => {
		latestSave.current = saving;
		setHasFailed(false);
		setPending((earlier) => ({ ...earlier, ...fields }));
		saving
			// Already logged by the controller.
			.catch(() => setHasFailed(true))
			.finally(() => {
				if (latestSave.current === saving) setPending(undefined);
			});
	};

	const shown =
		pending && record !== undefined ? ({ ...record, ...pending } as StatementSubscription) : record;

	return { shown, hasFailed, save };
}
