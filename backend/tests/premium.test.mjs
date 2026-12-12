// Premium plans, usage limits and manual payments. Not covered by the original security spec.
import { after, before, beforeEach, describe, it } from 'node:test';
import { assertFails, assertSucceeds } from '@firebase/rules-unit-testing';
import {
  Timestamp, collection, doc, getDoc, getDocs, query, where, setDoc, updateDoc, deleteDoc, writeBatch, serverTimestamp,
} from 'firebase/firestore';
import { ADMIN, as, createEnv, future, monthKey, past, privateUser, profile, seed } from './helpers.mjs';

let env;
before(async () => { env = await createEnv('rules-premium'); });
after(async () => { await env.cleanup(); });

const now = () => serverTimestamp();
const adminDb = () => as(env, ADMIN.uid, { email: ADMIN.email });

beforeEach(async () => {
  await env.clearFirestore();
  await seed(env, [
    [`admins/${ADMIN.uid}`, { uid: ADMIN.uid, email: ADMIN.email, grantedAt: new Date() }],
    ['users/userA', privateUser('userA')],
    ['profiles/userA', profile('userA')],
    ...['t1', 't2', 't3', 't4', 't5', 't6'].map((t) => [`profiles/${t}`, profile(t)]),
  ]);
});

describe('subscriptions and premium_members', () => {
  it('member cannot grant themselves premium', async () => {
    const a = as(env, 'userA');
    await assertFails(setDoc(doc(a, 'subscriptions/userA'), { expiresAt: future() }));
    await assertFails(setDoc(doc(a, 'premium_members/userA'), { userId: 'userA', expiresAt: future() }));
  });
  it('member can read own subscription but not others', async () => {
    await seed(env, [['subscriptions/userA', { expiresAt: future() }], ['subscriptions/t1', { expiresAt: future() }]]);
    const a = as(env, 'userA');
    await assertSucceeds(getDoc(doc(a, 'subscriptions/userA')));
    await assertFails(getDoc(doc(a, 'subscriptions/t1')));
  });
  it('admin can grant premium', async () => {
    const db = adminDb();
    await assertSucceeds(setDoc(doc(db, 'subscriptions/userA'), { expiresAt: future() }));
    await assertSucceeds(setDoc(doc(db, 'premium_members/userA'), { userId: 'userA', expiresAt: future() }));
  });
});

