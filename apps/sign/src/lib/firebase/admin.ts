import { initializeApp, getApps, cert, App } from 'firebase-admin/app';
import { getFirestore, Firestore } from 'firebase-admin/firestore';
import { getStorage, Storage } from 'firebase-admin/storage';
import { getAuth, Auth } from 'firebase-admin/auth';
import { logError } from '@/lib/utils/errorHandling';

// Set emulator host BEFORE any Firebase initialization
// This allows Firebase Admin to automatically connect to the emulator
if (process.env.USE_FIREBASE_EMULATOR === 'true' && process.env.FIRESTORE_EMULATOR_HOST) {
  process.env.FIRESTORE_EMULATOR_HOST = process.env.FIRESTORE_EMULATOR_HOST;
}

let app: App;
let firestore: Firestore;
let storage: Storage;
let auth: Auth;

/**
 * Initialize Firebase Admin SDK
 * Only initializes once per server instance
 */
export function initializeFirebaseAdmin(): App {
  if (getApps().length > 0) {
    app = getApps()[0]!;
    return app;
  }

  try {
    // Check if we have explicit credentials or should use default
    const hasExplicitCredentials =
      process.env.FIREBASE_CLIENT_EMAIL &&
      process.env.FIREBASE_PRIVATE_KEY;

    const hasServiceAccountFile = process.env.GOOGLE_APPLICATION_CREDENTIALS;

    if (hasExplicitCredentials) {
      // Initialize with explicit service account credentials
      // Handle various newline formats from environment variables
      let privateKey = process.env.FIREBASE_PRIVATE_KEY || '';

      // Replace escaped newlines with actual newlines
      // This handles both \\n (double escaped) and \n (single escaped from JSON)
      privateKey = privateKey.replace(/\\n/g, '\n');

      // If the key still doesn't have actual newlines, try to fix common issues
      if (!privateKey.includes('\n') && privateKey.includes('-----BEGIN')) {
        // The key might have been URL encoded or have other escape issues
        privateKey = privateKey.replace(/\\\\n/g, '\n');
      }

      const storageBucket = process.env.NEXT_PUBLIC_FIREBASE_STORAGE_BUCKET || process.env.FIREBASE_STORAGE_BUCKET || `${process.env.FIREBASE_PROJECT_ID}.appspot.com`;
      app = initializeApp({
        credential: cert({
          projectId: process.env.FIREBASE_PROJECT_ID,
          clientEmail: process.env.FIREBASE_CLIENT_EMAIL,
          privateKey,
        }),
        projectId: process.env.FIREBASE_PROJECT_ID,
        storageBucket,
      });
    } else if (hasServiceAccountFile) {
      // Initialize with service account file (GOOGLE_APPLICATION_CREDENTIALS)
      // eslint-disable-next-line @typescript-eslint/no-require-imports
      const fs = require('fs');
      const serviceAccount = JSON.parse(fs.readFileSync(hasServiceAccountFile, 'utf8'));
      const storageBucket = process.env.NEXT_PUBLIC_FIREBASE_STORAGE_BUCKET || process.env.FIREBASE_STORAGE_BUCKET || `${serviceAccount.project_id}.appspot.com`;
      app = initializeApp({
        credential: cert(serviceAccount),
        projectId: serviceAccount.project_id,
        storageBucket,
      });
    } else {
      // Use default credentials (works in Firebase Functions, Cloud Run, etc.)
      const storageBucket = process.env.NEXT_PUBLIC_FIREBASE_STORAGE_BUCKET || process.env.FIREBASE_STORAGE_BUCKET || `${process.env.FIREBASE_PROJECT_ID}.appspot.com`;
      app = initializeApp({
        projectId: process.env.FIREBASE_PROJECT_ID,
        storageBucket,
      });
    }

    return app;
  } catch (error) {
    logError(error, { operation: 'firebase.initializeFirebaseAdmin' });
    throw error;
  }
}

/**
 * Get Firestore instance
 * Lazy initialization - emulator connection is automatic via FIRESTORE_EMULATOR_HOST env var
 */
