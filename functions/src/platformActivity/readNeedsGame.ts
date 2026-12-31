import type { DocumentData, Firestore } from 'firebase-admin/firestore';
import {
	CLASS_COMPARISONS_COLLECTION,
	CLASS_GROUP_PROPOSALS_COLLECTION,
	CLASS_NEED_CHOICES_COLLECTION,
	CLASS_OWN_QUESTIONS_COLLECTION,
	CLASS_PROPOSAL_RATINGS_COLLECTION,
	CLASS_RAW_NEEDS_COLLECTION,
} from '@freedi/shared-types';
import { readSince } from './readSince';

/** What one student did in one lesson, in one of the game's collections. */
export interface NeedsGameEntry {
	lessonId: string;
	personId: unknown;
	at: number;
	/** How many things: one document holds all the ratings of a student. */
	count: number;
	isWritten: boolean;
}

interface GameSource {
	collection: string;
	timeField: string;
	fields: string[];
	toEntry: (doc: DocumentData) => Omit<NeedsGameEntry, 'lessonId'>;
}

const sizeOf = (value: unknown): number =>
	value && typeof value === 'object' ? Object.keys(value).length : 0;

const written = (personId: unknown, at: number) => ({ personId, at, count: 1, isWritten: true });
const chosen = (doc: DocumentData, at: number, choices: unknown) => ({
	personId: doc.uid,
	at,
	count: sizeOf(choices),
	isWritten: false,
});

/**
 * Class's needs game keeps what students do out of `statements`, on purpose (a
 * statement would show a raw need with its writer to the whole class). Only who,
 * when and how many are read here, never a text.
 */
const GAME_SOURCES: readonly GameSource[] = [
	{
		collection: CLASS_RAW_NEEDS_COLLECTION,
		timeField: 'sentAt',
		fields: ['uid'],
		toEntry: (doc) => written(doc.uid, doc.sentAt),
	},
	{
		collection: CLASS_OWN_QUESTIONS_COLLECTION,
		timeField: 'sentAt',
		fields: ['uid'],
		toEntry: (doc) => written(doc.uid, doc.sentAt),
	},
	{
		collection: CLASS_GROUP_PROPOSALS_COLLECTION,
		timeField: 'sent.sentAt',
		fields: ['sent.sentBy'],
		toEntry: (doc) => written(doc.sent.sentBy, doc.sent.sentAt),
	},
	{
		collection: CLASS_NEED_CHOICES_COLLECTION,
		timeField: 'updatedAt',
		fields: ['uid', 'ranked'],
		toEntry: (doc) => chosen(doc, doc.updatedAt, doc.ranked),
	},
	{
		collection: CLASS_COMPARISONS_COLLECTION,
		timeField: 'dealtAt',
		fields: ['uid', 'doneAt', 'placements'],
		toEntry: (doc) => chosen(doc, doc.doneAt ?? doc.dealtAt, doc.placements),
	},
	{
		collection: CLASS_PROPOSAL_RATINGS_COLLECTION,
		timeField: 'updatedAt',
		fields: ['uid', 'ratings'],
		toEntry: (doc) => chosen(doc, doc.updatedAt, doc.ratings),
	},
];

export async function readNeedsGame(
	db: Firestore,
	since: number,
): Promise<{ entries: NeedsGameEntry[]; isCapped: boolean }> {
	const read = await Promise.all(
		GAME_SOURCES.map(async ({ collection, timeField, fields, toEntry }) => {
			const { docs, isCapped } = await readSince(db, collection, timeField, since, [
				'mainId',
				...fields,
			]);

			return {
				isCapped,
				entries: docs.map((doc) => ({ lessonId: String(doc.mainId ?? ''), ...toEntry(doc) })),
			};
		}),
	);

	return {
		// A set of proposals that was handed out and not rated yet is nobody's contribution.
		entries: read.flatMap(({ entries }) => entries).filter(({ count }) => count > 0),
		isCapped: read.some(({ isCapped }) => isCapped),
	};
}
