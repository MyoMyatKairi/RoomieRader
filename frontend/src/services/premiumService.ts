import {
  collection,
  doc,
  getDoc,
  getDocs,
  onSnapshot,
  query,
  serverTimestamp,
  setDoc,
  Timestamp,
  updateDoc,
  where,
  writeBatch,
  type Unsubscribe,
} from 'firebase/firestore';
import { getFunctions, httpsCallable } from 'firebase/functions';
import { db, handleFirestoreError, OperationType } from './firebase.ts';
import { compressImageFile } from '../lib/utils.ts';
import {
  BOOST,
  FUNCTIONS_REGION,
  PREMIUM_PLANS,
  PROFILE_VIEW_COOLDOWN_MINUTES,
  SUPER_REQUEST,
  currentWeekKey,
  PlanLimitError,
  type PaymentMethod,
  type PlanId,
} from '@shared/plans.ts';
import type { ProfileViewer } from '@shared/types.ts';

export interface Subscription {
  plan: PlanId;
  source: 'promptpay' | 'card';
  expiresAt: Date;
  /** When the subscription was last created or extended. */
  updatedAt: Date;
  /** Set while a card subscription will renew by itself. */
  cardRenews: boolean;
}

export interface PaymentRequest {
  id: string;
  userId: string;
  displayName: string;
  plan: PlanId;
  method: PaymentMethod;
  amount: number;
  reference: string;
  status: 'pending' | 'approved' | 'rejected';
  adminNote: string;
  createdAt: Date;
  /** When an admin last approved or rejected it. Same as createdAt while pending. */
  updatedAt: Date;
}

export interface Usage {
  favoriteIds: string[];
  requestMonth: number;
  requestCount: number;
  lastFavoriteId: string;
  lastRequestId: string;
}

const toDate = (value: unknown): Date => (value instanceof Timestamp ? value.toDate() : new Date());

export function isActive(subscription: Subscription | null): boolean {
  return Boolean(subscription && subscription.expiresAt.getTime() > Date.now());
}

export function subscribeSubscription(
  uid: string,
  onUpdate: (subscription: Subscription | null) => void
): Unsubscribe {
  return onSnapshot(
    doc(db, 'subscriptions', uid),
    (snap) => {
      const d = snap.data();
      onUpdate(
        d
          ? {
              plan: d.plan === 'week' ? 'week' : 'month',
              source: d.source === 'card' ? 'card' : 'promptpay',
              expiresAt: toDate(d.expiresAt),
              updatedAt: toDate(d.updatedAt),
              cardRenews: Boolean(d.cardRenews),
            }
          : null
      );
    },
    (error) => {
      console.error('Unable to read subscription:', error.message);
      onUpdate(null);
    }
  );
}

// ==================== USAGE COUNTERS ====================

/** Month number in UTC, e.g. 202612. Matches the calculation in firestore.rules. */
export function currentMonthKey(now = new Date()): number {
  return now.getUTCFullYear() * 100 + now.getUTCMonth() + 1;
}

export async function fetchUsage(uid: string): Promise<Usage> {
  const d = (await getDoc(doc(db, 'usage', uid))).data();
  return {
    favoriteIds: Array.isArray(d?.favoriteIds) ? d.favoriteIds.map(String) : [],
    requestMonth: Number(d?.requestMonth ?? 0),
    requestCount: Number(d?.requestCount ?? 0),
    lastFavoriteId: String(d?.lastFavoriteId ?? ''),
    lastRequestId: String(d?.lastRequestId ?? ''),
  };
}

export function requestsUsedThisMonth(usage: Usage): number {
  return usage.requestMonth === currentMonthKey() ? usage.requestCount : 0;
}

export async function hasActivePremium(uid: string): Promise<boolean> {
  const expiresAt = (await getDoc(doc(db, 'subscriptions', uid))).data()?.expiresAt;
  return expiresAt instanceof Timestamp && expiresAt.toMillis() > Date.now();
}