export function getFirestoreAdmin(): Firestore {
  if (!firestore) {
    if (!app) {
      initializeFirebaseAdmin();
    }
    firestore = getFirestore(app);
  }
  return firestore;
}

/**
 * Get Firebase Admin with db access
 * Convenience function for API routes
 */
export function getFirebaseAdmin(): { db: Firestore; app: App } {
  if (!app) {
    initializeFirebaseAdmin();
  }

  return {
    db: getFirestoreAdmin(),
    app,
  };
}

/**
 * Get Firebase Admin Auth instance
 */
export function getAuthAdmin(): Auth {
  if (!auth) {
    if (!app) {
      initializeFirebaseAdmin();
    }
    auth = getAuth(app);
  }

  return auth;
}

/**
 * Verified user identity extracted from a Firebase ID token.
 */
export interface VerifiedUser {
  uid: string;
  email: string | null;
  /** The provider proved the address is theirs. Email sign-up alone does not. */
  emailVerified?: boolean;
  displayName: string | null;
  isAnonymous: boolean;
}

interface FirebaseClaims {
  uid: string;
  email?: string;
  email_verified?: boolean;
  name?: unknown;
  firebase: { sign_in_provider: string };
}

function toVerifiedUser(decoded: FirebaseClaims): VerifiedUser {
  return {
    uid: decoded.uid,
    email: decoded.email ?? null,
    emailVerified: decoded.email_verified === true,
    displayName: typeof decoded.name === 'string' ? decoded.name : null,
    isAnonymous: decoded.firebase.sign_in_provider === 'anonymous',
  };
}

/** Expected outcomes of a stale browser session, not faults worth reporting. */
const EXPIRED_CREDENTIAL_CODES = new Set([
  'auth/id-token-expired',
  'auth/id-token-revoked',
  'auth/session-cookie-expired',
  'auth/session-cookie-revoked',
  'auth/argument-error',
]);

function reportCredentialFailure(error: unknown, operation: string): void {
  const code = (error as { code?: string } | undefined)?.code;
  if (code && EXPIRED_CREDENTIAL_CODES.has(code)) return;

  logError(error, { operation });
}

/**
 * Verify a Firebase ID token from an `Authorization: Bearer <token>` header.
 * Returns the trusted user identity (uid, email, displayName) or null when the
 * header is missing/malformed or the token fails verification.
 *
 * This is the source of truth for the invitee's email — the email is no longer
 * stored in cookies (PII removal), so invitation-accept routes must verify the
 * ID token here instead of reading a cookie.
 */
export async function verifyAuthHeader(
  authHeader: string | null,
  checkRevoked = false
): Promise<VerifiedUser | null> {
  if (!authHeader) return null;

  const match = authHeader.match(/^Bearer\s+(.+)$/i);
  if (!match) return null;

  try {
    return toVerifiedUser(await getAuthAdmin().verifyIdToken(match[1], checkRevoked));
  } catch (error) {
    reportCredentialFailure(error, 'firebase.verifyAuthHeader');

    return null;
  }
}

/**
 * Verify the signed `__session` cookie minted by POST /api/auth/session.
 * @param checkRevoked - also ask Firebase about revocation (network call);
 *   use on admin paths, skip on participant paths.
 */
export async function verifySessionCookieValue(
  sessionCookie: string | undefined,
  checkRevoked = false
): Promise<VerifiedUser | null> {
  if (!sessionCookie) return null;

  try {
    return toVerifiedUser(await getAuthAdmin().verifySessionCookie(sessionCookie, checkRevoked));
  } catch (error) {
    reportCredentialFailure(error, 'firebase.verifySessionCookieValue');

    return null;
  }
}

/**
 * Get Firebase Storage instance
 */
export function getStorageAdmin(): Storage {
  if (!storage) {
    if (!app) {
      initializeFirebaseAdmin();
    }

    storage = getStorage(app);
  }

  return storage;
}

