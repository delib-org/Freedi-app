import { NextRequest, NextResponse } from 'next/server';
import { denyWithoutDocumentAccess, filterAccessibleItems, getParticipantIdentity } from '@/lib/auth/requestIdentity';
import { getParticipantId, getParticipantDisplayName, isAnonymousParticipant } from '@/lib/auth/requestIdentity';
import { getFirestoreAdmin } from '@/lib/firebase/admin';
import { getAnonymousDisplayName } from '@/lib/utils/user';
import { Collections, StatementType, inheritedAccessScope } from '@freedi/shared-types';
import { isUserBlocked } from '@/lib/admin/blocklist';
import { isDocumentFrozen, FROZEN_DOCUMENT_ERROR } from '@/lib/admin/documentStatus';
import { getDemographicName } from '@/lib/firebase/demographicQueries';
import { findPlace } from '@/lib/researchMode/access';
import { logger } from '@/lib/utils/logger';
import { logResearchAction } from '@/lib/utils/researchLogger';
import { ResearchAction } from '@freedi/shared-types';

interface CommentInput {
  statement: string;
  documentId: string;
}

interface EditCommentInput {
  commentId: string;
  statement: string;
}

/**
 * GET /api/comments/[paragraphId]
 * Get comments for a paragraph
 */
export async function GET(
  request: NextRequest,
  { params }: { params: Promise<{ paragraphId: string }> }
) {
  try {
    const { paragraphId } = await params;

    const db = getFirestoreAdmin();

    const snapshot = await db
      .collection(Collections.statements)
      .where('parentId', '==', paragraphId)
      .where('statementType', '==', StatementType.statement)
      .orderBy('createdAt', 'asc')
      .limit(100)
      .get();

    const visible = snapshot.docs
      .map((doc) => doc.data())
      .filter((c) => !c.hide);
    const comments = await filterAccessibleItems(db, visible, await getParticipantIdentity(request));

    return NextResponse.json({ comments });
  } catch (error) {
    logger.error('[Comments API] GET error:', error);

    return NextResponse.json(
      { error: 'Internal server error' },
      { status: 500 }
    );
  }
}

/**
 * POST /api/comments/[paragraphId]
 * Create a new comment on a paragraph (one per user per paragraph)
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

    const body: CommentInput = await request.json();
    const { statement, documentId } = body;

    // Validate input
    if (!statement || statement.trim().length === 0) {
      return NextResponse.json(
        { error: 'Comment text is required' },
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

    // Reject all interaction when an admin has frozen the document.
    if (await isDocumentFrozen(db, documentId)) {
      return NextResponse.json(
        { error: FROZEN_DOCUMENT_ERROR },
        { status: 403 }
      );
    }

    // Research Mode: old comments are read-only notes, new ones are arguments
    if (await findPlace(db, paragraphId)) {
      return NextResponse.json({ error: 'Comments are closed in Research Mode' }, { status: 403 });
    }

    // Enforce the document's "require Google login" setting server-side —
    // it is otherwise only a client-side gate, and every visitor carries an
    // anonymous "_uid" cookie minted by middleware.
    const commentDocSnap = await db.collection(Collections.statements).doc(documentId).get();
    if (
      commentDocSnap.data()?.signSettings?.requireGoogleLogin === true &&
      (await isAnonymousParticipant(request))
    ) {
      return NextResponse.json(
        {
          error: 'Google sign-in required',
          message: 'You must sign in with Google to comment on this document.',
        },
        { status: 403 }
      );
    }

    // Enforce paragraph-level interaction rules server-side. Titles/headings are
    // structural and never accept comments (the allowHeaderReactions setting governs
    // only approve/reject on headers, not comments). Paragraphs an admin marked
    // non-interactive are also off-limits. This was previously only gated client-side,
    // so headers/titles imported as bold text could still be commented via direct API.
    const paragraphSnap = await db.collection(Collections.statements).doc(paragraphId).get();
    const paragraphData = paragraphSnap.data();
    const paragraphType = paragraphData?.blockType || paragraphData?.doc?.paragraphType || 'paragraph';
    const isHeaderParagraph = /^h[1-6]$/.test(paragraphType);
    if (isHeaderParagraph || paragraphData?.doc?.isNonInteractive === true) {
      return NextResponse.json(
        { error: 'Comments are not allowed on this paragraph' },
        { status: 403 }
      );
    }

    // Check if user already has a comment on this paragraph
    const existingCommentSnapshot = await db
      .collection(Collections.statements)
      .where('parentId', '==', paragraphId)
      .where('creatorId', '==', userId)
      .where('statementType', '==', StatementType.statement)
      .where('hide', '==', false)
      .limit(1)
      .get();

    if (!existingCommentSnapshot.empty) {
      return NextResponse.json(
        { error: 'You already have a comment on this paragraph. Please edit your existing comment.' },
        { status: 409 }
      );
    }

    // Get display name. Anonymous users (no account name) fall back to the name
    // they entered in the demographic survey before the anonymous pseudo-name.
    const displayName =
      (await getParticipantDisplayName(request)) ||
      (await getDemographicName(documentId, userId)) ||
      getAnonymousDisplayName(userId);

    // Generate unique ID
    const statementId = `${userId}--${Date.now()}--${Math.random().toString(36).substring(2, 9)}`;

    const comment = {
      ...inheritedAccessScope(paragraphData),
      statementId,
      statement: statement.trim(),
      statementType: StatementType.statement,
      parentId: paragraphId, // Reference to embedded paragraph
      paragraphId, // Explicit reference for clarity
      topParentId: documentId,
      documentId, // Explicit reference for queries
      creatorId: userId,
      creator: {
        displayName,
        uid: userId,
      },
      createdAt: Date.now(),
      lastUpdate: Date.now(),
      consensus: 0,
      hide: false,
    };

    await db.collection(Collections.statements).doc(statementId).set(comment);

    // Research logging — check top-level document's settings
    const topDoc = await db.collection(Collections.statements).doc(documentId).get();
    const researchEnabled = topDoc.data()?.statementSettings?.enableResearchLogging === true;
    logResearchAction(userId, ResearchAction.CREATE_STATEMENT, researchEnabled, {
      statementId,
      parentId: paragraphId,
      topParentId: documentId,
    });

    logger.info(`[Comments API] Created comment: ${statementId}`);

    return NextResponse.json({ success: true, comment });
  } catch (error) {
    logger.error('[Comments API] POST error:', error);

    return NextResponse.json(
      { error: 'Internal server error' },
      { status: 500 }
    );
  }
}

/**
 * PUT /api/comments/[paragraphId]
 * Edit an existing comment
 */