/** IDs of members whose Premium is still running, for badges and ranking. */
export async function fetchPremiumMemberIds(): Promise<Set<string>> {
  try {
    const snap = await getDocs(
      query(collection(db, 'premium_members'), where('expiresAt', '>', Timestamp.now()))
    );
    return new Set(snap.docs.map((d) => d.id));
  } catch (error) {
    console.error('Unable to read Premium members:', error);
    return new Set();
  }
}

// ==================== SUPER REQUESTS ====================

export interface SuperUsage {
  weekKey: number;
  count: number;
}

export async function fetchSuperUsage(uid: string): Promise<SuperUsage> {
  const d = (await getDoc(doc(db, 'super_usage', uid))).data();
  return { weekKey: Number(d?.weekKey ?? 0), count: Number(d?.count ?? 0) };
}

/** Super requests used in the current week. */
export function superUsedThisWeek(usage: SuperUsage): number {
  return usage.weekKey === currentWeekKey() ? usage.count : 0;
}

export async function fetchSuperRemaining(uid: string): Promise<number> {
  return Math.max(0, SUPER_REQUEST.perWeek - superUsedThisWeek(await fetchSuperUsage(uid)));
}

// ==================== PROFILE VIEWS ====================

/** Whether another member's Premium is running, from the public member list. */
export async function isPublicPremiumMember(uid: string): Promise<boolean> {
  const expiresAt = (await getDoc(doc(db, 'premium_members', uid))).data()?.expiresAt;
  return expiresAt instanceof Timestamp && expiresAt.toMillis() > Date.now();
}

/** Records that `viewerId` opened a profile. Silent: a failed log must never break the page. */
export async function logProfileView(
  viewerId: string,
  viewerName: string,
  profileId: string
): Promise<void> {
  if (viewerId === profileId) return;
  try {
    const ref = doc(db, 'profile_views', `${viewerId}_${profileId}`);
    const existing = (await getDoc(ref)).data();
    const name = viewerName.trim().slice(0, 60) || 'A RoomieRader member';
    const last = existing?.lastViewedAt instanceof Timestamp ? existing.lastViewedAt.toMillis() : 0;
    if (existing && Date.now() - last < (PROFILE_VIEW_COOLDOWN_MINUTES + 1) * 60_000) return;

    const viewCount = Number(existing?.viewCount ?? 0) + 1;
    const batch = writeBatch(db);
    if (existing) {
      batch.update(ref, { viewerName: name, viewCount, lastViewedAt: serverTimestamp() });
    } else {
      batch.set(ref, {
        viewerId,
        profileId,
        viewerName: name,
        viewCount,
        firstViewedAt: serverTimestamp(),
        lastViewedAt: serverTimestamp(),
      });
    }
    // Only Premium members can see who viewed them, so only they get the bell notification.
    if (await isPublicPremiumMember(profileId)) {
      batch.set(doc(db, 'notifications', `pv_${viewerId}_${profileId}_${viewCount}`), {
        userId: profileId,
        actorId: viewerId,
        type: 'profile_view',
        title: 'New profile view',
        body: `${name} viewed your profile.`,
        linkPath: '/dashboard',
        isRead: false,
        createdAt: serverTimestamp(),
      });
    }
    await batch.commit();
  } catch (error) {
    console.warn('Unable to record profile view:', error);
  }
}

function toViewer(d: Record<string, unknown>): ProfileViewer {
  return {
    viewerId: String(d.viewerId),
    viewerName: String(d.viewerName || 'A RoomieRader member'),
    viewCount: Number(d.viewCount ?? 1),
    lastViewedAt: toDate(d.lastViewedAt).toISOString(),
  };
}

const newestViewFirst = (a: ProfileViewer, b: ProfileViewer) =>
  b.lastViewedAt.localeCompare(a.lastViewedAt);

