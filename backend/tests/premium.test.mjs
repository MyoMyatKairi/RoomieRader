// Premium plans, usage limits and manual payments. Not covered by the original security spec.
import { after, before, beforeEach, describe, it } from 'node:test';
import { assertFails, assertSucceeds } from '@firebase/rules-unit-testing';
import { doc, getDoc, setDoc, updateDoc, deleteDoc, writeBatch, serverTimestamp } from 'firebase/firestore';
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
    return batch.commit();
  }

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
