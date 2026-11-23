import { Request, Response } from 'firebase-functions/v1';
import { logger } from 'firebase-functions';
import {
	Collections,
	Creator,
	UserDemographicQuestion,
	getRandomUID,
	RoomSettings,
	Room,
	RoomParticipant,
	DemographicTag,
} from '@freedi/shared-types';
import { db } from '.';
import { logError } from './utils/errorHandling';
import { chunk, commitInBatches, type BatchedWrite } from './classroom/batchedWrites';
import { requireStatementAdmin } from './utils/httpAuth';
import {
	ParticipantWithDemographics,
	createDemographicKey,
	hasEnoughPeopleToSplit,
	MIN_PEOPLE_TO_SPLIT,
	scrambleIntoRooms,
} from './rooms/scrambleIntoRooms';
import {
	IN_QUERY_LIMIT,
	MAX_ROOM_SIZE,
	MIN_ROOM_SIZE,
	SPLIT_LOCK_TTL_MS,
	highestRoomNumber,
	isValidRoomSize,
	parseScrambleQuestions,
	uniqueJoinedMembers,
} from './rooms/splitInput';

export interface SplitJoinedOptionRequest {
	optionStatementId: string;
	parentStatementId: string;
	roomSize: number;
	scrambleByQuestions?: string[];
	adminName?: string;
}

/**
 * Active room settings IDs for a parent statement, minus the ones about to be
 * archived. Used to find the highest room number across all options.
 */
async function getActiveSettingsIdsForParent(
	parentStatementId: string,
	excludedIds: ReadonlySet<string>,
): Promise<string[]> {
	const settingsSnapshot = await db
		.collection(Collections.roomsSettings)
		.where('topParentId', '==', parentStatementId)
		.where('status', '==', 'active')
		.get();

	return settingsSnapshot.docs.map((doc) => doc.id).filter((id) => !excludedIds.has(id));
}

/** Takes the per-option split lock; false when another press is still running. */
async function acquireSplitLock(lockId: string, now: number): Promise<boolean> {
	const lockRef = db.collection(Collections.roomsSettings).doc(lockId);

	return db.runTransaction(async (tx) => {
		const lock = await tx.get(lockRef);
		const lockedAt = lock.exists ? (lock.data()?.lockedAt as number | undefined) : undefined;
		if (typeof lockedAt === 'number' && now - lockedAt < SPLIT_LOCK_TTL_MS) return false;
		tx.set(lockRef, { lockedAt: now });

		return true;
	});
}

/**
 * HTTP endpoint to split joined members of an option into rooms
 * Uses the joined[] array from the option statement instead of subscriptions
 */
