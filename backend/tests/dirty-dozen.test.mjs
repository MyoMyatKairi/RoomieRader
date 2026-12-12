// Automates the "Dirty Dozen" attack payloads from docs/security_spec.md.
// Each attack has a positive control so a denial can't come from a broken fixture.
import { after, before, beforeEach, describe, it } from 'node:test';
import { assertFails, assertSucceeds } from '@firebase/rules-unit-testing';
import {
  doc, getDoc, getDocs, collection, query, setDoc, updateDoc, writeBatch, serverTimestamp, Timestamp,
} from 'firebase/firestore';
import {
  ADMIN, SPOOF_EMAIL, as, category, connRequest, conversation, createEnv, monthKey, privateUser, profile, seed, ts,
} from './helpers.mjs';

let env;
before(async () => { env = await createEnv('rules-dirty-dozen'); });
after(async () => { await env.cleanup(); });
beforeEach(async () => {
  await env.clearFirestore();
  await seed(env, [
    [`admins/${ADMIN.uid}`, { uid: ADMIN.uid, email: ADMIN.email, grantedAt: new Date() }],
    ['users/userA', privateUser('userA')],
    ['users/userB', privateUser('userB')],
    ['profiles/userA', profile('userA')],
    ['profiles/userB', profile('userB')],
    ['profiles/userC', profile('userC')],
    ['question_categories/cat1', category()],
  ]);
});

const now = () => serverTimestamp();

describe('1. PII blanket read', () => {
  it('non-owner cannot get or list /users', async () => {
    const b = as(env, 'userB');
    await assertFails(getDoc(doc(b, 'users/userA')));
    await assertFails(getDocs(collection(b, 'users')));
  });
  it('owner can read own record', async () => {
    await assertSucceeds(getDoc(doc(as(env, 'userA'), 'users/userA')));
  });
});

describe('2. Shadow field injection', () => {
  it('ghost field isAdmin on profile update is denied', async () => {
    const a = as(env, 'userA');
    await assertFails(updateDoc(doc(a, 'profiles/userA'), { isAdmin: true, updatedAt: now() }));
  });
  it('legit field update works', async () => {
    const a = as(env, 'userA');
    await assertSucceeds(updateDoc(doc(a, 'profiles/userA'), { bio: 'new bio', updatedAt: now() }));
  });
});

describe('3. Self-suspended bypass', () => {
  it('create profile with status suspended is denied', async () => {
    const a = as(env, 'newUser');
    await assertFails(setDoc(doc(a, 'profiles/newUser'), profile('newUser', { status: 'suspended', createdAt: now(), updatedAt: now() })));
  });
  it('owner cannot change own status', async () => {
    const a = as(env, 'userA');
    await assertFails(updateDoc(doc(a, 'profiles/userA'), { status: 'suspended', updatedAt: now() }));
    await assertFails(updateDoc(doc(a, 'users/userA'), { status: 'suspended', updatedAt: now() }));
  });
  it('active profile create works', async () => {
    const a = as(env, 'newUser');
    await assertSucceeds(setDoc(doc(a, 'profiles/newUser'), profile('newUser', { createdAt: now(), updatedAt: now() })));
  });
});

describe('4. Admin email spoof', () => {
  const newCat = () => ({ ...category(), createdAt: now(), updatedAt: now() });
  it('verified token with the admin email but no admins doc is denied', async () => {
    const s = as(env, 'spoofer', { email: SPOOF_EMAIL });
    await assertFails(setDoc(doc(s, 'question_categories/cat2'), newCat()));
  });
  it('unverified token with the admin email is denied', async () => {
    const s = as(env, 'spoofer', { email: SPOOF_EMAIL, email_verified: false });
    await assertFails(setDoc(doc(s, 'question_categories/cat2'), newCat()));
  });
  it('unverified user who HAS an admins doc is denied', async () => {
    const s = as(env, ADMIN.uid, { email: ADMIN.email, email_verified: false });
    await assertFails(updateDoc(doc(s, 'question_categories/cat1'), { name: 'Hacked', updatedAt: now() }));
  });
  it('members cannot edit categories', async () => {
    await assertFails(updateDoc(doc(as(env, 'userA'), 'question_categories/cat1'), { name: 'Hacked', updatedAt: now() }));
  });
  it('real admin can', async () => {
    await assertSucceeds(updateDoc(doc(as(env, ADMIN.uid, { email: ADMIN.email }), 'question_categories/cat1'), { name: 'Renamed', updatedAt: now() }));
  });
});

