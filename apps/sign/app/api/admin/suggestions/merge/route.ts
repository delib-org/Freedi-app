/**
 * POST /api/admin/suggestions/merge
 *
 * Publish an AI-merged text as a new suggestion (not as a new version).
 * Unlike accept-text, this does NOT promote the text — it creates a regular
 * suggestion that the community can vote on.
 */

import { getVerifiedUserId, getVerifiedDisplayName } from '@/lib/auth/requestIdentity';
import { NextRequest, NextResponse } from 'next/server';
import { getFirestoreAdmin } from '@/lib/firebase/admin';
import { getAnonymousDisplayName } from '@/lib/utils/user';
import { checkAdminAccess } from '@/lib/utils/adminAccess';
import { Collections, SourceApp, UNTESTED_RESEARCH_SCORE } from '@freedi/shared-types';
import { createSuggestionStatement } from '@freedi/shared-types';
import { denyOutsideDocument } from '@/lib/auth/documentTarget';
import { denyForeignResearchTarget, findPlace } from '@/lib/researchMode/access';
import { requestJob } from '@/lib/researchMode/jobs';
import { notifyFollowers } from '@/lib/researchMode/notify';
import { logger } from '@/lib/utils/logger';

interface MergeRequest {
	paragraphId: string;
	documentId: string;
	mergedText: string;
	reasoning?: string;
	sourceSuggestionIds: string[];
}

export async function POST(request: NextRequest): Promise<NextResponse> {
	try {
		const userId = await getVerifiedUserId(request);

		if (!userId) {
			return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
		}

		const body: MergeRequest = await request.json();
		const { paragraphId, documentId, mergedText, reasoning, sourceSuggestionIds } = body;

		if (!documentId || !paragraphId || !mergedText?.trim()) {
			return NextResponse.json(
				{ error: 'documentId, paragraphId, and mergedText are required' },
				{ status: 400 }
			);
		}

		if (!sourceSuggestionIds || sourceSuggestionIds.length < 2) {
			return NextResponse.json(
				{ error: 'At least 2 source suggestion IDs are required' },
				{ status: 400 }
			);
		}

		const db = getFirestoreAdmin();

		// Verify admin access
		const accessResult = await checkAdminAccess(db, documentId, userId);
		if (!accessResult.isAdmin || accessResult.isViewer) {
			return NextResponse.json(
				{ error: 'Forbidden - Admin access required' },
				{ status: 403 }
			);
		}

		const foreign =
			(await denyForeignResearchTarget(db, paragraphId, documentId)) ??
			(await denyOutsideDocument(db, paragraphId, documentId));
		if (foreign) return foreign;

		// Create the suggestion statement
		const displayName = (await getVerifiedDisplayName(request)) || getAnonymousDisplayName(userId);
		const creator = {
			uid: userId,
			displayName,
			email: '',
			photoURL: '',
			isAnonymous: false,
		};

		const suggestionStatement = createSuggestionStatement(
			mergedText.trim(),
			paragraphId,
			documentId,
			creator,
			reasoning?.trim()
		);

		if (!suggestionStatement) {
			return NextResponse.json(
				{ error: 'Failed to create suggestion statement' },
				{ status: 500 }
			);
		}

		suggestionStatement.sourceApp = SourceApp.SIGN;

		// Mark as AI-generated merge with source IDs
		const researchPlace = await findPlace(db, paragraphId);
		const statementWithMerge = {
			...suggestionStatement,
			...(researchPlace && { researchScore: UNTESTED_RESEARCH_SCORE }),
			doc: {
				...(suggestionStatement.doc as Record<string, unknown> || {}),
				isAIGenerated: true,
				aiSourceSuggestionIds: sourceSuggestionIds,
			},
		};

		// Write to Firestore — real-time listener will pick it up automatically
		await db.collection(Collections.statements).doc(statementWithMerge.statementId).set(statementWithMerge);
		if (researchPlace) {
			await requestJob(db, 'wording', statementWithMerge.statementId);
			await notifyFollowers(db, researchPlace, suggestionStatement);
		}

		logger.info('[Merge API] AI merge published as suggestion', {
			paragraphId,
			suggestionId: statementWithMerge.statementId,
			sourceCount: sourceSuggestionIds.length,
		});

		return NextResponse.json({
			success: true,
			suggestionId: statementWithMerge.statementId,
		});
	} catch (error) {
		logger.error('[Merge API] Error:', error);

		return NextResponse.json(
			{ error: 'Internal server error' },
			{ status: 500 }
		);
	}
}