export async function splitJoinedOption(req: Request, res: Response, uid: string): Promise<void> {
	try {
		const { optionStatementId, parentStatementId, roomSize, scrambleByQuestions, adminName } =
			req.body as SplitJoinedOptionRequest;

		// Validate input
		if (!optionStatementId || !parentStatementId || roomSize === undefined || roomSize === null) {
			res.status(400).json({
				error: 'Missing required fields: optionStatementId, parentStatementId, roomSize',
			});

			return;
		}

		if (!isValidRoomSize(roomSize)) {
			res.status(400).json({
				error: `Room size must be a whole number from ${MIN_ROOM_SIZE} to ${MAX_ROOM_SIZE}`,
			});

			return;
		}

		const questionsToScramble = parseScrambleQuestions(scrambleByQuestions);
		if (questionsToScramble === null) {
			res.status(400).json({ error: 'scrambleByQuestions must be a short list of question ids' });

			return;
		}

		const parent = await requireStatementAdmin(
			res,
			uid,
			parentStatementId,
			'splitJoinedOption.splitJoinedOption',
		);
		if (!parent) return;

		const useRandomAssignment = questionsToScramble.length === 0;

		logger.info(
			`Splitting joined option ${optionStatementId} with room size ${roomSize}${useRandomAssignment ? ' (random assignment)' : ''}`,
		);

		// 1. Get the option statement to access joined[] array
		const optionDoc = await db.collection(Collections.statements).doc(optionStatementId).get();

		if (!optionDoc.exists) {
			res.status(404).json({ error: 'Option statement not found' });

			return;
		}

		const optionData = optionDoc.data();
		// Admin of the question says nothing about an option from some other question.
		if (optionData?.parentId !== parentStatementId) {
			res.status(400).json({ error: 'Option does not belong to this question' });

			return;
		}
		const joinedMembers: Creator[] = uniqueJoinedMembers(optionData?.joined || []);

		if (joinedMembers.length === 0) {
			res.status(400).json({ error: 'No members have joined this option' });

			return;
		}

		// A small answer still gets one (smaller) room; only a lone person cannot.
		if (!hasEnoughPeopleToSplit(joinedMembers.length)) {
			res.status(400).json({
				error: `Not enough members to split. Need at least ${MIN_PEOPLE_TO_SPLIT} members, have ${joinedMembers.length}`,
			});

			return;
		}

		// Build participants list
		const participants: ParticipantWithDemographics[] = [];

		if (useRandomAssignment) {
			// Random assignment - no demographic data needed
			for (const member of joinedMembers) {
				participants.push({
					userId: member.uid,
					userName: member.displayName || 'Anonymous',
					demographicKey: 'random',
					demographicTags: [],
					hasCompleteDemographics: false,
				});
			}
		} else {
			// 2. Get demographic questions
			const questions: UserDemographicQuestion[] = [];
			for (const questionIds of chunk(questionsToScramble, IN_QUERY_LIMIT)) {
				const questionsSnapshot = await db
					.collection(Collections.userDemographicQuestions)
					.where('userQuestionId', 'in', questionIds)
					.get();
				questionsSnapshot.docs.forEach((doc) =>
					questions.push(doc.data() as UserDemographicQuestion),
				);
			}

			// 3. Get demographic answers for all joined members
			const participantIds = joinedMembers.map((m) => m.uid);

			// Query in batches of 30 (Firestore limit for 'in' queries)
			const userAnswersMap = new Map<string, UserDemographicQuestion[]>();

			for (const batchIds of chunk(participantIds, IN_QUERY_LIMIT)) {
				const answersSnapshot = await db
					.collection(Collections.usersData)
					.where('userId', 'in', batchIds)
					.get();

				for (const doc of answersSnapshot.docs) {
					const answer = doc.data() as UserDemographicQuestion;
					const userId = answer.userId;
					if (userId) {
						if (!userAnswersMap.has(userId)) {
							userAnswersMap.set(userId, []);
						}
						userAnswersMap.get(userId)!.push(answer);
					}
				}
			}

			// 4. Build participants with demographics
			for (const member of joinedMembers) {
				const userId = member.uid;
				const userName = member.displayName || 'Anonymous';

				// Get user's demographic answers
				const userAnswers = userAnswersMap.get(userId) || [];

				// Build demographic tags for selected questions
				const demographicTags: DemographicTag[] = [];
				let hasAllAnswers = true;

				for (const questionId of questionsToScramble) {
					const answer = userAnswers.find((a) => a.userQuestionId === questionId);
					const question = questions.find((q) => q.userQuestionId === questionId);

					if (answer?.answer) {
						const option = question?.options?.find((o) => o.option === answer.answer);
						demographicTags.push({
							questionId,
							questionText: question?.question || '',
							answer: answer.answer,
							color: option?.color,
						});
					} else {
						hasAllAnswers = false;
					}
				}

				const demographicKey = createDemographicKey(demographicTags, questionsToScramble);

				participants.push({
					userId,
					userName,
					demographicKey,
					demographicTags,
					hasCompleteDemographics:
						hasAllAnswers && demographicTags.length === questionsToScramble.length,
				});
			}
		}

		// 5. Run the scrambling algorithm
		const scrambleResult = scrambleIntoRooms(participants, roomSize);

		if (scrambleResult.totalRooms === 0) {
			res.status(400).json({ error: 'Could not create any rooms' });

			return;
		}

		// Double press: a second run while the first is still writing would make two
		// active sets of rooms for the same option.
		const now = Date.now();
		const lockId = `splitLock--${optionStatementId}`;
		if (!(await acquireSplitLock(lockId, now))) {
			res.status(409).json({ error: 'A split of this option is already running' });

			return;
		}

		try {
			// 6. Existing active room settings for this option (archived at the very end)
			const existingSettingsSnapshot = await db
				.collection(Collections.roomsSettings)
				.where('statementId', '==', optionStatementId)
				.where('status', '==', 'active')
				.get();
			const ownSettingsIds = new Set(existingSettingsSnapshot.docs.map((doc) => doc.id));

			// 7. Highest room number used across the OTHER options of this parent, so
			// numbering is global (Room 1, 2 for Topic A, Room 3 for Topic B, ...). This
			// option's own rooms are about to be archived and must not push the numbers up.
			const otherSettingsIds = await getActiveSettingsIdsForParent(
				parentStatementId,
				ownSettingsIds,
			);
			const otherRooms: Array<{ settingsId?: string; roomNumber?: number }> = [];
			for (const ids of chunk(otherSettingsIds, IN_QUERY_LIMIT)) {
				const roomsSnapshot = await db
					.collection(Collections.rooms)
					.where('settingsId', 'in', ids)
					.get();
				roomsSnapshot.docs.forEach((doc) => otherRooms.push(doc.data()));
			}
			const maxRoomNumber = highestRoomNumber(otherRooms, ownSettingsIds);

			logger.info(`Highest existing room number for parent ${parentStatementId}: ${maxRoomNumber}`);

			const settingsId = getRandomUID();
			const roomsCreated: Array<{ roomId: string; roomNumber: number; participantCount: number }> =
				[];
			const roomWrites: BatchedWrite[] = [];

			for (const room of scrambleResult.rooms) {
				const globalRoomNumber = room.roomNumber + maxRoomNumber;
				const roomId = getRandomUID();
				const roomDoc: Room = {
					roomId,
					settingsId,
					statementId: optionStatementId,
					roomNumber: globalRoomNumber,
					participants: room.participants.map((p) => p.userId),
					createdAt: now,
				};

				roomWrites.push({
					kind: 'set',
					ref: db.collection(Collections.rooms).doc(roomId),
					data: roomDoc as unknown as Record<string, unknown>,
				});

				roomsCreated.push({
					roomId,
					roomNumber: globalRoomNumber,
					participantCount: room.participants.length,
				});

				for (const participant of room.participants) {
					const participantId = `${settingsId}--${participant.userId}`;
					const participantDoc: RoomParticipant = {
						participantId,
						settingsId,
						statementId: optionStatementId,
						roomId,
						roomNumber: globalRoomNumber,
						userId: participant.userId,
						userName: participant.userName,
						demographicTags: participant.demographicTags,
						assignedAt: now,
						notified: false,
					};

					roomWrites.push({
						kind: 'set',
						ref: db.collection(Collections.roomParticipants).doc(participantId),
						data: participantDoc as unknown as Record<string, unknown>,
					});
				}
			}

			// New rooms first: if this stops half way the old rooms are still the active
			// ones and the half-written new ones belong to no active settings.
			await commitInBatches(db, roomWrites);

			// Then, in one atomic batch, make the new settings active and archive the old.
			const roomSettings: RoomSettings = {
				settingsId,
				statementId: optionStatementId,
				topParentId: parentStatementId,
				roomSize,
				scrambleByQuestions: questionsToScramble,
				createdAt: now,
				lastUpdate: now,
				createdBy: { uid, displayName: adminName || 'Admin' },
				status: 'active',
				totalRooms: scrambleResult.totalRooms,
				totalParticipants: scrambleResult.totalParticipants,
				notificationSent: false,
			};
			const swap = db.batch();
			swap.set(db.collection(Collections.roomsSettings).doc(settingsId), roomSettings);
			for (const doc of existingSettingsSnapshot.docs) {
				swap.update(doc.ref, { status: 'archived', lastUpdate: now });
				logger.info(`Archiving old room settings: ${doc.id}`);
			}
			await swap.commit();

			logger.info(
				`Created ${scrambleResult.totalRooms} rooms for ${scrambleResult.totalParticipants} joined members of option ${optionStatementId}`,
			);

			res.status(200).json({
				success: true,
				settingsId,
				optionStatementId,
				optionTitle: optionData?.statement || '',
				totalRooms: scrambleResult.totalRooms,
				totalParticipants: scrambleResult.totalParticipants,
				balanceScore: scrambleResult.balanceScore,
				rooms: roomsCreated,
			});
		} finally {
			await db
				.collection(Collections.roomsSettings)
				.doc(lockId)
				.delete()
				.catch((lockError: unknown) =>
					logError(lockError, {
						operation: 'splitJoinedOption.releaseLock',
						statementId: optionStatementId,
					}),
				);
		}
	} catch (error) {
		logError(error, {
			operation: 'splitJoinedOption.splitJoinedOption',
			userId: uid,
			statementId: req.body?.optionStatementId,
		});
		res.status(500).json({ error: 'Failed to split joined option' });
	}
}