describe('payment requests', () => {
  const payment = (over = {}) => ({
    userId: 'userA', displayName: 'User A', plan: 'week', method: 'qr', amount: 59, reference: 'REF1234',
    status: 'pending', adminNote: '', createdAt: now(), updatedAt: now(), ...over,
  });
  const slip = (over = {}) => ({ userId: 'userA', image: 'data:image/jpeg;base64,AAAA', createdAt: now(), ...over });

  async function submit(db, paymentData, slipData = slip()) {
    const batch = writeBatch(db);
    batch.set(doc(db, 'payment_requests/pay1'), paymentData);
    batch.set(doc(db, 'payment_slips/pay1'), slipData);
    batch.set(doc(db, 'payment_locks/userA'), { userId: 'userA', requestId: 'pay1' });
    return batch.commit();
  }

  it('a second payment is refused while the first is still pending', async () => {
    await assertSucceeds(submit(as(env, 'userA'), payment()));
    const db = as(env, 'userA');
    const batch = writeBatch(db);
    batch.set(doc(db, 'payment_requests/pay2'), payment());
    batch.set(doc(db, 'payment_slips/pay2'), slip());
    batch.set(doc(db, 'payment_locks/userA'), { userId: 'userA', requestId: 'pay2' });
    await assertFails(batch.commit());
  });

  it('a new payment is allowed once the previous one was decided', async () => {
    await assertSucceeds(submit(as(env, 'userA'), payment()));
    await seed(env, [['payment_requests/pay1', payment({ status: 'rejected', createdAt: now(), updatedAt: now() })]]);
    const db = as(env, 'userA');
    const batch = writeBatch(db);
    batch.set(doc(db, 'payment_requests/pay2'), payment());
    batch.set(doc(db, 'payment_slips/pay2'), slip());
    batch.set(doc(db, 'payment_locks/userA'), { userId: 'userA', requestId: 'pay2' });
    await assertSucceeds(batch.commit());
  });

  it('a payment without a lock is refused', async () => {
    const db = as(env, 'userA');
    const batch = writeBatch(db);
    batch.set(doc(db, 'payment_requests/pay1'), payment());
    batch.set(doc(db, 'payment_slips/pay1'), slip());
    await assertFails(batch.commit());
  });

  it('valid request with slip is accepted (positive control)', async () => {
    await assertSucceeds(submit(as(env, 'userA'), payment()));
  });
  it('wrong price is denied', async () => {
    await assertFails(submit(as(env, 'userA'), payment({ amount: 1 })));
    await assertFails(submit(as(env, 'userA'), payment({ plan: 'month', amount: 59 })));
  });
  it('request must carry a slip', async () => {
    await assertFails(setDoc(doc(as(env, 'userA'), 'payment_requests/pay1'), payment()));
  });
  it('cannot submit as already approved or for another user', async () => {
    await assertFails(submit(as(env, 'userA'), payment({ status: 'approved' })));
    await assertFails(submit(as(env, 'userA'), payment({ userId: 'userB' }), slip({ userId: 'userB' })));
  });
  it('slip must be a jpeg data URL', async () => {
    await assertFails(submit(as(env, 'userA'), payment(), slip({ image: 'https://evil.example/x.jpg' })));
    await assertFails(submit(as(env, 'userA'), payment(), slip({ image: 'data:text/html;base64,AAAA' })));
  });
  it('bank transfer is accepted, unknown method is denied', async () => {
    await assertSucceeds(submit(as(env, 'userA'), payment({ method: 'bank' })));
    await assertFails(submit(as(env, 'userA'), payment({ method: 'cash' })));
  });
  it('member cannot approve their own payment', async () => {
    await seed(env, [['payment_requests/pay1', payment({ createdAt: new Date(), updatedAt: new Date() })]]);
    await assertFails(updateDoc(doc(as(env, 'userA'), 'payment_requests/pay1'), { status: 'approved', updatedAt: now() }));
  });
  it('admin can approve a pending payment once', async () => {
    await seed(env, [['payment_requests/pay1', payment({ createdAt: new Date(), updatedAt: new Date() })]]);
    const db = adminDb();
    await assertSucceeds(updateDoc(doc(db, 'payment_requests/pay1'), { status: 'approved', updatedAt: now() }));
    await assertFails(updateDoc(doc(db, 'payment_requests/pay1'), { status: 'rejected', updatedAt: now() }));
  });
  it('other members cannot read someone else\'s payment or slip', async () => {
    await seed(env, [
      ['payment_requests/pay1', payment({ createdAt: new Date(), updatedAt: new Date() })],
      ['payment_slips/pay1', slip({ createdAt: new Date() })],
    ]);
    const b = as(env, 'userB');
    await assertFails(getDoc(doc(b, 'payment_requests/pay1')));
    await assertFails(getDoc(doc(b, 'payment_slips/pay1')));
    await assertSucceeds(getDoc(doc(as(env, 'userA'), 'payment_slips/pay1')));
    await assertSucceeds(getDoc(doc(adminDb(), 'payment_slips/pay1')));
  });
  it('owner cannot delete a payment or slip', async () => {
    await seed(env, [
      ['payment_requests/pay1', payment({ createdAt: new Date(), updatedAt: new Date() })],
      ['payment_slips/pay1', slip({ createdAt: new Date() })],
    ]);
    const a = as(env, 'userA');
    await assertFails(deleteDoc(doc(a, 'payment_requests/pay1')));
    await assertFails(deleteDoc(doc(a, 'payment_slips/pay1')));
  });
});

describe('usage limits (free = 5 favorites)', () => {
  const usage = (favoriteIds, last = '') => ({
    favoriteIds, requestMonth: 0, requestCount: 0, lastFavoriteId: last, lastRequestId: '',
  });

  function addFavorite(db, before, target) {
    const batch = writeBatch(db);
    batch.set(doc(db, `favorites/userA_${target}`), { userId: 'userA', targetUserId: target, createdAt: now() });
    batch.set(doc(db, 'usage/userA'), usage([...before, target], target));
    return batch.commit();
  }

  it('free member can save up to 5 favorites', async () => {
    await seed(env, [['usage/userA', usage(['t1', 't2', 't3', 't4'])]]);
    await assertSucceeds(addFavorite(as(env, 'userA'), ['t1', 't2', 't3', 't4'], 't5'));
  });
  it('free member cannot save a 6th favorite', async () => {
    await seed(env, [['usage/userA', usage(['t1', 't2', 't3', 't4', 't5'])]]);
    await assertFails(addFavorite(as(env, 'userA'), ['t1', 't2', 't3', 't4', 't5'], 't6'));
  });
  it('premium member can save a 6th favorite', async () => {
    await seed(env, [
      ['usage/userA', usage(['t1', 't2', 't3', 't4', 't5'])],
      ['subscriptions/userA', { expiresAt: future() }],
    ]);
    await assertSucceeds(addFavorite(as(env, 'userA'), ['t1', 't2', 't3', 't4', 't5'], 't6'));
  });
  it('expired premium does not lift the limit', async () => {
    await seed(env, [
      ['usage/userA', usage(['t1', 't2', 't3', 't4', 't5'])],
      ['subscriptions/userA', { expiresAt: past() }],
    ]);
    await assertFails(addFavorite(as(env, 'userA'), ['t1', 't2', 't3', 't4', 't5'], 't6'));
  });
  it('counters cannot be rewritten or deleted to reset limits', async () => {
    await seed(env, [
      ['usage/userA', { favoriteIds: ['t1'], requestMonth: monthKey(), requestCount: 5, lastFavoriteId: 't1', lastRequestId: 'r5' }],
      ['favorites/userA_t1', { userId: 'userA', targetUserId: 't1', createdAt: new Date() }],
    ]);
    const a = as(env, 'userA');
    await assertFails(updateDoc(doc(a, 'usage/userA'), { requestCount: 0 }));
    await assertFails(updateDoc(doc(a, 'usage/userA'), { favoriteIds: [] }));
    await assertFails(deleteDoc(doc(a, 'usage/userA')));
  });
  it('cannot read another member\'s usage', async () => {
    await seed(env, [['usage/userA', usage([])]]);
    await assertFails(getDoc(doc(as(env, 'userB'), 'usage/userA')));
  });
});

