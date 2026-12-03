import { NextRequest, NextResponse } from 'next/server';
import { getVerifiedUserId } from '@/lib/auth/requestIdentity';
import { getFirebaseAdmin } from '@/lib/firebase/admin';
import { isDocumentInResearchMode, OUTSIDE_REPLACEMENT_ERROR } from '@/lib/admin/documentStatus';
import { checkAdminAccess } from '@/lib/utils/adminAccess';
import {
	Collections,
	AdminPermissionLevel,
	VersionChange,
	DocumentVersion,
	ChangeDecision,
	ChangeType,
	VersionStatus,
} from '@freedi/shared-types';
import { logger } from '@/lib/utils/logger';
import { VERSIONING } from '@/constants/common';
import * as v from 'valibot';

/**
 * Valibot schema for change update input
 */
const UpdateChangeInputSchema = v.object({
	adminDecision: v.picklist([
		ChangeDecision.pending,
		ChangeDecision.approved,
		ChangeDecision.rejected,
		ChangeDecision.modified,
	]),
	finalContent: v.optional(v.string()),
	adminNote: v.optional(v.pipe(v.string(), v.maxLength(1000))),
});

type UpdateChangeInput = v.InferOutput<typeof UpdateChangeInputSchema>;

/**
 * GET /api/admin/changes/[changeId]
 * Get a specific change
 */
export async function GET(
	request: NextRequest,
	{ params }: { params: Promise<{ changeId: string }> }
): Promise<NextResponse> {
	try {
		const { changeId } = await params;
		const userId = await getVerifiedUserId(request);

		if (!userId) {
			return NextResponse.json(
				{ error: 'Unauthorized' },
				{ status: 401 }
			);
		}

		const { db } = getFirebaseAdmin();

		// Get the change
		const changeRef = db.collection(Collections.versionChanges).doc(changeId);
		const changeSnap = await changeRef.get();

		if (!changeSnap.exists) {
			return NextResponse.json(
				{ error: 'Change not found' },
				{ status: 404 }
			);
		}

		const change = changeSnap.data() as VersionChange;

		// Get the version to find the document ID
		const versionRef = db.collection(Collections.documentVersions).doc(change.versionId);
		const versionSnap = await versionRef.get();

		if (!versionSnap.exists) {
			return NextResponse.json(
				{ error: 'Version not found' },
				{ status: 404 }
			);
		}

		const version = versionSnap.data() as DocumentVersion;

		// Check admin access
		const accessResult = await checkAdminAccess(db, version.documentId, userId);

		if (!accessResult.isAdmin) {
			return NextResponse.json(
				{ error: 'Forbidden - Admin access required' },
				{ status: 403 }
			);
		}

		return NextResponse.json({ change });
	} catch (error) {
		logger.error('[Changes API] GET error:', error);

		return NextResponse.json(
			{ error: 'Internal server error' },
			{ status: 500 }
		);
	}
}

/**
 * PUT /api/admin/changes/[changeId]
 * Update admin decision on a change
 */
