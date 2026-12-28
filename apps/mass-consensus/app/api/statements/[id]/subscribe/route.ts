import { NextRequest, NextResponse } from 'next/server';
import { getVerifiedUserId, unauthorizedResponse } from '@/lib/auth/requestIdentity';
import { getFirestoreAdmin } from '@/lib/firebase/admin';
import { logError } from '@/lib/utils/errorHandling';
import { logger } from '@/lib/utils/logger';
import { resolveSubscriberSource } from '@/lib/utils/subscriberSource';

// Use the same collection as the Firebase function for admin notifications
const EMAIL_SUBSCRIBERS_COLLECTION = 'emailSubscribers';

interface EmailSubscriber {
  subscriberId: string;
  email: string;
  statementId: string;
  userId?: string;
  createdAt: number;
  isActive: boolean;
  source: string;
}

/**
 * POST /api/statements/[id]/subscribe
 * Subscribe to receive email notifications for a statement
 * Works with the admin email notification system in the main app
 */
export async function POST(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const { id: statementId } = await params;
    const body = await request.json();
    const { email, source } = body;
    // Optional: a subscriber need not be signed in, but a uid is only ever the caller's own.
    const userId = await getVerifiedUserId(request);

    // Validate email
    if (!email || typeof email !== 'string') {
      return NextResponse.json(
        { error: 'Email is required' },
        { status: 400 }
      );
    }

    const resolvedSource = resolveSubscriberSource(source);

    const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
    if (!emailRegex.test(email)) {
      return NextResponse.json(
        { error: 'Invalid email format' },
        { status: 400 }
      );
    }

    // Validate statementId
    if (!statementId) {
      return NextResponse.json(
        { error: 'Statement ID is required' },
        { status: 400 }
      );
    }

    const db = getFirestoreAdmin();

    // Check if already subscribed for this source (email + statementId + source)
    const existingQuery = await db
      .collection(EMAIL_SUBSCRIBERS_COLLECTION)
      .where('email', '==', email.toLowerCase())
      .where('statementId', '==', statementId)
      .where('source', '==', resolvedSource)
      .where('isActive', '==', true)
      .limit(1)
      .get();

    if (!existingQuery.empty) {
      // Already subscribed, return success anyway
      return NextResponse.json({
        success: true,
        message: 'Already subscribed',
        alreadySubscribed: true,
        subscriberId: existingQuery.docs[0].id,
      });
    }

    // Create subscription ID matching the format in Firebase function
    const subscriberId = `${statementId}--${email.toLowerCase().replace(/[^a-z0-9]/g, '_')}--${Date.now()}`;

    // Build subscription object, only including userId if it's a valid non-empty string
    const subscription: EmailSubscriber = {
      subscriberId,
      email: email.toLowerCase(),
      statementId,
      createdAt: Date.now(),
      isActive: true,
      source: resolvedSource,
    };

    // Only add userId if it's a valid non-empty string (Firestore rejects undefined values)
    if (userId) {
      subscription.userId = userId;
    }

    await db.collection(EMAIL_SUBSCRIBERS_COLLECTION).doc(subscriberId).set(subscription);

    logger.info('Email subscriber added from mass-consensus', {
      subscriberId,
      statementId,
    });

    return NextResponse.json({
      success: true,
      message: 'Subscribed successfully',
      subscriberId,
    });
  } catch (error) {
    const { id: questionId } = await params;

    logError(error, {
      operation: 'api.subscribe',
      metadata: { questionId },
    });

    return NextResponse.json(
      { error: 'Failed to subscribe' },
      { status: 500 }
    );
  }
}

/**
 * GET /api/statements/[id]/subscribe
 * Whether the caller subscribed this email. Says nothing about other people's.
 */
export async function GET(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const { id: statementId } = await params;
    const userId = await getVerifiedUserId(request);
    if (!userId) return unauthorizedResponse();

    const { searchParams } = new URL(request.url);
    const email = searchParams.get('email');

    if (!email) {
      return NextResponse.json(
        { error: 'Email parameter is required' },
        { status: 400 }
      );
    }

    const db = getFirestoreAdmin();

    const existingQuery = await db
      .collection(EMAIL_SUBSCRIBERS_COLLECTION)
      .where('email', '==', email.toLowerCase())
      .where('statementId', '==', statementId)
      .where('userId', '==', userId)
      .where('isActive', '==', true)
      .limit(1)
      .get();

    return NextResponse.json({
      subscribed: !existingQuery.empty,
    });
  } catch (error) {
    const { id: questionId } = await params;

    logError(error, {
      operation: 'api.subscribe.check',
      metadata: { questionId },
    });

    return NextResponse.json(
      { error: 'Failed to check subscription' },
      { status: 500 }
    );
  }
}

/**
 * DELETE /api/statements/[id]/subscribe
 * Stop the caller's own subscription, by its id or by its email
 */
export async function DELETE(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const { id: statementId } = await params;
    const userId = await getVerifiedUserId(request);
    if (!userId) return unauthorizedResponse();

    const { searchParams } = new URL(request.url);
    const email = searchParams.get('email');
    const subscriberId = searchParams.get('subscriberId');

    const db = getFirestoreAdmin();

    if (subscriberId) {
      // Unsubscribe by subscriber ID
      const subscriberRef = db.collection(EMAIL_SUBSCRIBERS_COLLECTION).doc(subscriberId);
      const subscriber = (await subscriberRef.get()).data() as EmailSubscriber | undefined;
      if (subscriber?.userId !== userId || subscriber.statementId !== statementId) {
        return NextResponse.json({ error: 'Subscription not found' }, { status: 404 });
      }
      await subscriberRef.update({ isActive: false });
    } else if (email) {
      // Unsubscribe by email and statement
      const subscribersSnapshot = await db
        .collection(EMAIL_SUBSCRIBERS_COLLECTION)
        .where('email', '==', email.toLowerCase())
        .where('statementId', '==', statementId)
        .where('userId', '==', userId)
        .get();

      const batch = db.batch();
      subscribersSnapshot.docs.forEach((doc) => {
        batch.update(doc.ref, { isActive: false });
      });
      await batch.commit();
    } else {
      return NextResponse.json(
        { error: 'Either email or subscriberId is required' },
        { status: 400 }
      );
    }

    return NextResponse.json({
      success: true,
      message: 'Unsubscribed successfully',
    });
  } catch (error) {
    const { id: questionId } = await params;

    logError(error, {
      operation: 'api.unsubscribe',
      metadata: { questionId },
    });

    return NextResponse.json(
      { error: 'Failed to unsubscribe' },
      { status: 500 }
    );
  }
}
