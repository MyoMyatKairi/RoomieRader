import { after, before, beforeEach, describe, it } from 'node:test';
import { assertFails, assertSucceeds } from '@firebase/rules-unit-testing';
import { doc, getDoc, getDocs, collection, setDoc, deleteDoc, serverTimestamp } from 'firebase/firestore';
import { ADMIN, SPOOF_EMAIL, as, category, createEnv, privateUser, profile, seed } from './helpers.mjs';

let env;
before(async () => { env = await createEnv('rules-admin'); });
after(async () => { await env.cleanup(); });
beforeEach(async () => {
  await env.clearFirestore();
  await seed(env, [
    [`admins/${ADMIN.uid}`, { uid: ADMIN.uid, email: ADMIN.email, grantedAt: new Date() }],
    ['users/userA', privateUser('userA')],
    ['profiles/userA', profile('userA')],
    ['question_categories/cat1', category()],
  ]);
});

const newCategory = () => ({ ...category(), createdAt: serverTimestamp(), updatedAt: serverTimestamp() });

describe('admin identity comes only from /admins/{uid}', () => {
  it('verified user with a spoofed admin email and no admins doc cannot edit questionnaire', async () => {
    const db = as(env, 'spoofer', { email: SPOOF_EMAIL });
    await assertFails(setDoc(doc(db, 'question_categories/cat2'), newCategory()));
  });

  it('same spoofed email cannot read private user records or list admins', async () => {
    const db = as(env, 'spoofer', { email: SPOOF_EMAIL });
    await assertFails(getDoc(doc(db, 'users/userA')));
    await assertFails(getDocs(collection(db, 'admins')));
    await assertFails(getDocs(collection(db, 'users')));
  });

  it('unverified user WITH an admins doc is still denied', async () => {
    const db = as(env, ADMIN.uid, { email: ADMIN.email, email_verified: false });
    await assertFails(setDoc(doc(db, 'question_categories/cat2'), newCategory()));
    await assertFails(getDoc(doc(db, 'users/userA')));
  });

  it('verified admin can manage questionnaire and read private users', async () => {
    const db = as(env, ADMIN.uid, { email: ADMIN.email });
    await assertSucceeds(setDoc(doc(db, 'question_categories/cat2'), newCategory()));
    await assertSucceeds(getDoc(doc(db, 'users/userA')));
    await assertSucceeds(getDocs(collection(db, 'users')));
    await assertSucceeds(getDocs(collection(db, 'admins')));
  });

  it('admin email on a different uid than the admins doc gets nothing', async () => {
    const db = as(env, 'otherUid', { email: ADMIN.email });
    await assertFails(setDoc(doc(db, 'question_categories/cat2'), newCategory()));
  });
});

describe('admin registry', () => {
  const record = (uid) => ({ uid, email: `${uid}@example.test`, grantedAt: serverTimestamp() });

  it('member cannot grant themselves admin', async () => {
    await assertFails(setDoc(doc(as(env, 'userA'), 'admins/userA'), record('userA')));
  });

  it('member cannot grant admin to someone else', async () => {
    await assertFails(setDoc(doc(as(env, 'userA'), 'admins/userB'), record('userB')));
  });

  it('signed-out client cannot read or write admins', async () => {
    const db = env.unauthenticatedContext().firestore();
    await assertFails(getDoc(doc(db, `admins/${ADMIN.uid}`)));
    await assertFails(setDoc(doc(db, 'admins/x'), record('x')));
  });

  it('member can read only their own admin record (to check role)', async () => {
    await assertSucceeds(getDoc(doc(as(env, 'userA'), 'admins/userA')));
    await assertFails(getDoc(doc(as(env, 'userA'), `admins/${ADMIN.uid}`)));
  });

  it('admin can grant another admin, but cannot delete their own record', async () => {
    const db = as(env, ADMIN.uid, { email: ADMIN.email });
    await assertSucceeds(setDoc(doc(db, 'admins/userA'), record('userA')));
    await assertFails(deleteDoc(doc(db, `admins/${ADMIN.uid}`)));
    await assertSucceeds(deleteDoc(doc(db, 'admins/userA')));
  });

  it('admin records cannot be updated, even by an admin', async () => {
    const db = as(env, ADMIN.uid, { email: ADMIN.email });
    await assertFails(setDoc(doc(db, `admins/${ADMIN.uid}`), record(ADMIN.uid)));
  });
});
