import { NextRequest, NextResponse } from 'next/server';
import { denyWithoutDocumentAccess, filterAccessibleItems, getParticipantIdentity, isVerifiedDocumentAdmin } from '@/lib/auth/requestIdentity';
import { getParticipantId, getParticipantDisplayName } from '@/lib/auth/requestIdentity';
import { denyOutsideDocument, denyWithoutRequiredLogin } from '@/lib/auth/documentTarget';
import { getFirestoreAdmin } from '@/lib/firebase/admin';
import { getAnonymousDisplayName } from '@/lib/utils/user';
import { isUserBlocked } from '@/lib/admin/blocklist';
import { isDocumentFrozen, FROZEN_DOCUMENT_ERROR } from '@/lib/admin/documentStatus';
import { getDemographicName } from '@/lib/firebase/demographicQueries';
import { Collections, StatementType, Statement, SourceApp } from '@freedi/shared-types';
import { createSuggestionStatement } from '@freedi/shared-types';
import { findPlace, guardResearchWrite, Refusal, refuse } from '@/lib/researchMode/access';
import { storedName } from '@/lib/researchMode/names';
import { requestJob } from '@/lib/researchMode/jobs';
import { DuplicateWording, readAnswer, storeProposal } from '@/lib/researchMode/proposals';
import { notifyFollowers } from '@/lib/researchMode/notify';
import { wasWordingTested } from '@/lib/researchMode/wordings';
import { logger } from '@/lib/utils/logger';
import { logResearchAction } from '@/lib/utils/researchLogger';
import { isDocumentItem, ResearchAction, ResearchLink } from '@freedi/shared-types';
import { SUGGESTIONS, QUERY_LIMITS } from '@/constants/common';

interface SuggestionInput {
  suggestedContent: string;
  reasoning?: string;
  documentId: string;
  originalContent: string;
  /** Research Mode: the wording this one answers. */
  improvesOn?: string;
  /** Research Mode: the question on that wording it answers, and the answer. */
  answers?: string;
  answerText?: string;
}

interface EditSuggestionInput {
  suggestionId: string;
  suggestedContent: string;
  reasoning?: string;
}

/**
 * GET /api/suggestions/[paragraphId]
 * Get suggestions for a paragraph (as Statement objects)
 */
export async function GET(
  request: NextRequest,
  { params }: { params: Promise<{ paragraphId: string }> }
) {
  try {
    const { paragraphId } = await params;

    const db = getFirestoreAdmin();

    // Query from statements collection (new system)
    const snapshot = await db
      .collection(Collections.statements)
      .where('parentId', '==', paragraphId)
      .where('statementType', '==', StatementType.option)
      .orderBy('consensus', 'desc')
      .limit(QUERY_LIMITS.SUGGESTIONS)
      .get();

    const statements = await filterAccessibleItems(
      db,
      snapshot.docs.map((doc) => doc.data() as Statement),
      await getParticipantIdentity(request)
    );

    // Convert Statement[] to legacy format for backward compatibility
    const suggestions = statements.map((stmt) => ({
      suggestionId: stmt.statementId,
      paragraphId: paragraphId,
      documentId: stmt.topParentId,
      suggestedContent: stmt.statement,
      reasoning: stmt.reasoning || '', // Return actual reasoning from Statement
      creatorId: stmt.creatorId,
      creatorName: stmt.creator?.displayName || 'Anonymous',
      createdAt: stmt.createdAt,
      votes: stmt.evaluation || 0,
      consensus: stmt.consensus || 0,
    }));

    return NextResponse.json({ suggestions });
  } catch (error) {
    logger.error('[Suggestions API] GET error:', error);

    return NextResponse.json(
      { error: 'Internal server error' },
      { status: 500 }
    );
  }
}