/**
 * HTTP endpoint to get options that exceed their maximum member limit
 * Used by admin to see which options need splitting
 */
export async function getOptionsExceedingMax(
	req: Request,
	res: Response,
	uid: string,
): Promise<void> {
	try {
		const { parentStatementId } = req.query as { parentStatementId: string };

		if (!parentStatementId) {
			res.status(400).json({ error: 'Missing parentStatementId' });

			return;
		}

		// Lists who joined each option, so it is an admin view.
		const parentData = await requireStatementAdmin(
			res,
			uid,
			parentStatementId,
			'splitJoinedOption.getOptionsExceedingMax',
		);
		if (!parentData) return;

		const maxJoinMembers = parentData.statementSettings?.maxJoinMembers;

		if (!maxJoinMembers) {
			res.status(200).json({
				hasMaxLimit: false,
				message: 'No maximum members limit set on parent statement',
				options: [],
			});

			return;
		}

		// Get all option statements under this parent
		const optionsSnapshot = await db
			.collection(Collections.statements)
			.where('parentId', '==', parentStatementId)
			.where('statementType', '==', 'option')
			.get();

		const exceedingOptions: Array<{
			statementId: string;
			statement: string;
			joinedCount: number;
			maxMembers: number;
			excessCount: number;
		}> = [];

		for (const doc of optionsSnapshot.docs) {
			const option = doc.data();
			const joinedCount = option.joined?.length || 0;

			if (joinedCount > maxJoinMembers) {
				exceedingOptions.push({
					statementId: option.statementId,
					statement: option.statement,
					joinedCount,
					maxMembers: maxJoinMembers,
					excessCount: joinedCount - maxJoinMembers,
				});
			}
		}

		res.status(200).json({
			hasMaxLimit: true,
			maxJoinMembers,
			totalOptions: optionsSnapshot.size,
			exceedingCount: exceedingOptions.length,
			options: exceedingOptions.sort((a, b) => b.excessCount - a.excessCount),
		});
	} catch (error) {
		logger.error('Error getting options exceeding max:', error);
		res.status(500).json({ error: 'Failed to get options exceeding max' });
	}
}