export async function PUT(
  request: NextRequest,
  { params }: { params: Promise<{ paragraphId: string }> }
) {
  try {
    await params; // Consume params
    const userId = await getParticipantId(request);

    if (!userId) {
      return NextResponse.json(
        { error: 'User not authenticated' },
        { status: 401 }
      );
    }

    const body: EditCommentInput = await request.json();
    const { commentId, statement } = body;

    // Validate input
    if (!commentId) {
      return NextResponse.json(
        { error: 'commentId is required' },
        { status: 400 }
      );
    }

    if (!statement || statement.trim().length === 0) {
      return NextResponse.json(
        { error: 'Comment text is required' },
        { status: 400 }
      );
    }

    const db = getFirestoreAdmin();

    // Verify ownership
    const commentRef = await db.collection(Collections.statements).doc(commentId).get();
    if (!commentRef.exists) {
      return NextResponse.json(
        { error: 'Comment not found' },
        { status: 404 }
      );
    }

    const comment = commentRef.data();
    if (comment?.creatorId !== userId) {
      return NextResponse.json(
        { error: 'Not authorized to edit this comment' },
        { status: 403 }
      );
    }

    // Research Mode: arguments and wordings have their own routes
    if (comment?.researchValidity || (await findPlace(db, commentId))) {
      return NextResponse.json({ error: 'Comment not found' }, { status: 404 });
    }

    if (comment?.parentId && (await findPlace(db, comment.parentId))) {
      return NextResponse.json({ error: 'Comments are closed in Research Mode' }, { status: 403 });
    }

    // Update the comment
    await db.collection(Collections.statements).doc(commentId).update({
      statement: statement.trim(),
      lastUpdate: Date.now(),
    });

    logger.info(`[Comments API] Updated comment: ${commentId}`);

    // Return updated comment
    const updatedComment = {
      ...comment,
      statement: statement.trim(),
      lastUpdate: Date.now(),
    };

    return NextResponse.json({ success: true, comment: updatedComment });
  } catch (error) {
    logger.error('[Comments API] PUT error:', error);

    return NextResponse.json(
      { error: 'Internal server error' },
      { status: 500 }
    );
  }
}

/**
 * DELETE /api/comments/[paragraphId]
 * Delete a comment (requires comment ID in body)
 */
export async function DELETE(
  request: NextRequest,
  { params }: { params: Promise<{ paragraphId: string }> }
) {
  try {
    await params; // Consume params even if not used
    const userId = await getParticipantId(request);

    if (!userId) {
      return NextResponse.json(
        { error: 'User not authenticated' },
        { status: 401 }
      );
    }

    const body = await request.json();
    const { commentId } = body;

    if (!commentId) {
      return NextResponse.json(
        { error: 'commentId is required' },
        { status: 400 }
      );
    }

    const db = getFirestoreAdmin();

    // Verify ownership
    const commentRef = await db.collection(Collections.statements).doc(commentId).get();
    if (!commentRef.exists) {
      return NextResponse.json(
        { error: 'Comment not found' },
        { status: 404 }
      );
    }

    const comment = commentRef.data();
    if (comment?.creatorId !== userId) {
      return NextResponse.json(
        { error: 'Not authorized to delete this comment' },
        { status: 403 }
      );
    }

    // Research Mode: arguments and wordings have their own routes
    if (comment?.researchValidity || (await findPlace(db, commentId))) {
      return NextResponse.json({ error: 'Comment not found' }, { status: 404 });
    }

    // Soft delete by setting hide flag
    await db.collection(Collections.statements).doc(commentId).update({
      hide: true,
      lastUpdate: Date.now(),
    });

    logger.info(`[Comments API] Deleted comment: ${commentId}`);

    return NextResponse.json({ success: true });
  } catch (error) {
    logger.error('[Comments API] DELETE error:', error);

    return NextResponse.json(
      { error: 'Internal server error' },
      { status: 500 }
    );
  }
}