/** Premium: live list of members who viewed `uid`'s profile, newest first. */
export function subscribeProfileViewers(
  uid: string,
  onUpdate: (viewers: ProfileViewer[]) => void,
  onError: (error: Error) => void
): Unsubscribe {
  return onSnapshot(
    query(collection(db, 'profile_views'), where('profileId', '==', uid)),
    (snap) => onUpdate(snap.docs.map((d) => toViewer(d.data())).sort(newestViewFirst).slice(0, 50)),
    onError
  );
}

/** Premium: members who viewed `uid`'s profile, newest first. */
export async function fetchProfileViewers(uid: string): Promise<ProfileViewer[]> {
  try {
    const snap = await getDocs(query(collection(db, 'profile_views'), where('profileId', '==', uid)));
    return snap.docs.map((d) => toViewer(d.data())).sort(newestViewFirst).slice(0, 50);
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, 'profile_views');
  }
}

// ==================== PROFILE BOOST ====================

export interface BoostState {
  /** Boost is running right now. */
  active: boolean;
  boostedUntil: Date | null;
  /** When the next boost may start. Null if one can start now. */
  nextBoostAt: Date | null;
}

const HOUR = 3_600_000;

export async function fetchBoostState(uid: string): Promise<BoostState> {
  try {
    const d = (await getDoc(doc(db, 'boosts', uid))).data();
    if (!d) return { active: false, boostedUntil: null, nextBoostAt: null };
    const boostedUntil = toDate(d.boostedUntil);
    const nextBoostAt = new Date(toDate(d.lastBoostAt).getTime() + BOOST.cooldownDays * 24 * HOUR);
    return {
      active: boostedUntil.getTime() > Date.now(),
      boostedUntil,
      nextBoostAt: nextBoostAt.getTime() > Date.now() ? nextBoostAt : null,
    };
  } catch (err) {
    handleFirestoreError(err, OperationType.GET, `boosts/${uid}`);
  }
}

/** Premium: puts the profile at the top of Discover for 24 hours. One per 7 days. */
export async function startBoost(uid: string): Promise<void> {
  const state = await fetchBoostState(uid);
  if (state.nextBoostAt) {
    throw new PlanLimitError(
      `You can boost again on ${state.nextBoostAt.toLocaleDateString(undefined, { month: 'short', day: 'numeric' })}.`
    );
  }
  try {
    await setDoc(doc(db, 'boosts', uid), {
      userId: uid,
      lastBoostAt: serverTimestamp(),
      boostedUntil: Timestamp.fromMillis(Date.now() + BOOST.hours * HOUR),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `boosts/${uid}`);
  }
}

/** IDs of members whose boost is still running. */
export async function fetchBoostedMemberIds(): Promise<Set<string>> {
  try {
    const snap = await getDocs(
      query(collection(db, 'boosts'), where('boostedUntil', '>', Timestamp.now()))
    );
    return new Set(snap.docs.map((d) => d.id));
  } catch (error) {
    console.error('Unable to read boosts:', error);
    return new Set();
  }
}

// ==================== MANUAL PROMPTPAY ====================

function toPaymentRequest(id: string, d: Record<string, unknown>): PaymentRequest {
  return {
    id,
    userId: String(d.userId),
    displayName: String(d.displayName || 'Member'),
    plan: d.plan === 'week' ? 'week' : 'month',
    method: d.method === 'bank' ? 'bank' : 'qr',
    amount: Number(d.amount),
    reference: String(d.reference || ''),
    status: d.status === 'approved' || d.status === 'rejected' ? d.status : 'pending',
    adminNote: String(d.adminNote || ''),
    createdAt: toDate(d.createdAt),
    updatedAt: toDate(d.updatedAt ?? d.createdAt),
  };
}

const newestFirst = (a: PaymentRequest, b: PaymentRequest) =>
  b.createdAt.getTime() - a.createdAt.getTime();

export async function fetchMyPaymentRequests(uid: string): Promise<PaymentRequest[]> {
  try {
    const snap = await getDocs(query(collection(db, 'payment_requests'), where('userId', '==', uid)));
    return snap.docs.map((d) => toPaymentRequest(d.id, d.data())).sort(newestFirst);
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, 'payment_requests');
  }
}