describe('profile views (Premium)', () => {
  const view = (over = {}) => ({
    viewerId: 'userA', profileId: 't1', viewerName: 'User A', viewCount: 1,
    firstViewedAt: now(), lastViewedAt: now(), ...over,
  });
  const hoursAgo = (h) => new Date(Date.now() - h * 3600 * 1000);

  it('member can log a view of another profile (positive control)', async () => {
    await assertSucceeds(setDoc(doc(as(env, 'userA'), 'profile_views/userA_t1'), view()));
  });
  it('cannot log as someone else, on yourself, or with a wrong id', async () => {
    const a = as(env, 'userA');
    await assertFails(setDoc(doc(a, 'profile_views/t2_t1'), view({ viewerId: 't2' })));
    await assertFails(setDoc(doc(a, 'profile_views/userA_userA'), view({ profileId: 'userA' })));
    await assertFails(setDoc(doc(a, 'profile_views/userA_t2'), view()));
  });
  it('cannot fake the count or the time', async () => {
    const a = as(env, 'userA');
    await assertFails(setDoc(doc(a, 'profile_views/userA_t1'), view({ viewCount: 50 })));
    await assertFails(setDoc(doc(a, 'profile_views/userA_t1'), view({ lastViewedAt: past() })));
  });
  it('a blocked viewer cannot log a view', async () => {
    await seed(env, [['blocks/t1_userA', { blockerId: 't1', blockedUserId: 'userA', createdAt: new Date() }]]);
    await assertFails(setDoc(doc(as(env, 'userA'), 'profile_views/userA_t1'), view()));
  });
  it('same viewer is counted again only after an hour', async () => {
    await seed(env, [['profile_views/userA_t1', view({ firstViewedAt: hoursAgo(5), lastViewedAt: hoursAgo(0.1) })]]);
    const a = as(env, 'userA');
    await assertFails(updateDoc(doc(a, 'profile_views/userA_t1'), { viewCount: 2, lastViewedAt: now() }));
    await seed(env, [['profile_views/userA_t1', view({ firstViewedAt: hoursAgo(5), lastViewedAt: hoursAgo(2) })]]);
    await assertSucceeds(updateDoc(doc(a, 'profile_views/userA_t1'), { viewCount: 2, lastViewedAt: now() }));
    await assertFails(updateDoc(doc(a, 'profile_views/userA_t1'), { viewCount: 9, lastViewedAt: now() }));
  });
  it('only a Premium member can read who viewed them', async () => {
    await seed(env, [['profile_views/t1_userA', view({ viewerId: 't1', profileId: 'userA', viewerName: 'T1', firstViewedAt: new Date(), lastViewedAt: new Date() })]]);
    const q = (db) => getDocs(query(collection(db, 'profile_views'), where('profileId', '==', 'userA')));
    await assertFails(q(as(env, 'userA')));
    await seed(env, [['subscriptions/userA', { expiresAt: future() }]]);
    await assertSucceeds(q(as(env, 'userA')));
  });
  it('other members cannot read someone else\'s viewers', async () => {
    await seed(env, [['subscriptions/t2', { expiresAt: future() }]]);
    await assertFails(getDocs(query(collection(as(env, 't2'), 'profile_views'), where('profileId', '==', 'userA'))));
  });
  it('viewer cannot delete a view to reset the hourly limit', async () => {
    await seed(env, [['profile_views/userA_t1', view({ firstViewedAt: new Date(), lastViewedAt: new Date() })]]);
    await assertFails(deleteDoc(doc(as(env, 'userA'), 'profile_views/userA_t1')));
  });
});

