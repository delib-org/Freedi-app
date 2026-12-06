import { useEffect, useMemo, useState } from 'react';
import type { Statement } from '@freedi/shared-types';
import { lookupQuestion } from '@/db/orgActivities';
import { logError } from '@/utils/logError';
import { parseQuestionRefs, type QuestionRef } from '@/utils/questionRef';

/**
 * What the text in the search box resolved to: the references in it (one link,
 * or several pasted at once) and, for statements that are not already in the
 * person's own list, the statements read back by id. Surveys and Tables
 * registrations cannot be read by the client; they stay references.
 */

export interface FinderLookup {
	refs: QuestionRef[];
	/** Statements read back by id, in paste order. */
	found: Statement[];
	/** Statement ids that matched nothing (or nothing acceptable). */
	notFound: string[];
	lookingUp: boolean;
}

export function useFinderLookup(
	search: string,
	listedIds: ReadonlySet<string>,
	accepts: (statement: Statement) => boolean,
): FinderLookup {
	const refs = useMemo(() => parseQuestionRefs(search), [search]);
	// Only statements that are not already a row of the list need reading.
	const toRead = useMemo(
		() =>
			refs.filter((ref) => ref.kind === 'statement' && !listedIds.has(ref.id)).map((ref) => ref.id),
		[refs, listedIds],
	);
	const key = toRead.join(',');
	const [state, setState] = useState<Omit<FinderLookup, 'refs'>>({
		found: [],
		notFound: [],
		lookingUp: false,
	});

	useEffect(() => {
		if (toRead.length === 0) {
			setState({ found: [], notFound: [], lookingUp: false });

			return undefined;
		}

		let cancelled = false;
		setState({ found: [], notFound: [], lookingUp: true });
		Promise.all(
			toRead.map(async (id) => {
				try {
					return { id, statement: await lookupQuestion(id) };
				} catch (error) {
					logError(error, { operation: 'ActivityFinder.lookup', statementId: id });

					return { id, statement: null };
				}
			}),
		).then((results) => {
			if (cancelled) return;
			const found: Statement[] = [];
			const notFound: string[] = [];
			for (const { id, statement } of results) {
				if (statement && accepts(statement)) found.push(statement);
				else notFound.push(id);
			}
			setState({ found, notFound, lookingUp: false });
		});

		return () => {
			cancelled = true;
		};
		// `accepts` is a stable predicate by contract; the ids drive the lookup.
	}, [key]);

	return { refs, ...state };
}