/** Largest slip image stored, in characters. Matches the limit in firestore.rules. */
const MAX_SLIP_LENGTH = 700_000;

/** Shrinks a slip photo to fit in the database while keeping its text readable. */
export async function prepareSlipImage(file: File): Promise<string> {
  for (const [width, quality] of [[1000, 0.8], [800, 0.7], [600, 0.6]]) {
    const image = await compressImageFile(file, width, quality);
    if (image.length <= MAX_SLIP_LENGTH) return image;
  }
  throw new Error('That image is too large. Please upload a screenshot of the slip.');
}

/** The uploaded slip for a payment, or null if there is none. */
export async function fetchPaymentSlip(requestId: string): Promise<string | null> {
  try {
    const image = (await getDoc(doc(db, 'payment_slips', requestId))).data()?.image;
    return typeof image === 'string' ? image : null;
  } catch (err) {
    handleFirestoreError(err, OperationType.GET, `payment_slips/${requestId}`);
  }
}

/** Admin: live number of payments waiting for approval. */
export function subscribePendingPaymentCount(onCount: (count: number) => void): Unsubscribe {
  return onSnapshot(
    query(collection(db, 'payment_requests'), where('status', '==', 'pending')),
    (snap) => onCount(snap.size),
    (error) => console.error('Unable to count pending payments:', error.message)
  );
}

export async function submitPaymentRequest(params: {
  userId: string;
  displayName: string;
  plan: PlanId;
  method: PaymentMethod;
  reference: string;
  slipImage: string;
}): Promise<void> {
  const reference = params.reference.trim().slice(0, 60);
  if (reference.length < 4) {
    throw new Error('Enter the transaction reference from your transfer slip.');
  }
  if (!params.slipImage) {
    throw new Error('Upload a picture of your transfer slip.');
  }
  try {
    const requestRef = doc(collection(db, 'payment_requests'));
    const batch = writeBatch(db);
    batch.set(requestRef, {
      userId: params.userId,
      displayName: params.displayName.slice(0, 60) || 'Member',
      plan: params.plan,
      method: params.method,
      amount: PREMIUM_PLANS[params.plan].priceThb,
      reference,
      status: 'pending',
      adminNote: '',
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    // One open payment per member; the rules only let this lock move on once the last one is decided.
    batch.set(doc(db, 'payment_locks', params.userId), {
      userId: params.userId,
      requestId: requestRef.id,
    });
    // Kept apart from the request so payment lists don't download every image.
    batch.set(doc(db, 'payment_slips', requestRef.id), {
      userId: params.userId,
      image: params.slipImage,
      createdAt: serverTimestamp(),
    });
    await batch.commit();
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, 'payment_requests');
  }
}

export async function fetchAllPaymentRequests(): Promise<PaymentRequest[]> {
  try {
    const snap = await getDocs(collection(db, 'payment_requests'));
    return snap.docs.map((d) => toPaymentRequest(d.id, d.data())).sort(newestFirst);
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, 'payment_requests');
  }
}