describe('profile view notification (Premium)', () => {
  const viewDoc = () => ({
    viewerId: 'userA', profileId: 't1', viewerName: 'User A', viewCount: 1,
    firstViewedAt: now(), lastViewedAt: now(),
  });
  const notice = (over = {}) => ({
    userId: 't1', actorId: 'userA', type: 'profile_view', title: 'New profile view',
    body: 'User A viewed your profile.', linkPath: '/dashboard', isRead: false, createdAt: now(), ...over,
  });
  async function viewWithNotice(db, noticeData = notice(), id = 'pv_userA_t1_1') {
    const batch = writeBatch(db);
    batch.set(doc(db, 'profile_views/userA_t1'), viewDoc());
    batch.set(doc(db, `notifications/${id}`), noticeData);
    return batch.commit();
  }

  it('view and notification together succeed for a Premium recipient (positive control)', async () => {
    await seed(env, [['subscriptions/t1', { expiresAt: future() }]]);
    await assertSucceeds(viewWithNotice(as(env, 'userA')));
  });
  it('free recipient gets no notification', async () => {
    await assertFails(viewWithNotice(as(env, 'userA')));
  });
  it('notification without a view record in the same batch is denied', async () => {
    await seed(env, [['subscriptions/t1', { expiresAt: future() }]]);
    await assertFails(setDoc(doc(as(env, 'userA'), 'notifications/pv_userA_t1_1'), notice()));
  });
  it('cannot forge the name, the id or the destination', async () => {
    await seed(env, [['subscriptions/t1', { expiresAt: future() }]]);
    const a = as(env, 'userA');
    await assertFails(viewWithNotice(a, notice({ body: 'Your bank is calling.' })));
    await assertFails(viewWithNotice(a, notice({ linkPath: '/premium' })));
    await assertFails(viewWithNotice(a, notice(), 'pv_userA_t1_99'));
  });
});

describe('profile boost (Premium)', () => {
  const boost = (over = {}) => ({
    userId: 'userA', lastBoostAt: now(),
    boostedUntil: Timestamp.fromMillis(Date.now() + 24 * 3600 * 1000), ...over,
  });
  it('free member cannot boost', async () => {
    await assertFails(setDoc(doc(as(env, 'userA'), 'boosts/userA'), boost()));
  });
  it('Premium member cannot pick their own boost length', async () => {
    await seed(env, [['subscriptions/userA', { expiresAt: future() }]]);
    const a = as(env, 'userA');
    await assertFails(setDoc(doc(a, 'boosts/userA'), boost({ boostedUntil: Timestamp.fromMillis(Date.now() + 30 * 24 * 3600 * 1000) })));
    await assertFails(setDoc(doc(a, 'boosts/userA'), boost({ lastBoostAt: past() })));
  });
  it('Premium member can boost for 24 hours (positive control)', async () => {
    await seed(env, [['subscriptions/userA', { expiresAt: future() }]]);
    await assertSucceeds(setDoc(doc(as(env, 'userA'), 'boosts/userA'), boost()));
  });
  it('a second boost within 7 days is denied, after 7 days it is allowed', async () => {
    await seed(env, [['subscriptions/userA', { expiresAt: future() }]]);
    const day = 24 * 3600 * 1000;
    await seed(env, [['boosts/userA', { userId: 'userA', lastBoostAt: new Date(Date.now() - 2 * day), boostedUntil: new Date(Date.now() - day) }]]);
    await assertFails(setDoc(doc(as(env, 'userA'), 'boosts/userA'), boost()));
    await seed(env, [['boosts/userA', { userId: 'userA', lastBoostAt: new Date(Date.now() - 8 * day), boostedUntil: new Date(Date.now() - 7 * day) }]]);
    await assertSucceeds(setDoc(doc(as(env, 'userA'), 'boosts/userA'), boost()));
  });
  it('cannot boost for someone else', async () => {
    await seed(env, [['subscriptions/userA', { expiresAt: future() }]]);
    await assertFails(setDoc(doc(as(env, 'userA'), 'boosts/t1'), boost({ userId: 't1' })));
  });
  it('anyone signed in can read boosts, nobody can delete their own', async () => {
    await seed(env, [['boosts/t1', { userId: 't1', lastBoostAt: new Date(), boostedUntil: new Date(Date.now() + 3600000) }]]);
    await assertSucceeds(getDoc(doc(as(env, 'userA'), 'boosts/t1')));
    await assertFails(deleteDoc(doc(as(env, 't1'), 'boosts/t1')));
  });
});