/**
 * Maximum image size in bytes (5 MB)
 */
const MAX_IMAGE_SIZE = 5 * 1024 * 1024;

/**
 * Download an image from a URL and upload it to Firebase Storage
 * @param sourceUrl - The URL to download the image from
 * @param storagePath - The path in Firebase Storage (e.g., 'documents/docId/images/imgId.jpg')
 * @returns The public download URL of the uploaded image
 */
export async function uploadImageFromUrl(
  sourceUrl: string,
  storagePath: string
): Promise<string> {
  try {
    // Fetch the image from the source URL
    const response = await fetch(sourceUrl);

    if (!response.ok) {
      throw new Error(`Failed to fetch image: ${response.status} ${response.statusText}`);
    }

    // Check content type
    const contentType = response.headers.get('content-type') || 'image/jpeg';
    if (!contentType.startsWith('image/')) {
      throw new Error(`Invalid content type: ${contentType}`);
    }

    // Get the image data as a buffer
    const arrayBuffer = await response.arrayBuffer();
    const buffer = Buffer.from(arrayBuffer);

    // Check file size
    if (buffer.length > MAX_IMAGE_SIZE) {
      throw new Error(`Image too large: ${(buffer.length / 1024 / 1024).toFixed(2)} MB (max ${MAX_IMAGE_SIZE / 1024 / 1024} MB)`);
    }

    // Get storage bucket
    const storageInstance = getStorageAdmin();
    const bucketName = process.env.NEXT_PUBLIC_FIREBASE_STORAGE_BUCKET || process.env.FIREBASE_STORAGE_BUCKET || `${process.env.FIREBASE_PROJECT_ID}.appspot.com`;
    const bucket = storageInstance.bucket(bucketName);

    // Create a file reference and upload
    const file = bucket.file(storagePath);
    await file.save(buffer, {
      metadata: {
        contentType,
        cacheControl: 'public, max-age=31536000', // Cache for 1 year
      },
    });

    // Make the file public and get the download URL
    await file.makePublic();
    const publicUrl = `https://storage.googleapis.com/${bucketName}/${storagePath}`;

    return publicUrl;
  } catch (error) {
    logError(error, {
      operation: 'firebase.uploadImageFromUrl',
      metadata: { sourceUrl, storagePath },
    });
    throw error;
  }
}

/**
 * Upload a buffer directly to Firebase Storage
 * @param buffer - The file buffer to upload
 * @param storagePath - The path in Firebase Storage
 * @param contentType - The MIME type of the file
 * @returns The public download URL
 */
export async function uploadBufferToStorage(
  buffer: Buffer,
  storagePath: string,
  contentType: string
): Promise<string> {
  try {
    // Check file size
    if (buffer.length > MAX_IMAGE_SIZE) {
      throw new Error(`File too large: ${(buffer.length / 1024 / 1024).toFixed(2)} MB (max ${MAX_IMAGE_SIZE / 1024 / 1024} MB)`);
    }

    const storageInstance = getStorageAdmin();
    const bucketName = process.env.NEXT_PUBLIC_FIREBASE_STORAGE_BUCKET || process.env.FIREBASE_STORAGE_BUCKET || `${process.env.FIREBASE_PROJECT_ID}.appspot.com`;
    const bucket = storageInstance.bucket(bucketName);

    const file = bucket.file(storagePath);
    await file.save(buffer, {
      metadata: {
        contentType,
        cacheControl: 'public, max-age=31536000',
      },
    });

    await file.makePublic();
    const publicUrl = `https://storage.googleapis.com/${bucketName}/${storagePath}`;

    return publicUrl;
  } catch (error) {
    logError(error, {
      operation: 'firebase.uploadBufferToStorage',
      metadata: { storagePath, contentType, size: buffer.length },
    });
    throw error;
  }
}

// Export singleton instance
export const admin = {
  firestore: getFirestoreAdmin,
  storage: getStorageAdmin,
  app: () => app || initializeFirebaseAdmin(),
};

export default admin;