/**
 * HTTP endpoint to get all options with at least one joined member
 * Used by admin to see all options that can have rooms assigned
 */
export async function getAllOptionsWithMembers(
	req: Request,
	res: Response,
	uid: string,
): Promise<void> {
	try {
		const { parentStatementId } = req.query as { parentStatementId: string };

		if (!parentStatementId) {
			res.status(400).json({ error: 'Missing parentStatementId' });

			return;
		}

		// Lists who joined each option, so it is an admin view.
		const parentData = await requireStatementAdmin(
			res,
			uid,
			parentStatementId,
			'splitJoinedOption.getAllOptionsWithMembers',
		);
		if (!parentData) return;

		const maxJoinMembers = parentData.statementSettings?.maxJoinMembers || 7;
		const minJoinMembers = parentData.statementSettings?.minJoinMembers || 3;

		// Get all option statements under this parent
		const optionsSnapshot = await db
			.collection(Collections.statements)
			.where('parentId', '==', parentStatementId)
			.where('statementType', '==', 'option')
			.get();

		// Get existing room settings to check which options already have rooms
		const settingsSnapshot = await db
			.collection(Collections.roomsSettings)
			.where('topParentId', '==', parentStatementId)
			.where('status', '==', 'active')
			.get();

		const optionsWithActiveRooms = new Set<string>();
		settingsSnapshot.docs.forEach((doc) => {
			optionsWithActiveRooms.add(doc.data().statementId);
		});

		const optionsWithMembers: Array<{
			statementId: string;
			statement: string;
			joinedCount: number;
			maxMembers: number;
			minMembers: number;
			hasActiveRooms: boolean;
		}> = [];

		for (const doc of optionsSnapshot.docs) {
			const option = doc.data();
			const joinedCount = option.joined?.length || 0;

			// Only include options with at least 1 member
			if (joinedCount > 0) {
				optionsWithMembers.push({
					statementId: option.statementId,
					statement: option.statement,
					joinedCount,
					maxMembers: maxJoinMembers,
					minMembers: minJoinMembers,
					hasActiveRooms: optionsWithActiveRooms.has(option.statementId),
				});
			}
		}

		res.status(200).json({
			maxJoinMembers,
			minJoinMembers,
			totalOptions: optionsSnapshot.size,
			optionsWithMembersCount: optionsWithMembers.length,
			options: optionsWithMembers.sort((a, b) => b.joinedCount - a.joinedCount),
		});
	} catch (error) {
		logger.error('Error getting all options with members:', error);
		res.status(500).json({ error: 'Failed to get options with members' });
	}
}

