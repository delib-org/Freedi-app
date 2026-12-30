import { NextRequest, NextResponse } from 'next/server';
import { denyWithoutDocumentAccess, filterAccessibleItems, getParticipantIdentity } from '@/lib/auth/requestIdentity';
import { getParticipantId } from '@/lib/auth/requestIdentity';
import { denyOutsideOrWholeDocument, denyWithoutRequiredLogin } from '@/lib/auth/documentTarget';
import { getFirestoreAdmin } from '@/lib/firebase/admin';
import { Collections } from '@freedi/shared-types';
import { isUserBlocked } from '@/lib/admin/blocklist';
import { isDocumentFrozen, FROZEN_DOCUMENT_ERROR } from '@/lib/admin/documentStatus';
import { logger } from '@/lib/utils/logger';

interface ApprovalInput {
  approval: boolean;
  documentId: string;
}

/**
 * GET /api/approvals/[paragraphId]
 * Get user's approval for a paragraph
 */
export async function GET(
  request: NextRequest,
  { params }: { params: Promise<{ paragraphId: string }> }
) {
  try {
    const { paragraphId } = await params;
    const userId = await getParticipantId(request);

    if (!userId) {
      return NextResponse.json(
        { error: 'User not authenticated' },
        { status: 401 }
      );
    }

    const db = getFirestoreAdmin();
    const approvalId = `${userId}--${paragraphId}`;
    const doc = await db.collection(Collections.approval).doc(approvalId).get();

    if (!doc.exists) {
      return NextResponse.json({ approval: null });
    }

    const [approval] = await filterAccessibleItems(
      db,
      [doc.data() as { documentId?: string; topParentId?: string }],
      await getParticipantIdentity(request)
    );

    return NextResponse.json({ approval: approval ?? null });
  } catch (error) {
    logger.error('[Approvals API] GET error:', error);

    return NextResponse.json(
      { error: 'Internal server error' },
      { status: 500 }
    );
  }
}

/**
 * POST /api/approvals/[paragraphId]
 * Create or update user's approval for a paragraph
 */
export async function POST(
  request: NextRequest,
  { params }: { params: Promise<{ paragraphId: string }> }
) {
  try {
    const { paragraphId } = await params;
    const userId = await getParticipantId(request);

    if (!userId) {
      return NextResponse.json(
        { error: 'User not authenticated' },
        { status: 401 }
      );
    }

    const body: ApprovalInput = await request.json();
    const { approval, documentId } = body;

    // Validate approval value
    if (typeof approval !== 'boolean') {
      return NextResponse.json(
        { error: 'Approval must be a boolean' },
        { status: 400 }
      );
    }

    if (!documentId) {
      return NextResponse.json(
        { error: 'documentId is required' },
        { status: 400 }
      );
    }

    const db = getFirestoreAdmin();

    const denied = await denyWithoutDocumentAccess(db, documentId, await getParticipantIdentity(request));
    if (denied) return denied;

    if (await isUserBlocked(db, documentId, userId)) {
      return NextResponse.json(
        { error: 'You are not permitted to contribute to this document' },
        { status: 403 }
      );
    }

    if (await isDocumentFrozen(db, documentId)) {
      return NextResponse.json(
        { error: FROZEN_DOCUMENT_ERROR },
        { status: 403 }
      );
    }

    const refused =
      (await denyWithoutRequiredLogin(request, db, documentId, 'respond')) ??
      (await denyOutsideOrWholeDocument(db, paragraphId, documentId));
    if (refused) return refused;

    const approvalId = `${userId}--${paragraphId}`;

    // For statement-based paragraphs:
    // - paragraphId IS the statementId (each paragraph is a Statement document)
    // - This allows the Firebase function (fn_approval.ts) to update the paragraph's documentApproval field
    const approvalData = {
      approvalId,
      statementId: paragraphId, // For statement-based paragraphs, paragraphId IS the statementId
      paragraphId, // Keep for backward compatibility and clarity
      documentId,
      topParentId: documentId,
      userId,
      approval,
      createdAt: Date.now(),
    };

    await db.collection(Collections.approval).doc(approvalId).set(approvalData);

    logger.info(`[Approvals API] Created/updated approval: ${approvalId} - ${approval}`);

    return NextResponse.json({ success: true, approval: approvalData });
  } catch (error) {
    logger.error('[Approvals API] POST error:', error);

    return NextResponse.json(
      { error: 'Internal server error' },
      { status: 500 }
    );
  }
}

/**
 * DELETE /api/approvals/[paragraphId]
 * Remove user's approval for a paragraph
 */
export async function DELETE(
  request: NextRequest,
  { params }: { params: Promise<{ paragraphId: string }> }
) {
  try {
    const { paragraphId } = await params;
    const userId = await getParticipantId(request);

    if (!userId) {
      return NextResponse.json(
        { error: 'User not authenticated' },
        { status: 401 }
      );
    }

    const db = getFirestoreAdmin();
    const approvalId = `${userId}--${paragraphId}`;

    await db.collection(Collections.approval).doc(approvalId).delete();

    logger.info(`[Approvals API] Deleted approval: ${approvalId}`);

    return NextResponse.json({ success: true });
  } catch (error) {
    logger.error('[Approvals API] DELETE error:', error);

    return NextResponse.json(
      { error: 'Internal server error' },
      { status: 500 }
    );
  }
}