describe('skips and rewind', () => {
  const skip = (over = {}) => ({ userId: 'userA', targetUserId: 't1', createdAt: now(), ...over });

  it('any member can skip someone (positive control)', async () => {
    await assertSucceeds(setDoc(doc(as(env, 'userA'), 'skips/userA_t1'), skip()));
  });
  it('cannot skip as someone else, yourself, a missing profile, or with a wrong id', async () => {
    const a = as(env, 'userA');
    await assertFails(setDoc(doc(a, 'skips/t2_t1'), skip({ userId: 't2' })));
    await assertFails(setDoc(doc(a, 'skips/userA_userA'), skip({ targetUserId: 'userA' })));
    await assertFails(setDoc(doc(a, 'skips/userA_ghost'), skip({ targetUserId: 'ghost' })));
    await assertFails(setDoc(doc(a, 'skips/userA_t2'), skip()));
    await assertFails(setDoc(doc(a, 'skips/userA_t1'), skip({ createdAt: past() })));
  });
  it('only the owner can list their skips', async () => {
    await seed(env, [['skips/userA_t1', skip({ createdAt: new Date() })]]);
    const q = (db, uid) => getDocs(query(collection(db, 'skips'), where('userId', '==', uid)));
    await assertSucceeds(q(as(env, 'userA'), 'userA'));
    await assertFails(q(as(env, 't2'), 'userA'));
  });
  it('rewind (delete) is Premium only', async () => {
    await seed(env, [['skips/userA_t1', skip({ createdAt: new Date() })]]);
    await assertFails(deleteDoc(doc(as(env, 'userA'), 'skips/userA_t1')));
    await seed(env, [['subscriptions/userA', { expiresAt: future() }]]);
    await assertSucceeds(deleteDoc(doc(as(env, 'userA'), 'skips/userA_t1')));
  });
  it('nobody can delete another member\'s skip', async () => {
    await seed(env, [['skips/userA_t1', skip({ createdAt: new Date() })], ['subscriptions/t2', { expiresAt: future() }]]);
    await assertFails(deleteDoc(doc(as(env, 't2'), 'skips/userA_t1')));
  });
});

describe('saved searches (Premium)', () => {
  const searches = (n) => Array.from({ length: n }, (_, i) => ({ id: `s${i}`, name: `Search ${i}`, filters: {}, alertMinScore: 80, seenIds: [] }));
  const doc1 = (n, over = {}) => ({ userId: 'userA', searches: searches(n), updatedAt: now(), ...over });

  it('free member cannot save searches', async () => {
    await assertFails(setDoc(doc(as(env, 'userA'), 'saved_searches/userA'), doc1(1)));
  });
  it('Premium member can save up to 5 searches, not 6', async () => {
    await seed(env, [['subscriptions/userA', { expiresAt: future() }]]);
    const a = as(env, 'userA');
    await assertSucceeds(setDoc(doc(a, 'saved_searches/userA'), doc1(5)));
    await assertFails(setDoc(doc(a, 'saved_searches/userA'), doc1(6)));
  });
  it('cannot write or read someone else\'s saved searches', async () => {
    await seed(env, [['subscriptions/userA', { expiresAt: future() }], ['saved_searches/t1', { userId: 't1', searches: [], updatedAt: new Date() }]]);
    const a = as(env, 'userA');
    await assertFails(setDoc(doc(a, 'saved_searches/t1'), doc1(1, { userId: 't1' })));
    await assertFails(getDoc(doc(a, 'saved_searches/t1')));
    await assertFails(setDoc(doc(a, 'saved_searches/userA'), doc1(1, { extra: 1 })));
  });
});

describe('saved search alert notification', () => {
  const alert = (over = {}) => ({
    userId: 'userA', actorId: 'userA', type: 'saved_search', title: 'New match for Ari under 12k',
    body: '2 new matches fit your saved search.', linkPath: '/discover', isRead: false, createdAt: now(), ...over,
  });
  it('Premium member can raise their own alert (positive control)', async () => {
    await seed(env, [['subscriptions/userA', { expiresAt: future() }]]);
    await assertSucceeds(setDoc(doc(as(env, 'userA'), 'notifications/ss_userA_s0_20261210'), alert()));
  });
  it('free member cannot', async () => {
    await assertFails(setDoc(doc(as(env, 'userA'), 'notifications/ss_userA_s0_20261210'), alert()));
  });
  it('cannot send an alert to someone else, or with a foreign link or id', async () => {
    await seed(env, [['subscriptions/userA', { expiresAt: future() }]]);
    const a = as(env, 'userA');
    await assertFails(setDoc(doc(a, 'notifications/ss_userA_s0_1'), alert({ userId: 't1' })));
    await assertFails(setDoc(doc(a, 'notifications/ss_userA_s0_1'), alert({ linkPath: '/premium' })));
    await assertFails(setDoc(doc(a, 'notifications/random1'), alert()));
    await assertFails(setDoc(doc(a, 'notifications/ss_userA_s0_1'), alert({ title: 'Your account is locked' })));
  });
});