/**
 * HTTP endpoint to clear all rooms for a parent statement
 * Deletes all rooms, participants, and archives settings
 * Used before reassigning all rooms to start fresh with Room 1
 */
export async function clearAllRoomsForParent(
	req: Request,
	res: Response,
	uid: string,
): Promise<void> {
	try {
		const { parentStatementId } = req.body as { parentStatementId: string };

		if (!parentStatementId) {
			res.status(400).json({ error: 'Missing parentStatementId' });

			return;
		}

		const parent = await requireStatementAdmin(
			res,
			uid,
			parentStatementId,
			'splitJoinedOption.clearAllRoomsForParent',
		);
		if (!parent) return;

		logger.info(`Clearing all rooms for parent: ${parentStatementId}`);

		// 1. Get all room settings for this parent
		const settingsSnapshot = await db
			.collection(Collections.roomsSettings)
			.where('topParentId', '==', parentStatementId)
			.get();

		if (settingsSnapshot.empty) {
			res.status(200).json({
				success: true,
				message: 'No rooms to clear',
				deletedSettings: 0,
				deletedRooms: 0,
				deletedParticipants: 0,
			});

			return;
		}

		const settingsIds = settingsSnapshot.docs.map((doc) => doc.id);
		logger.info(`Found ${settingsIds.length} room settings to clear`);

		// 2. Delete all rooms for these settings
		let deletedRooms = 0;
		for (const settingsId of settingsIds) {
			const roomsSnapshot = await db
				.collection(Collections.rooms)
				.where('settingsId', '==', settingsId)
				.get();

			const batch = db.batch();
			roomsSnapshot.docs.forEach((doc) => {
				batch.delete(doc.ref);
				deletedRooms++;
			});

			if (!roomsSnapshot.empty) {
				await batch.commit();
			}
		}

		// 3. Delete all participants for these settings
		let deletedParticipants = 0;
		for (const settingsId of settingsIds) {
			const participantsSnapshot = await db
				.collection(Collections.roomParticipants)
				.where('settingsId', '==', settingsId)
				.get();

			const batch = db.batch();
			participantsSnapshot.docs.forEach((doc) => {
				batch.delete(doc.ref);
				deletedParticipants++;
			});

			if (!participantsSnapshot.empty) {
				await batch.commit();
			}
		}

		// 4. Delete all room settings
		const settingsBatch = db.batch();
		settingsSnapshot.docs.forEach((doc) => {
			settingsBatch.delete(doc.ref);
		});
		await settingsBatch.commit();

		logger.info(
			`Cleared: ${settingsSnapshot.size} settings, ${deletedRooms} rooms, ${deletedParticipants} participants`,
		);

		res.status(200).json({
			success: true,
			deletedSettings: settingsSnapshot.size,
			deletedRooms,
			deletedParticipants,
		});
	} catch (error) {
		logger.error('Error clearing rooms for parent:', error);
		res.status(500).json({ error: 'Failed to clear rooms' });
	}
}