/** Admin: approve a transfer and add the plan's days after any time already paid for. */
export async function approvePaymentRequest(request: PaymentRequest): Promise<Date> {
  try {
    const current = (await getDoc(doc(db, 'subscriptions', request.userId))).data();
    const manualUntil =
      current?.manualExpiresAt instanceof Timestamp ? current.manualExpiresAt.toMillis() : 0;
    const cardUntil =
      current?.cardExpiresAt instanceof Timestamp ? current.cardExpiresAt.toMillis() : 0;

    const days = PREMIUM_PLANS[request.plan].days;
    const newManualUntil = Math.max(Date.now(), manualUntil) + days * 86_400_000;
    const expiresAt = Timestamp.fromMillis(Math.max(newManualUntil, cardUntil));

    const batch = writeBatch(db);
    batch.update(doc(db, 'payment_requests', request.id), {
      status: 'approved',
      updatedAt: serverTimestamp(),
    });
    batch.set(
      doc(db, 'subscriptions', request.userId),
      {
        userId: request.userId,
        plan: request.plan,
        source: 'promptpay',
        manualExpiresAt: Timestamp.fromMillis(newManualUntil),
        expiresAt,
        updatedAt: serverTimestamp(),
      },
      { merge: true }
    );
    batch.set(doc(db, 'premium_members', request.userId), { userId: request.userId, expiresAt });
    await batch.commit();
    return expiresAt.toDate();
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `payment_requests/${request.id}`);
  }
}

/** Admin: every member with a subscription record, keyed by user id. */
export async function fetchAllSubscriptions(): Promise<Map<string, Subscription>> {
  try {
    const snap = await getDocs(collection(db, 'subscriptions'));
    const map = new Map<string, Subscription>();
    snap.forEach((s) => {
      const d = s.data();
      map.set(s.id, {
        plan: d.plan === 'week' ? 'week' : 'month',
        source: d.source === 'card' ? 'card' : 'promptpay',
        expiresAt: toDate(d.expiresAt),
        updatedAt: toDate(d.updatedAt),
        cardRenews: Boolean(d.cardRenews),
      });
    });
    return map;
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, 'subscriptions');
  }
}

/** Admin: give a member Premium without a payment, or extend it. Returns the new end date. */
export async function grantPremium(userId: string, plan: PlanId): Promise<Date> {
  try {
    const current = (await getDoc(doc(db, 'subscriptions', userId))).data();
    const currentEnd = current?.expiresAt instanceof Timestamp ? current.expiresAt.toMillis() : 0;
    const manualUntil = Math.max(Date.now(), currentEnd) + PREMIUM_PLANS[plan].days * 86_400_000;
    const expiresAt = Timestamp.fromMillis(manualUntil);
    const batch = writeBatch(db);
    batch.set(
      doc(db, 'subscriptions', userId),
      { userId, plan, source: 'promptpay', manualExpiresAt: expiresAt, expiresAt, updatedAt: serverTimestamp() },
      { merge: true }
    );
    batch.set(doc(db, 'premium_members', userId), { userId, expiresAt });
    await batch.commit();
    return expiresAt.toDate();
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `subscriptions/${userId}`);
  }
}

/** Admin: end a member's Premium now, moving them back to the Free plan. */
export async function revokePremium(userId: string): Promise<void> {
  try {
    const now = Timestamp.now();
    const batch = writeBatch(db);
    batch.set(
      doc(db, 'subscriptions', userId),
      { manualExpiresAt: now, cardExpiresAt: now, expiresAt: now, cardRenews: false, updatedAt: serverTimestamp() },
      { merge: true }
    );
    batch.set(doc(db, 'premium_members', userId), { userId, expiresAt: now });
    await batch.commit();
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `subscriptions/${userId}`);
  }
}

export async function rejectPaymentRequest(requestId: string, adminNote: string): Promise<void> {
  try {
    await updateDoc(doc(db, 'payment_requests', requestId), {
      status: 'rejected',
      adminNote: adminNote.trim().slice(0, 200),
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `payment_requests/${requestId}`);
  }
}

// ==================== CARD SUBSCRIPTION (STRIPE) ====================

async function callForUrl(name: string, data: Record<string, unknown>): Promise<string> {
  const callable = httpsCallable<Record<string, unknown>, { url: string }>(
    getFunctions(db.app, FUNCTIONS_REGION),
    name
  );
  const result = await callable({ ...data, origin: window.location.origin });
  return result.data.url;
}

export const startCardCheckout = (plan: PlanId) => callForUrl('createCheckoutSession', { plan });
export const openCardPortal = () => callForUrl('createPortalSession', {});