describe('phone verified badge', () => {
  const badge = (over = {}) => ({ userId: 'userA', verifiedAt: now(), ...over });
  const withPhone = (uid) => as(env, uid, { phone_number: '+66812345678' });

  it('member with a verified phone in their token can get the badge (positive control)', async () => {
    await assertSucceeds(setDoc(doc(withPhone('userA'), 'verified_members/userA'), badge()));
  });
  it('member without a verified phone cannot', async () => {
    await assertFails(setDoc(doc(as(env, 'userA'), 'verified_members/userA'), badge()));
  });
  it('cannot give the badge to someone else, or fake the time or extra fields', async () => {
    const a = withPhone('userA');
    await assertFails(setDoc(doc(a, 'verified_members/t1'), badge({ userId: 't1' })));
    await assertFails(setDoc(doc(a, 'verified_members/userA'), badge({ verifiedAt: past() })));
    await assertFails(setDoc(doc(a, 'verified_members/userA'), badge({ phone: '+66812345678' })));
  });
  it('badge cannot be edited, but anyone signed in can read it', async () => {
    await seed(env, [['verified_members/t1', { userId: 't1', verifiedAt: new Date() }]]);
    await assertSucceeds(getDoc(doc(as(env, 'userA'), 'verified_members/t1')));
    await assertFails(updateDoc(doc(withPhone('t1'), 'verified_members/t1'), { verifiedAt: now() }));
  });
  it('owner can remove their own badge, others cannot', async () => {
    await seed(env, [['verified_members/t1', { userId: 't1', verifiedAt: new Date() }]]);
    await assertFails(deleteDoc(doc(as(env, 'userA'), 'verified_members/t1')));
    await assertSucceeds(deleteDoc(doc(as(env, 't1'), 'verified_members/t1')));
  });
});

describe('super requests (Premium)', () => {
  const week = () => Math.floor(Date.now() / 604_800_000);
  const baseUsage = (over = {}) => ({
    favoriteIds: [], requestMonth: 0, requestCount: 0, lastFavoriteId: '', lastRequestId: '', ...over,
  });
  const request = (id, over = {}) => ({
    senderId: 'userA', receiverId: 't1', participantIds: ['userA', 't1'], status: 'pending',
    introMessage: 'Hi!', conversationId: '', createdAt: now(), updatedAt: now(), ...over,
  });

  // Sends a request together with its counters and notification, as the app does.
  async function send(db, { id = 'r1', isSuper = true, message = 'Hi!', count = 1, usageBefore = baseUsage(), notify } = {}) {
    const used = usageBefore.requestMonth === monthKey() ? usageBefore.requestCount : 0;
    const batch = writeBatch(db);
    batch.set(doc(db, `connection_requests/${id}`), request(id, { introMessage: message, ...(isSuper ? { isSuper: true } : {}) }));
    batch.set(doc(db, 'usage/userA'), { ...usageBefore, requestMonth: monthKey(), requestCount: used + 1, lastRequestId: id });
    if (isSuper) batch.set(doc(db, 'super_usage/userA'), { weekKey: week(), count, lastRequestId: id });
    batch.set(doc(db, `notifications/${id}`), {
      userId: 't1', actorId: 'userA', type: 'connection_request',
      title: notify ?? (isSuper ? 'New super request' : 'New connection request'),
      body: 'User A wants to connect as a potential roommate.', linkPath: '/connections', isRead: false, createdAt: now(),
    });
    return batch.commit();
  }
  const premium = () => seed(env, [['subscriptions/userA', { expiresAt: future() }]]);

  it('Premium member can send a Super request with a long note (positive control)', async () => {
    await premium();
    await assertSucceeds(send(as(env, 'userA'), { message: 'x'.repeat(800) }));
  });
  it('a normal request still works for a free member, but not with a long note', async () => {
    await assertSucceeds(send(as(env, 'userA'), { isSuper: false }));
    await assertFails(send(as(env, 'userA'), { id: 'r2', isSuper: false, message: 'x'.repeat(401) }));
  });
  it('free member cannot send a Super request', async () => {
    await assertFails(send(as(env, 'userA')));
  });
  it('Super note over 800 characters is denied', async () => {
    await premium();
    await assertFails(send(as(env, 'userA'), { message: 'x'.repeat(801) }));
  });
  it('a Super request without its counter is denied', async () => {
    await premium();
    const db = as(env, 'userA');
    const batch = writeBatch(db);
    batch.set(doc(db, 'connection_requests/r1'), request('r1', { isSuper: true }));
    batch.set(doc(db, 'usage/userA'), { ...baseUsage(), requestMonth: monthKey(), requestCount: 1, lastRequestId: 'r1' });
    batch.set(doc(db, 'notifications/r1'), {
      userId: 't1', actorId: 'userA', type: 'connection_request', title: 'New super request',
      body: 'x', linkPath: '/connections', isRead: false, createdAt: now(),
    });
    await assertFails(batch.commit());
  });
  it('only 2 Super requests per week', async () => {
    await premium();
    const db = as(env, 'userA');
    await seed(env, [['super_usage/userA', { weekKey: week(), count: 2, lastRequestId: 'old' }]]);
    await assertFails(send(db, { id: 'r3', count: 3 }));
  });
  it('a second Super request in the same week is allowed, and the count resets next week', async () => {
    await premium();
    await seed(env, [['super_usage/userA', { weekKey: week(), count: 1, lastRequestId: 'old' }]]);
    await assertSucceeds(send(as(env, 'userA'), { id: 'r2', count: 2 }));
    await seed(env, [
      ['super_usage/userA', { weekKey: week() - 1, count: 2, lastRequestId: 'old' }],
      ['usage/userA', baseUsage()],
    ]);
    await assertSucceeds(send(as(env, 'userA'), { id: 'r4', count: 1 }));
  });
  it('cannot reset the weekly counter by hand', async () => {
    await premium();
    await seed(env, [['super_usage/userA', { weekKey: week(), count: 2, lastRequestId: 'old' }]]);
    await assertFails(setDoc(doc(as(env, 'userA'), 'super_usage/userA'), { weekKey: week(), count: 1, lastRequestId: 'old' }));
    await assertFails(deleteDoc(doc(as(env, 'userA'), 'super_usage/userA')));
  });
  it('the receiver notification cannot claim "super" for a normal request', async () => {
    await assertFails(send(as(env, 'userA'), { isSuper: false, notify: 'New super request' }));
  });
});