export async function PUT(
	request: NextRequest,
	{ params }: { params: Promise<{ changeId: string }> }
): Promise<NextResponse> {
	try {
		const { changeId } = await params;
		const userId = await getVerifiedUserId(request);

		if (!userId) {
			return NextResponse.json(
				{ error: 'Unauthorized' },
				{ status: 401 }
			);
		}

		const { db } = getFirebaseAdmin();

		// Get the change
		const changeRef = db.collection(Collections.versionChanges).doc(changeId);
		const changeSnap = await changeRef.get();

		if (!changeSnap.exists) {
			return NextResponse.json(
				{ error: 'Change not found' },
				{ status: 404 }
			);
		}

		const change = changeSnap.data() as VersionChange;

		// Get the version to find the document ID and check status
		const versionRef = db.collection(Collections.documentVersions).doc(change.versionId);
		const versionSnap = await versionRef.get();

		if (!versionSnap.exists) {
			return NextResponse.json(
				{ error: 'Version not found' },
				{ status: 404 }
			);
		}

		const version = versionSnap.data() as DocumentVersion;

		// Only allow changes to draft versions
		if (version.status !== VersionStatus.draft) {
			return NextResponse.json(
				{ error: 'Cannot modify changes for non-draft versions' },
				{ status: 400 }
			);
		}

		// Check admin access - must be admin or owner
		const accessResult = await checkAdminAccess(db, version.documentId, userId);

		if (!accessResult.isAdmin || accessResult.permissionLevel === AdminPermissionLevel.viewer) {
			return NextResponse.json(
				{ error: 'Forbidden - Admin access required' },
				{ status: 403 }
			);
		}

		// Parse and validate request body
		let body: UpdateChangeInput;
		try {
			const rawBody = await request.json();
			body = v.parse(UpdateChangeInputSchema, rawBody);
		} catch (validationError) {
			const issues = validationError instanceof v.ValiError ? validationError.issues : [];
			return NextResponse.json(
				{
					error: 'Invalid request body',
					details: issues.map((issue: v.BaseIssue<unknown>) => ({
						path: issue.path?.map((p) => String(p.key)).join('.'),
						message: issue.message,
					})),
				},
				{ status: 400 }
			);
		}

		if (await isDocumentInResearchMode(db, version.documentId)) {
			return NextResponse.json({ error: OUTSIDE_REPLACEMENT_ERROR }, { status: 409 });
		}

		// Build update object
		const updateData: Partial<VersionChange> = {
			adminDecision: body.adminDecision,
			adminModifiedAt: Date.now(),
			adminModifiedBy: userId,
		};

		// If modified, require finalContent
		if (body.adminDecision === ChangeDecision.modified) {
			if (!body.finalContent || body.finalContent.trim().length === 0) {
				return NextResponse.json(
					{ error: 'finalContent is required when decision is "modified"' },
					{ status: 400 }
				);
			}
			updateData.finalContent = body.finalContent.trim();
		}

		// If approved, set finalContent to proposedContent
		if (body.adminDecision === ChangeDecision.approved) {
			updateData.finalContent = change.proposedContent;
		}

		// Optional admin note
		if (body.adminNote !== undefined) {
			if (body.adminNote.length > VERSIONING.MAX_AI_REASONING_LENGTH) {
				return NextResponse.json(
					{ error: `Admin note must not exceed ${VERSIONING.MAX_AI_REASONING_LENGTH} characters` },
					{ status: 400 }
				);
			}
			updateData.adminNote = body.adminNote;
		}

		await changeRef.update(updateData);

		logger.info(`[Changes API] Updated change ${changeId} with decision ${body.adminDecision}`);

		// Apply approved/modified changes immediately to the paragraph Statement document
		let appliedToDocument = false;
		if (body.adminDecision === ChangeDecision.approved || body.adminDecision === ChangeDecision.modified) {
			const finalContent = body.adminDecision === ChangeDecision.modified
				? body.finalContent!.trim()
				: change.proposedContent;

			if (change.changeType === ChangeType.removed) {
				// Hide the paragraph statement
				const paragraphRef = db.collection(Collections.statements).doc(change.paragraphId);
				const paragraphSnap = await paragraphRef.get();
				if (paragraphSnap.exists) {
					await paragraphRef.update({ hide: true, lastUpdate: Date.now() });
					appliedToDocument = true;
				}
			} else {
				// Update the paragraph Statement document's text (modified or added)
				const paragraphRef = db.collection(Collections.statements).doc(change.paragraphId);
				const paragraphSnap = await paragraphRef.get();
				if (paragraphSnap.exists) {
					await paragraphRef.update({
						statement: finalContent,
						lastUpdate: Date.now(),
					});
					appliedToDocument = true;
				}
			}

			if (appliedToDocument) {
				logger.info(`[Changes API] Applied change ${changeId} to paragraph ${change.paragraphId}`);
			}
		}

		// If rejected, revert to original content (in case previously approved)
		if (body.adminDecision === ChangeDecision.rejected) {
			const paragraphRef = db.collection(Collections.statements).doc(change.paragraphId);
			const paragraphSnap = await paragraphRef.get();

			if (paragraphSnap.exists) {
				await paragraphRef.update({
					statement: change.originalContent,
					lastUpdate: Date.now(),
				});
				logger.info(`[Changes API] Reverted paragraph ${change.paragraphId} to original content`);
			}
		}

		// Return updated change
		const updatedChangeSnap = await changeRef.get();
		const updatedChange = updatedChangeSnap.data() as VersionChange;

		return NextResponse.json({
			success: true,
			change: updatedChange,
			appliedToDocument,
		});
	} catch (error) {
		logger.error('[Changes API] PUT error:', error);

		return NextResponse.json(
			{ error: 'Internal server error' },
			{ status: 500 }
		);
	}
}
