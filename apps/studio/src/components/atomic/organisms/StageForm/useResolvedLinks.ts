import { useEffect, useMemo, useState } from 'react';
import type { StudioProcessResolvedRef } from '@freedi/shared-types';
import { studioProcessResolveRef } from '@/db/processFunctions';
import { logError } from '@/utils/logError';
import { parseQuestionRefs, type QuestionRef } from '@/utils/questionRef';

/**
 * What the text in the add-stage link box resolved to: the references in it
 * (one link, or several pasted at once) and what `fn_studioProcessResolveRef`
 * says about each (title, tool, allowed). Studio never fills dates from it.
 */

/** Wait this long after the last keystroke before asking the server. */
const RESOLVE_DEBOUNCE_MS = 350;

export type ResolveStatus = 'idle' | 'loading' | 'done' | 'failed';

export interface ResolvedLinks {
	refs: QuestionRef[];
	items: StudioProcessResolvedRef[];
	status: ResolveStatus;
	/** Text was typed but nothing in it reads as a link or an id. */
	unrecognised: boolean;
}

export function useResolvedLinks(organizationId: string, text: string): ResolvedLinks {
	const refs = useMemo(() => parseQuestionRefs(text), [text]);
	const key = refs.map((ref) => `${ref.kind}:${ref.id}:${ref.tool ?? ''}`).join(',');
	const [state, setState] = useState<{
		key: string;
		items: StudioProcessResolvedRef[];
		status: ResolveStatus;
	}>({ key: '', items: [], status: 'idle' });

	useEffect(() => {
		if (refs.length === 0) {
			setState({ key: '', items: [], status: 'idle' });

			return undefined;
		}

		let cancelled = false;
		setState((previous) => ({ ...previous, key, status: 'loading' }));
		const timer = window.setTimeout(() => {
			studioProcessResolveRef({
				organizationId,
				refs: refs.map(({ kind, id, tool }) => ({ kind, id, tool })),
			})
				.then((response) => {
					if (!cancelled) setState({ key, items: response.items, status: 'done' });
				})
				.catch((error: unknown) => {
					logError(error, {
						operation: 'StageForm.resolveRefs',
						organizationId,
						metadata: { count: refs.length },
					});
					if (!cancelled) setState({ key, items: [], status: 'failed' });
				});
		}, RESOLVE_DEBOUNCE_MS);

		return () => {
			cancelled = true;
			window.clearTimeout(timer);
		};
		// `refs` is derived from `key`; the key is what changes the lookup.
	}, [key, organizationId]);

	const settled = state.key === key;

	return {
		refs,
		items: settled ? state.items : [],
		status: refs.length === 0 ? 'idle' : settled ? state.status : 'loading',
		unrecognised: refs.length === 0 && text.trim().length > 0,
	};
}
