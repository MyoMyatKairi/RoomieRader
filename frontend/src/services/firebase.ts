import { initializeApp } from 'firebase/app';
import { getAuth, GoogleAuthProvider } from 'firebase/auth';
import { doc, getDocFromServer, getFirestore } from 'firebase/firestore';
import firebaseConfig from '../config/firebase-applet-config.json';

const app = initializeApp(firebaseConfig);
export const db = getFirestore(app, firebaseConfig.firestoreDatabaseId);
export const auth = getAuth(app);
export const googleProvider = new GoogleAuthProvider();

export const BOOTSTRAPPED_ADMIN_EMAIL = 'kairi31myomyat@gmail.com';

export enum OperationType {
  CREATE = 'create',
  UPDATE = 'update',
  DELETE = 'delete',
  LIST = 'list',
  GET = 'get',
  WRITE = 'write',
}

/** Logs a failed database call and throws a message that is safe to show on screen. */
export function handleFirestoreError(
  error: unknown,
  operationType: OperationType,
  path: string | null
): never {
  const detail = error instanceof Error ? error.message : String(error);
  // Never add the user's email, ID or sign-in details here.
  console.error(`Firestore ${operationType} failed on ${path}: ${detail}`);

  if (detail.includes('Quota exceeded')) {
    throw new Error('The daily database quota was exceeded. Please try again tomorrow.');
  }
  if (detail.includes('insufficient permissions')) {
    throw new Error('You don’t have permission to do that.');
  }
  throw new Error('Something went wrong. Please try again.');
}

async function testConnection() {
  try {
    await getDocFromServer(doc(db, 'test', 'connection'));
  } catch (error) {
    if (error instanceof Error && error.message.includes('the client is offline')) {
      console.error('Please check your Firebase configuration.');
    }
  }
}

void testConnection();