describe('shared move-in space', () => {
  const futureMs = () => new Date(Date.now() + 7 * 24 * 3600 * 1000);
  const accepted = (over = {}) => ({
    senderId: 'userA', receiverId: 't1', participantIds: ['userA', 't1'], status: 'accepted',
    introMessage: '', conversationId: 'c1', createdAt: new Date(), updatedAt: new Date(), ...over,
  });
  const space = (over = {}) => ({ participantIds: ['userA', 't1'], createdBy: 'userA', createdAt: now(), ...over });
  const item = (over = {}) => ({ title: 'Sign the contract', done: false, createdBy: 'userA', createdAt: now(), updatedAt: now(), ...over });
  const expense = (over = {}) => ({
    title: 'Deposit', amountSatang: 500000, paidBy: 'userA', settled: false, createdBy: 'userA', createdAt: now(), ...over,
  });
  const premiumA = () => seed(env, [['subscriptions/userA', { expiresAt: future() }]]);
  const connect = () => seed(env, [['connection_requests/conn1', accepted()]]);
  // A ready space where the signed-in members are userA and t1.
  const readySpace = () => seed(env, [
    ['spaces/conn1', { participantIds: ['userA', 't1'], createdBy: 'userA', createdAt: new Date() }],
    ['spaces/conn1/checklist/i1', { title: 'x', done: false, createdBy: 'userA', createdAt: new Date(), updatedAt: new Date() }],
    ['spaces/conn1/expenses/e1', { title: 'x', amountSatang: 1000, paidBy: 'userA', settled: false, createdBy: 'userA', createdAt: new Date() }],
  ]);

  it('Premium member creates a space with 10 starter items in one batch (positive control)', async () => {
    await premiumA(); await connect();
    const db = as(env, 'userA');
    const batch = writeBatch(db);
    batch.set(doc(db, 'spaces/conn1'), space());
    for (let i = 0; i < 10; i++) batch.set(doc(db, `spaces/conn1/checklist/item${i}`), item({ title: `Step ${i}` }));
    await assertSucceeds(batch.commit());
  });
  it('free members cannot create a space', async () => {
    await connect();
    await assertFails(setDoc(doc(as(env, 'userA'), 'spaces/conn1'), space()));
  });
  it('needs an accepted connection between exactly those two members', async () => {
    await premiumA();
    const a = as(env, 'userA');
    await assertFails(setDoc(doc(a, 'spaces/conn1'), space())); // no connection at all
    await seed(env, [['connection_requests/conn1', accepted({ status: 'pending' })]]);
    await assertFails(setDoc(doc(a, 'spaces/conn1'), space()));
    await seed(env, [['connection_requests/conn1', accepted()]]);
    await assertFails(setDoc(doc(a, 'spaces/conn1'), space({ participantIds: ['userA', 't2'] })));
    await assertFails(setDoc(doc(a, 'spaces/conn1'), space({ createdBy: 't1' })));
  });
  it('a space cannot be created by an outsider to a connection', async () => {
    await seed(env, [['subscriptions/t2', { expiresAt: future() }], ['users/t2', privateUser('t2')]]);
    await connect();
    await assertFails(setDoc(doc(as(env, 't2'), 'spaces/conn1'), space({ participantIds: ['t2', 't1'], createdBy: 't2' })));
  });
  it('only the two members can read the space, its checklist and expenses', async () => {
    await readySpace();
    await assertSucceeds(getDoc(doc(as(env, 'userA'), 'spaces/conn1')));
    await assertSucceeds(getDoc(doc(as(env, 't1'), 'spaces/conn1/checklist/i1')));
    await assertSucceeds(getDocs(collection(as(env, 't1'), 'spaces/conn1/expenses')));
    await assertFails(getDoc(doc(as(env, 't2'), 'spaces/conn1')));
    await assertFails(getDoc(doc(as(env, 't2'), 'spaces/conn1/checklist/i1')));
    await assertFails(getDocs(collection(as(env, 't2'), 'spaces/conn1/expenses')));
  });
  it('both members can tick the checklist while one has Premium, outsiders cannot', async () => {
    await readySpace(); await premiumA();
    await assertSucceeds(updateDoc(doc(as(env, 'userA'), 'spaces/conn1/checklist/i1'), { done: true, updatedAt: now() }));
    await assertSucceeds(updateDoc(doc(as(env, 't1'), 'spaces/conn1/checklist/i1'), { done: false, updatedAt: now() }));
    await assertFails(updateDoc(doc(as(env, 't2'), 'spaces/conn1/checklist/i1'), { done: true, updatedAt: now() }));
  });
  it('when nobody has Premium any more the space is read-only', async () => {
    await readySpace();
    await assertSucceeds(getDoc(doc(as(env, 'userA'), 'spaces/conn1/checklist/i1')));
    await assertFails(updateDoc(doc(as(env, 'userA'), 'spaces/conn1/checklist/i1'), { done: true, updatedAt: now() }));
    await assertFails(setDoc(doc(as(env, 'userA'), 'spaces/conn1/checklist/new'), item()));
  });
  it('checklist items cannot be rewritten, only ticked', async () => {
    await readySpace(); await premiumA();
    const a = as(env, 'userA');
    await assertFails(updateDoc(doc(a, 'spaces/conn1/checklist/i1'), { title: 'hacked', updatedAt: now() }));
    await assertFails(updateDoc(doc(a, 'spaces/conn1/checklist/i1'), { done: 'yes', updatedAt: now() }));
    await assertSucceeds(deleteDoc(doc(a, 'spaces/conn1/checklist/i1')));
  });
  it('expenses: valid one works; bad amount, payer or title is denied', async () => {
    await readySpace(); await premiumA();
    const a = as(env, 'userA');
    await assertSucceeds(setDoc(doc(a, 'spaces/conn1/expenses/e2'), expense()));
    await assertSucceeds(setDoc(doc(a, 'spaces/conn1/expenses/e3'), expense({ paidBy: 't1' })));
    await assertFails(setDoc(doc(a, 'spaces/conn1/expenses/e4'), expense({ amountSatang: 0 })));
    await assertFails(setDoc(doc(a, 'spaces/conn1/expenses/e5'), expense({ amountSatang: 12.5 })));
    await assertFails(setDoc(doc(a, 'spaces/conn1/expenses/e6'), expense({ amountSatang: 2000000000 })));
    await assertFails(setDoc(doc(a, 'spaces/conn1/expenses/e7'), expense({ paidBy: 't2' })));
    await assertFails(setDoc(doc(a, 'spaces/conn1/expenses/e8'), expense({ title: '' })));
    await assertFails(setDoc(doc(a, 'spaces/conn1/expenses/e9'), expense({ settled: true })));
  });
  it('expenses can only be settled, never edited, and only the creator deletes', async () => {
    await readySpace(); await premiumA();
    await assertSucceeds(updateDoc(doc(as(env, 't1'), 'spaces/conn1/expenses/e1'), { settled: true }));
    await assertFails(updateDoc(doc(as(env, 't1'), 'spaces/conn1/expenses/e1'), { amountSatang: 1 }));
    await assertFails(deleteDoc(doc(as(env, 't1'), 'spaces/conn1/expenses/e1')));
    await assertSucceeds(deleteDoc(doc(as(env, 'userA'), 'spaces/conn1/expenses/e1')));
  });
  it('the space itself can never be edited or deleted', async () => {
    await readySpace(); await premiumA();
    await assertFails(updateDoc(doc(as(env, 'userA'), 'spaces/conn1'), { createdBy: 't1' }));
    await assertFails(deleteDoc(doc(as(env, 'userA'), 'spaces/conn1')));
  });
});