// Usage counter that records one request sent this month (needed for valid creates).
const usageFor = (requestId, count = 1) => ({
  favoriteIds: [], requestMonth: monthKey(), requestCount: count, lastFavoriteId: '', lastRequestId: requestId,
});

describe('5. Self-connection request', () => {
  it('request to self is denied', async () => {
    const a = as(env, 'userA');
    const batch = writeBatch(a);
    batch.set(doc(a, 'connection_requests/req1'), connRequest('userA', 'userA', { createdAt: now(), updatedAt: now() }));
    batch.set(doc(a, 'usage/userA'), usageFor('req1'));
    await assertFails(batch.commit());
  });
  it('request to another member works (positive control)', async () => {
    const a = as(env, 'userA');
    const batch = writeBatch(a);
    batch.set(doc(a, 'connection_requests/req1'), connRequest('userA', 'userB', { createdAt: now(), updatedAt: now() }));
    batch.set(doc(a, 'usage/userA'), usageFor('req1'));
    await assertSucceeds(batch.commit());
  });
});

describe('6. State shortcutting', () => {
  it('creating a request directly as accepted is denied', async () => {
    const a = as(env, 'userA');
    const batch = writeBatch(a);
    batch.set(doc(a, 'connection_requests/req1'), connRequest('userA', 'userB', { status: 'accepted', createdAt: now(), updatedAt: now() }));
    batch.set(doc(a, 'usage/userA'), usageFor('req1'));
    await assertFails(batch.commit());
  });
  it('impersonating another sender is denied', async () => {
    const a = as(env, 'userA');
    const batch = writeBatch(a);
    batch.set(doc(a, 'connection_requests/req1'), connRequest('userC', 'userB', { createdAt: now(), updatedAt: now() }));
    batch.set(doc(a, 'usage/userA'), usageFor('req1'));
    await assertFails(batch.commit());
  });
});

describe('7. Terminal state overwrite', () => {
  it('receiver cannot flip a rejected request to accepted', async () => {
    await seed(env, [['connection_requests/req1', connRequest('userA', 'userB', { status: 'rejected' })]]);
    await assertFails(updateDoc(doc(as(env, 'userB'), 'connection_requests/req1'), { status: 'accepted', updatedAt: now() }));
  });
  it('receiver can reject a pending request (positive control)', async () => {
    await seed(env, [['connection_requests/req1', connRequest('userA', 'userB')]]);
    await assertSucceeds(updateDoc(doc(as(env, 'userB'), 'connection_requests/req1'), { status: 'rejected', updatedAt: now() }));
  });
  it('sender cannot accept their own request', async () => {
    await seed(env, [['connection_requests/req1', connRequest('userA', 'userB')]]);
    await assertFails(updateDoc(doc(as(env, 'userA'), 'connection_requests/req1'), { status: 'accepted', updatedAt: now() }));
  });
});

describe('8. Orphaned acceptance', () => {
  beforeEach(async () => {
    await seed(env, [['connection_requests/req1', connRequest('userA', 'userB')]]);
  });
  it('accept without creating the conversation is denied', async () => {
    const b = as(env, 'userB');
    await assertFails(updateDoc(doc(b, 'connection_requests/req1'), { status: 'accepted', conversationId: 'conv1', updatedAt: now() }));
  });
  it('accept with the conversation in the same batch works', async () => {
    const b = as(env, 'userB');
    const batch = writeBatch(b);
    batch.update(doc(b, 'connection_requests/req1'), { status: 'accepted', conversationId: 'conv1', updatedAt: now() });
    batch.set(doc(b, 'conversations/conv1'), conversation('userA', 'userB', 'req1', { createdAt: now(), updatedAt: now(), lastMessageAt: now() }));
    await assertSucceeds(batch.commit());
  });
});

