import {
  RecaptchaVerifier,
  linkWithPhoneNumber,
  type ConfirmationResult,
} from 'firebase/auth';
import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  serverTimestamp,
  setDoc,
} from 'firebase/firestore';
import { auth, db, handleFirestoreError, OperationType } from './firebase.ts';

/** Turns a Thai local number (081 234 5678) or an international one into +66812345678. */
export function toE164(input: string): string | null {
  const raw = input.trim().replace(/[\s\-().]/g, '');
  if (/^\+[1-9]\d{7,14}$/.test(raw)) return raw;
  if (/^0\d{8,9}$/.test(raw)) return `+66${raw.slice(1)}`;
  return null;
}

function friendlyAuthError(err: unknown): string {
  const code = typeof err === 'object' && err && 'code' in err ? String((err as { code: unknown }).code) : '';
  const detail = err instanceof Error ? err.message : '';
  // Firebase uses the same code when the country is blocked by the SMS region policy.
  if (code === 'auth/operation-not-allowed' && /region/i.test(detail)) {
    return 'SMS to this country is not allowed yet. The app owner must allow it under Authentication > Settings > SMS region policy.';
  }
  switch (code) {
    case 'auth/invalid-phone-number':
      return 'That phone number does not look right.';
    case 'auth/too-many-requests':
      return 'Too many attempts. Please wait a few minutes and try again.';
    case 'auth/invalid-verification-code':
      return 'That code is not correct.';
    case 'auth/code-expired':
      return 'That code has expired. Request a new one.';
    case 'auth/credential-already-in-use':
    case 'auth/account-exists-with-different-credential':
      return 'This phone number is already verified on another account.';
    case 'auth/provider-already-linked':
      return 'A phone number is already linked to this account.';
    case 'auth/operation-not-allowed':
      return 'Phone verification is not turned on for this app yet.';
    case 'auth/quota-exceeded':
      return 'The SMS limit was reached. Please try again later.';
    case 'auth/captcha-check-failed':
    case 'auth/missing-recaptcha-token':
      return 'Security check failed. Please refresh and try again.';
    default:
      return 'Unable to verify the phone number. Please try again.';
  }
}

let recaptcha: RecaptchaVerifier | null = null;

function clearRecaptcha() {
  try {
    recaptcha?.clear();
  } catch {
    // The widget may already be gone.
  }
  recaptcha = null;
}

/** Sends an SMS code to link `phone` to the signed-in account. */
export async function sendPhoneCode(phone: string, recaptchaContainerId: string): Promise<ConfirmationResult> {
  const user = auth.currentUser;
  if (!user) throw new Error('Please sign in again.');
  const e164 = toE164(phone);
  if (!e164) throw new Error('Enter a Thai mobile number like 081 234 5678, or +country code.');
  clearRecaptcha();
  recaptcha = new RecaptchaVerifier(auth, recaptchaContainerId, { size: 'invisible' });
  try {
    return await linkWithPhoneNumber(user, e164, recaptcha);
  } catch (err) {
    clearRecaptcha();
    console.error('Phone code request failed:', err);
    throw new Error(friendlyAuthError(err));
  }
}

/** Confirms the SMS code, then records the public badge (no phone number is stored). */
export async function confirmPhoneCode(confirmation: ConfirmationResult, code: string, uid: string): Promise<void> {
  try {
    await confirmation.confirm(code.trim());
  } catch (err) {
    console.error('Phone code confirmation failed:', err);
    throw new Error(friendlyAuthError(err));
  } finally {
    clearRecaptcha();
  }
  try {
    // The badge rule checks the phone number in the sign-in token, so refresh it first.
    await auth.currentUser?.getIdToken(true);
    await setDoc(doc(db, 'verified_members', uid), { userId: uid, verifiedAt: serverTimestamp() });
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, `verified_members/${uid}`);
  }
}

export async function fetchIsVerified(uid: string): Promise<boolean> {
  try {
    return (await getDoc(doc(db, 'verified_members', uid))).exists();
  } catch (err) {
    handleFirestoreError(err, OperationType.GET, `verified_members/${uid}`);
  }
}

/** Everyone with a badge, for ranking labels and filters. Empty on failure. */
export async function fetchVerifiedMemberIds(): Promise<Set<string>> {
  try {
    const snap = await getDocs(collection(db, 'verified_members'));
    return new Set(snap.docs.map((d) => d.id));
  } catch (error) {
    console.error('Unable to read verified members:', error);
    return new Set();
  }
}

export async function removeVerifiedBadge(uid: string): Promise<void> {
  try {
    await deleteDoc(doc(db, 'verified_members', uid));
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, `verified_members/${uid}`);
  }
}