/**
 * POST /api/suggestions/[paragraphId]
 * Create a new suggestion on a paragraph (one per user per paragraph)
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

    const body: SuggestionInput = await request.json();
    const { suggestedContent, reasoning, documentId, originalContent } = body;

    // Debug: Log received data
    logger.info('[Suggestions API] POST - Received data:', {
      hasReasoning: !!reasoning,
      reasoning: reasoning,
      reasoningLength: reasoning?.length || 0,
      userId,
    });

    // Validate input
    if (!suggestedContent || suggestedContent.trim().length < SUGGESTIONS.MIN_LENGTH) {
      return NextResponse.json(
        { error: `Suggestion must be at least ${SUGGESTIONS.MIN_LENGTH} characters` },
        { status: 400 }
      );
    }

    if (suggestedContent.trim().length > SUGGESTIONS.MAX_LENGTH) {
      return NextResponse.json(
        { error: `Suggestion must not exceed ${SUGGESTIONS.MAX_LENGTH} characters` },
        { status: 400 }
      );
    }

    if (reasoning && reasoning.trim().length > SUGGESTIONS.MAX_REASONING_LENGTH) {
      return NextResponse.json(
        { error: `Reasoning must not exceed ${SUGGESTIONS.MAX_REASONING_LENGTH} characters` },
        { status: 400 }
      );
    }

    if (!documentId) {
      return NextResponse.json(
        { error: 'documentId is required' },
        { status: 400 }
      );
    }

    if (!originalContent) {
      return NextResponse.json(
        { error: 'originalContent is required' },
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

    const { place: researchPlace, denied: researchDenied } = await guardResearchWrite(
      request,
      db,
      paragraphId
    );
    if (researchDenied) return researchDenied;
    const isNote = researchPlace?.paragraph.researchLink === ResearchLink.note;
    const isParagraph = researchPlace?.paragraph.statementId === paragraphId && !isNote;
    if (researchPlace && (researchPlace.documentId !== documentId || !isParagraph)) {
      return NextResponse.json({ error: 'Paragraph not found' }, { status: 404 });
    }

    const refused =
      (await denyWithoutRequiredLogin(request, db, documentId, 'suggest')) ??
      (researchPlace ? null : await denyOutsideDocument(db, paragraphId, documentId));
    if (refused) return refused;

    const improvesOn = researchPlace ? body.improvesOn : undefined;
    const answer = researchPlace ? readAnswer(body.answers, body.answerText) : undefined;
    if (improvesOn !== undefined) {
      const improved = typeof improvesOn === 'string' && improvesOn ? await findPlace(db, improvesOn) : null;
      if (improvesOn === paragraphId && researchPlace && isDocumentItem(researchPlace.wording)) {
        return NextResponse.json({ error: 'Wording not found' }, { status: 400 });
      }
      if (improved?.wording.statementId !== improvesOn || improved?.paragraph.statementId !== paragraphId) {
        return NextResponse.json({ error: 'Wording not found' }, { status: 400 });
      }
    }

    // Check if user is admin (admins can create unlimited suggestions)
    const isAdmin = await isVerifiedDocumentAdmin(db, documentId, await getParticipantIdentity(request));

    // Research Mode: many proposals, but each one opens a new set of arguments
    if (researchPlace) {
      const own = await db
        .collection(Collections.statements)
        .where('parentId', '==', paragraphId)
        .where('statementType', '==', StatementType.option)
        .where('creatorId', '==', userId)
        .limit(SUGGESTIONS.MAX_PER_RESEARCHER)
        .get();
      if (own.size >= SUGGESTIONS.MAX_PER_RESEARCHER) {
        return NextResponse.json(
          { error: 'You have too many proposals on this paragraph' },
          { status: 409 }
        );
      }
    }

    // Non-admin users are limited to one suggestion per paragraph (not in Research Mode)
    if (!isAdmin && !researchPlace) {
      const existingSuggestionSnapshot = await db
        .collection(Collections.statements)
        .where('parentId', '==', paragraphId)
        .where('statementType', '==', StatementType.option)
        .where('creatorId', '==', userId)
        .limit(1)
        .get();

      if (!existingSuggestionSnapshot.empty) {
        return NextResponse.json(
          { error: 'You already have a suggestion on this paragraph. Please edit your existing suggestion.' },
          { status: 409 }
        );
      }
    }

    // Get display name. Anonymous users (no account name) fall back to the name
    // they entered in the demographic survey before the anonymous pseudo-name.
    const accountName = await getParticipantDisplayName(request);
    const displayName = researchPlace
      ? storedName(researchPlace, { uid: userId, displayName: accountName })
      : accountName ||
        (await getDemographicName(documentId, userId)) ||
        getAnonymousDisplayName(userId);

    // Create user object
    const creator = {
      uid: userId,
      displayName: displayName,
      email: '', // Not available from cookie
      photoURL: '',
      isAnonymous: false,
    };

    // Create Statement object using utility function
    const paragraphSnap = await db.collection(Collections.statements).doc(paragraphId).get();
    const suggestionStatement = createSuggestionStatement(
      suggestedContent.trim(),
      paragraphId, // officialParagraphId
      documentId,
      creator,
      reasoning?.trim(), // Pass reasoning to be saved in Statement
      paragraphSnap.data()?.accessScope,
    );

    // Debug: Log created statement
    logger.info('[Suggestions API] POST - Created statement:', {
      statementId: suggestionStatement?.statementId,
      hasReasoning: !!suggestionStatement?.reasoning,
      reasoning: suggestionStatement?.reasoning,
    });

    if (!suggestionStatement) {
      return NextResponse.json(
        { error: 'Failed to create suggestion statement' },
        { status: 500 }
      );
    }

    suggestionStatement.sourceApp = SourceApp.SIGN;

    // Write to statements collection (new system)
    if (!researchPlace) {
      await db.collection(Collections.statements).doc(suggestionStatement.statementId).set({ ...suggestionStatement });
    } else {
      await storeProposal(db, { place: researchPlace, proposal: suggestionStatement, improvesOn, answer });
      await notifyFollowers(db, researchPlace, suggestionStatement);
    }

    // Research logging — check top-level document's settings
    const topDocForResearch = await db.collection(Collections.statements).doc(documentId).get();
    const researchEnabled = topDocForResearch.data()?.statementSettings?.enableResearchLogging === true;
    logResearchAction(userId, ResearchAction.SUBMIT_PROPOSAL, researchEnabled, {
      statementId: suggestionStatement.statementId,
      parentId: paragraphId,
      topParentId: documentId,
    });

    logger.info(`[Suggestions API] Created suggestion statement: ${suggestionStatement.statementId}`);

    // Return in legacy format for backward compatibility
    const legacySuggestion = {
      suggestionId: suggestionStatement.statementId,
      paragraphId,
      documentId,
      suggestedContent: suggestedContent.trim(),
      reasoning: reasoning?.trim() || '',
      creatorId: userId,
      creatorDisplayName: displayName,
      createdAt: suggestionStatement.createdAt,
      lastUpdate: suggestionStatement.lastUpdate,
      consensus: suggestionStatement.consensus || 0,
    };

    return NextResponse.json({ success: true, suggestion: legacySuggestion });
  } catch (error) {
    if (error instanceof DuplicateWording) {
      return NextResponse.json({ error: error.message, existingId: error.wordingId }, { status: 409 });
    }
    if (error instanceof Refusal) return refuse(error.status, error.message);
    logger.error('[Suggestions API] POST error:', error);

    return NextResponse.json(
      { error: 'Internal server error' },
      { status: 500 }
    );
  }
}

/**
 * PUT /api/suggestions/[paragraphId]
 * Edit an existing suggestion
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

    const body: EditSuggestionInput = await request.json();
    const { suggestionId, suggestedContent, reasoning } = body;

    // Validate input
    if (!suggestionId) {
      return NextResponse.json(
        { error: 'suggestionId is required' },
        { status: 400 }
      );
    }

    if (!suggestedContent || suggestedContent.trim().length < SUGGESTIONS.MIN_LENGTH) {
      return NextResponse.json(
        { error: `Suggestion must be at least ${SUGGESTIONS.MIN_LENGTH} characters` },
        { status: 400 }
      );
    }

    if (suggestedContent.trim().length > SUGGESTIONS.MAX_LENGTH) {
      return NextResponse.json(
        { error: `Suggestion must not exceed ${SUGGESTIONS.MAX_LENGTH} characters` },
        { status: 400 }
      );
    }

    if (reasoning && reasoning.trim().length > SUGGESTIONS.MAX_REASONING_LENGTH) {
      return NextResponse.json(
        { error: `Reasoning must not exceed ${SUGGESTIONS.MAX_REASONING_LENGTH} characters` },
        { status: 400 }
      );
    }

    const db = getFirestoreAdmin();

    // Verify ownership (check statements collection)
    const suggestionRef = await db.collection(Collections.statements).doc(suggestionId).get();
    if (!suggestionRef.exists) {
      return NextResponse.json(
        { error: 'Suggestion not found' },
        { status: 404 }
      );
    }

    const statement = suggestionRef.data() as Statement;
    if (statement?.creatorId !== userId) {
      return NextResponse.json(
        { error: 'Not authorized to edit this suggestion' },
        { status: 403 }
      );
    }

    if (statement.researchValidity) {
      return NextResponse.json({ error: 'Suggestion not found' }, { status: 404 });
    }
    const research = await guardResearchWrite(request, db, suggestionId);
    if (research.denied) return research.denied;
    if (research.place?.isCurrent) {
      return NextResponse.json({ error: 'This wording is the current text' }, { status: 409 });
    }

    const change = {
      statement: suggestedContent.trim(),
      reasoning: reasoning?.trim() || null, // Update reasoning (null removes it if empty)
      lastUpdate: Date.now(),
    };
    const suggestionDoc = db.collection(Collections.statements).doc(suggestionId);
    if (research.place) {
      // Research Mode: what others tested keeps its text. Reading the wording in
      // the transaction makes an argument added meanwhile retry against it.
      const wasTested = await db.runTransaction(async (transaction) => {
        await transaction.get(suggestionDoc);
        const tested = await wasWordingTested(transaction, db, statement);
        if (!tested) transaction.update(suggestionDoc, change);

        return tested;
      });
      if (wasTested) {
        return NextResponse.json(
          { error: 'This wording was already tested. Propose a new wording instead.' },
          { status: 409 }
        );
      }
    } else {
      await suggestionDoc.update(change);
    }

    logger.info(`[Suggestions API] Updated suggestion statement: ${suggestionId}`);

    // Return in legacy format for backward compatibility
    const updatedSuggestion = {
      suggestionId: statement.statementId,
      paragraphId: statement.parentId,
      documentId: statement.topParentId,
      suggestedContent: suggestedContent.trim(),
      reasoning: reasoning?.trim() || '',
      creatorId: statement.creatorId,
      creatorDisplayName: statement.creator?.displayName || 'Anonymous',
      createdAt: statement.createdAt,
      lastUpdate: Date.now(),
      consensus: statement.consensus || 0,
    };

    return NextResponse.json({ success: true, suggestion: updatedSuggestion });
  } catch (error) {
    logger.error('[Suggestions API] PUT error:', error);

    return NextResponse.json(
      { error: 'Internal server error' },
      { status: 500 }
    );
  }
}

/**
 * DELETE /api/suggestions/[paragraphId]
 * Delete a suggestion (requires suggestion ID in body)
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
    const { suggestionId } = body;

    if (!suggestionId) {
      return NextResponse.json(
        { error: 'suggestionId is required' },
        { status: 400 }
      );
    }

    const db = getFirestoreAdmin();

    // Verify ownership (check statements collection)
    const suggestionRef = await db.collection(Collections.statements).doc(suggestionId).get();
    if (!suggestionRef.exists) {
      return NextResponse.json(
        { error: 'Suggestion not found' },
        { status: 404 }
      );
    }

    const statement = suggestionRef.data() as Statement;
    if (statement?.creatorId !== userId) {
      return NextResponse.json(
        { error: 'Not authorized to delete this suggestion' },
        { status: 403 }
      );
    }

    if (statement.researchValidity) {
      return NextResponse.json({ error: 'Suggestion not found' }, { status: 404 });
    }
    const research = await guardResearchWrite(request, db, suggestionId);
    if (research.denied) return research.denied;
    if (research.place?.isCurrent) {
      return NextResponse.json({ error: 'This wording is the current text' }, { status: 409 });
    }

    // Soft delete by setting hide flag
    await db.collection(Collections.statements).doc(suggestionId).update({
      hide: true,
      lastUpdate: Date.now(),
    });
    if (research.place) await requestJob(db, 'wording', research.place.paragraph.statementId);

    logger.info(`[Suggestions API] Deleted suggestion statement: ${suggestionId}`);

    return NextResponse.json({ success: true });
  } catch (error) {
    logger.error('[Suggestions API] DELETE error:', error);

    return NextResponse.json(
      { error: 'Internal server error' },
      { status: 500 }
    );
  }
}