/**
 * HTTP endpoint to clean up duplicate room settings
 * Keeps only the most recent active setting per option, archives the rest
 */
export async function cleanupDuplicateRoomSettings(req: Request, res: Response): Promise<void> {
	try {
		const { topParentId } = req.query as { topParentId: string };

		if (!topParentId) {
			res.status(400).json({ error: 'Missing topParentId' });

			return;
		}

		logger.info(`Cleaning up duplicate room settings for topParentId: ${topParentId}`);

		// Get all room settings for this parent
		const settingsSnapshot = await db
			.collection(Collections.roomsSettings)
			.where('topParentId', '==', topParentId)
			.get();

		if (settingsSnapshot.empty) {
			res.status(200).json({ message: 'No room settings found', cleaned: 0 });

			return;
		}

		// Group by option (statementId) and find duplicates
		const settingsByOption = new Map<
			string,
			Array<{ id: string; createdAt: number; status: string }>
		>();

		for (const doc of settingsSnapshot.docs) {
			const data = doc.data();
			const optionId = data.statementId;

			if (!settingsByOption.has(optionId)) {
				settingsByOption.set(optionId, []);
			}
			settingsByOption.get(optionId)!.push({
				id: doc.id,
				createdAt: data.createdAt || 0,
				status: data.status || 'active',
			});
		}

		// Archive duplicates (keep only the most recent per option)
		const batch = db.batch();
		let archivedCount = 0;
		const now = Date.now();

		for (const [optionId, settings] of settingsByOption) {
			// Sort by createdAt descending (most recent first)
			settings.sort((a, b) => b.createdAt - a.createdAt);

			// Archive all except the most recent
			for (let i = 1; i < settings.length; i++) {
				const setting = settings[i];
				if (setting.status === 'active') {
					batch.update(db.collection(Collections.roomsSettings).doc(setting.id), {
						status: 'archived',
						lastUpdate: now,
					});
					archivedCount++;
					logger.info(`Archiving duplicate setting ${setting.id} for option ${optionId}`);
				}
			}
		}

		if (archivedCount > 0) {
			await batch.commit();
		}

		res.status(200).json({
			message: `Cleanup complete`,
			totalSettings: settingsSnapshot.size,
			optionsWithSettings: settingsByOption.size,
			archivedCount,
		});
	} catch (error) {
		logger.error('Error cleaning up room settings:', error);
		res.status(500).json({ error: 'Failed to cleanup room settings' });
	}
}