describe('9. Unauthorized chat eavesdropping', () => {
  beforeEach(async () => {
    await seed(env, [
      ['conversations/conv1', conversation('userA', 'userB', 'req1')],
      ['conversations/conv1/messages/m1', { conversationId: 'conv1', senderId: 'userA', senderName: 'A', content: 'secret', createdAt: ts() }],
    ]);
  });
  it('outsider cannot get or list messages or the conversation', async () => {
    const c = as(env, 'userC');
    await assertFails(getDoc(doc(c, 'conversations/conv1/messages/m1')));
    await assertFails(getDocs(query(collection(c, 'conversations/conv1/messages'))));
    await assertFails(getDoc(doc(c, 'conversations/conv1')));
  });
  it('signed-out client cannot read messages', async () => {
    await assertFails(getDoc(doc(env.unauthenticatedContext().firestore(), 'conversations/conv1/messages/m1')));
  });
  it('participant can read (positive control)', async () => {
    await assertSucceeds(getDoc(doc(as(env, 'userB'), 'conversations/conv1/messages/m1')));
  });
});

describe('10. Sender spoofing in chat', () => {
  beforeEach(async () => {
    await seed(env, [['conversations/conv1', conversation('userA', 'userB', 'req1')]]);
  });
  const msg = (senderId) => ({ conversationId: 'conv1', senderId, senderName: 'x', content: 'hi', createdAt: now() });
  it('userA cannot post as userB', async () => {
    await assertFails(setDoc(doc(as(env, 'userA'), 'conversations/conv1/messages/m1'), msg('userB')));
  });
  it('userA can post as themselves', async () => {
    await assertSucceeds(setDoc(doc(as(env, 'userA'), 'conversations/conv1/messages/m1'), msg('userA')));
  });
  it('messages are immutable', async () => {
    await seed(env, [['conversations/conv1/messages/m2', { ...msg('userA'), createdAt: ts() }]]);
    await assertFails(updateDoc(doc(as(env, 'userA'), 'conversations/conv1/messages/m2'), { content: 'edited' }));
  });
});

describe('11. Denial-of-wallet ID poisoning', () => {
  it('200-char document id is denied', async () => {
    const a = as(env, 'userA');
    const longId = 'x'.repeat(200);
    await assertFails(setDoc(doc(a, `favorites/${longId}`), { userId: 'userA', targetUserId: 'userB', createdAt: now() }));
    await assertFails(setDoc(doc(a, `payment_requests/${longId}`), { userId: 'userA' }));
  });
  it('ids with illegal characters are denied', async () => {
    const a = as(env, 'userA');
    await assertFails(setDoc(doc(a, 'blocks/userA_userB'), { blockerId: 'userA', blockedUserId: 'bad id!', blockedDisplayName: 'x', createdAt: now() }));
  });
});

describe('12. Client timestamp forgery', () => {
  beforeEach(async () => {
    await seed(env, [['conversations/conv1', conversation('userA', 'userB', 'req1')]]);
  });
  it('message with a forged past createdAt is denied', async () => {
    const a = as(env, 'userA');
    await assertFails(setDoc(doc(a, 'conversations/conv1/messages/m1'), {
      conversationId: 'conv1', senderId: 'userA', senderName: 'A', content: 'hi', createdAt: Timestamp.fromMillis(1000),
    }));
  });
  it('report with a forged createdAt is denied; server time works', async () => {
    const a = as(env, 'userA');
    const report = (createdAt, updatedAt) => ({
      reporterId: 'userA', reportedUserId: 'userB', reporterName: 'A', reportedName: 'B', reason: 'spam', details: '',
      status: 'open', adminNotes: '', createdAt, updatedAt,
    });
    await assertFails(setDoc(doc(a, 'reports/r1'), report(Timestamp.fromMillis(1000), now())));
    await assertSucceeds(setDoc(doc(a, 'reports/r2'), report(now(), now())));
  });
});

describe('hardening: notification spam and spoofed email', () => {
  it('a message alert without a real message is refused', async () => {
    await seed(env, [
      ['profiles/userA', profile('userA')], ['profiles/userB', profile('userB')],
      ['conversations/c1', conversation('userA', 'userB', 'r1')],
    ]);
    const db = as(env, 'userA');
    await assertFails(setDoc(doc(db, 'notifications/n1'), {
      userId: 'userB', actorId: 'userA', type: 'message', title: 'New message from A', body: 'click evil.example',
      linkPath: '/messages?conversation=c1', isRead: false, createdAt: serverTimestamp(),
    }));
  });

  it('creating a users record with someone else\'s email is refused', async () => {
    const db = as(env, 'userA');
    await assertFails(setDoc(doc(db, 'users/userA'), privateUser('userA', {
      email: 'victim@example.test', createdAt: serverTimestamp(), updatedAt: serverTimestamp(),
    })));
  });
});
