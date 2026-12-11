// Runs the REAL app services (bundled from frontend/src/services) against the Firestore emulator,
// acting as several members. Covers the Premium features end to end: Super requests, profile views
// and their notification, boost, skip/rewind and saved-search alerts. All data is throwaway.
import { after, before, beforeEach, describe, it } from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import fs from 'node:fs';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { build } from 'esbuild';
import { doc, getDoc } from 'firebase/firestore';
import { computeBalance } from '../../shared/spaces.ts';
import { as, createEnv, future, privateUser, profile, seed } from './helpers.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(here, '../..');

let env;
let app;
let shim;

before(async () => {
  env = await createEnv('client-flows');
  // Inside the project so the bundle can find node_modules. Ignored by git.
  const outDir = path.join(here, '.build');
  fs.mkdirSync(outDir, { recursive: true });
  const outfile = path.join(outDir, 'app.mjs');
  await build({
    entryPoints: [path.join(here, 'shims/entry.ts')],
    outfile,
    bundle: true,
    format: 'esm',
    platform: 'node',
    logLevel: 'silent',
    tsconfig: path.join(root, 'frontend/tsconfig.json'),
    // Keep one copy of the Firebase SDK, shared with the test helpers.
    external: ['firebase/*', '@firebase/*'],
    plugins: [
      {
        name: 'firebase-shim',
        setup(b) {
          b.onResolve({ filter: /firebase\.ts$/ }, (args) =>
            args.importer.includes('frontend/src/services')
              // External, so the bundle and this test share ONE copy of the shim.
              ? { path: pathToFileURL(path.join(here, 'shims/firebase-shim.mjs')).href, external: true }
              : undefined
          );
        },
      },
    ],
  });
  app = await import(pathToFileURL(outfile).href);
  shim = await import(pathToFileURL(path.join(here, 'shims/firebase-shim.mjs')).href);
});
after(async () => { await env.cleanup(); });

const USERS = ['ricky', 'bob', 'carol', 'dave', 'eve'];

beforeEach(async () => {
  await env.clearFirestore();
  await seed(env, [
    ...USERS.flatMap((u) => [[`users/${u}`, privateUser(u)], [`profiles/${u}`, profile(u)]]),
    // Ricky is Premium: private subscription plus the public member list.
    ['subscriptions/ricky', { expiresAt: future() }],
    ['premium_members/ricky', { userId: 'ricky', expiresAt: future() }],
  ]);
});

/** Make the app services act as this member. */
const act = (uid, claims) => shim.setDb(as(env, uid, claims));
/** Read a document ignoring the rules, to check what was really stored. */
const peek = async (docPath) => {
  let snap;
  await env.withSecurityRulesDisabled(async (ctx) => {
    snap = await getDoc(doc(ctx.firestore(), docPath));
  });
  return snap;
};
const reason = async (promise) => {
  try { await promise; return null; } catch (e) { return e; }
};

describe('Super requests through the real client code', () => {
  it('Premium sends 2 Super requests a week with an 800-character note, the 3rd is refused', async () => {
    act('ricky');
    assert.equal(await app.fetchSuperRemaining('ricky'), 2);
    await app.sendConnectionRequest('ricky', 'Ricky', 'bob', 'x'.repeat(800), { isSuper: true });
    assert.equal(await app.fetchSuperRemaining('ricky'), 1);
    await app.sendConnectionRequest('ricky', 'Ricky', 'carol', 'hello', { isSuper: true });
    assert.equal(await app.fetchSuperRemaining('ricky'), 0);
    const err = await reason(app.sendConnectionRequest('ricky', 'Ricky', 'dave', 'hi', { isSuper: true }));
    assert.ok(err, 'third Super request should be refused');
    assert.match(err.message, /all 2 Super requests/);
  });

  it('a Super request is stored flagged and notifies the receiver as "New super request"', async () => {
    act('ricky');
    const id = await app.sendConnectionRequest('ricky', 'Ricky', 'eve', 'super!', { isSuper: true });
    const stored = await peek(`connection_requests/${id}`);
    assert.equal(stored.data().isSuper, true);
    const note = await peek(`notifications/${id}`);
    assert.equal(note.data().title, 'New super request');
    assert.equal(note.data().userId, 'eve');

    act('eve');
    const list = await app.fetchConnectionsList('eve');
    assert.equal(list.length, 1);
    assert.equal(list[0].isSuper, true);
  });

  it('a normal request is stored without the flag and notifies as "New connection request"', async () => {
    act('eve');
    const id = await app.sendConnectionRequest('eve', 'Eve', 'bob', 'hello');
    assert.equal((await peek(`connection_requests/${id}`)).data().isSuper, undefined);
    assert.equal((await peek(`notifications/${id}`)).data().title, 'New connection request');
  });

  it('a free member cannot send a Super request, but can send a normal one', async () => {
    act('eve');
    const err = await reason(app.sendConnectionRequest('eve', 'Eve', 'bob', 'hi', { isSuper: true }));
    assert.ok(err);
    assert.match(err.message, /Premium/);
    await app.sendConnectionRequest('eve', 'Eve', 'bob', 'hi');
    act('bob');
    const list = await app.fetchConnectionsList('bob');
    assert.equal(list.length, 1);
    assert.equal(list[0].isSuper, false);
  });

  it('Super requests sort ahead of normal pending ones', async () => {
    act('eve');
    await app.sendConnectionRequest('eve', 'Eve', 'bob', 'normal first');
    act('ricky');
    await app.sendConnectionRequest('ricky', 'Ricky', 'bob', 'super second', { isSuper: true });
    act('bob');
    const list = await app.fetchConnectionsList('bob');
    assert.deepEqual(list.map((c) => c.isSuper), [true, false]);
  });
});

describe('Profile views and the notification', () => {
  it('a view of a Premium member is logged and raises the bell notification once an hour', async () => {
    act('bob');
    await app.logProfileView('bob', 'Bob', 'ricky');
    await app.logProfileView('bob', 'Bob', 'ricky'); // inside the hour: ignored
    const view = await peek('profile_views/bob_ricky');
    assert.equal(view.data().viewCount, 1);
    const note = await peek('notifications/pv_bob_ricky_1');
    assert.equal(note.exists(), true);
    assert.equal(note.data().body, 'Bob viewed your profile.');

    act('ricky');
    const viewers = await app.fetchProfileViewers('ricky');
    assert.deepEqual(viewers.map((v) => v.viewerName), ['Bob']);
  });

  it('a view of a free member is logged without a notification, and they cannot read their viewers', async () => {
    act('bob');
    await app.logProfileView('bob', 'Bob', 'eve');
    assert.equal((await peek('profile_views/bob_eve')).exists(), true);
    assert.equal((await peek('notifications/pv_bob_eve_1')).exists(), false);
    act('eve');
    assert.ok(await reason(app.fetchProfileViewers('eve')), 'free member must not read who viewed them');
  });

  it('live viewer list updates when someone new views a Premium member', async () => {
    act('ricky');
    const seen = [];
    const stop = app.subscribeProfileViewers('ricky', (v) => seen.push(v.map((x) => x.viewerName)), (e) => { throw e; });
    await new Promise((r) => setTimeout(r, 200));
    const firstLen = seen.length;
    shim.setDb(as(env, 'carol'));
    await app.logProfileView('carol', 'Carol', 'ricky');
    shim.setDb(as(env, 'ricky'));
    await new Promise((r) => setTimeout(r, 400));
    stop();
    assert.ok(seen.length > firstLen);
    assert.deepEqual(seen.at(-1), ['Carol']);
  });
});

describe('Boost', () => {
  it('Premium can boost once, then must wait 7 days; free cannot boost', async () => {
    act('ricky');
    await app.startBoost('ricky');
    const state = await app.fetchBoostState('ricky');
    assert.equal(state.active, true);
    assert.ok(state.nextBoostAt);
    const err = await reason(app.startBoost('ricky'));
    assert.match(err.message, /boost again/);
    assert.ok((await app.fetchBoostedMemberIds()).has('ricky'));
    act('eve');
    assert.ok(await reason(app.startBoost('eve')));
  });
});

describe('Skip and rewind', () => {
  it('anyone can skip, only Premium can rewind', async () => {
    act('eve');
    await app.skipMatch('eve', 'bob');
    assert.deepEqual((await app.fetchSkips('eve')).map((s) => s.targetUserId), ['bob']);
    assert.ok(await reason(app.rewindSkip('eve', 'bob')), 'free rewind refused');
    act('ricky');
    await app.skipMatch('ricky', 'bob');
    await app.rewindSkip('ricky', 'bob');
    assert.deepEqual(await app.fetchSkips('ricky'), []);
  });
});

describe('Saved searches and alerts', () => {
  const m = (id, name, score) => ({
    candidateUserId: id, displayName: name, bio: '', occupation: '', preferredLocation: 'Bangkok — Ari',
    lifestyleIntro: '', lifestyleHighlights: [], sharedInterests: [], roomDescription: '', languages: ['English'],
    age: 25, userType: 'seeking_room', minBudget: 6000, maxBudget: 12000, roomRentShare: 0, roomArrangement: 'private',
    moveInDate: '2027-01-01', overallScore: score, isPremium: false, isVerified: false, connectionStatus: 'none', categoryScores: [],
  });

  it('saves a search, alerts once for a new strong match, and not again', async () => {
    act('ricky');
    const existing = [m('bob', 'Bob', 90)];
    const saved = app.newSavedSearch('Ari', { ...(await import('../../shared/matchFilters.ts')).DEFAULT_FILTERS, city: 'ari' }, 80, existing);
    await app.writeSavedSearches('ricky', [saved]);
    assert.deepEqual((await app.fetchSavedSearches('ricky')).map((s) => s.name), ['Ari']);

    // Bob existed when saved, so he must not alert. Carol (85) and Dave (60, below threshold) are new.
    const now = [...existing, m('carol', 'Carol', 85), m('dave', 'Dave', 60)];
    let searches = await app.fetchSavedSearches('ricky');
    assert.equal(await app.raiseSavedSearchAlerts('ricky', searches, now, new Set()), 1);
    const day = new Date().toISOString().slice(0, 10).replace(/-/g, '');
    const note = await peek(`notifications/ss_ricky_${saved.id}_${day}`);
    assert.equal(note.exists(), true);
    assert.match(note.data().body, /Carol/);

    searches = await app.fetchSavedSearches('ricky');
    assert.equal(await app.raiseSavedSearchAlerts('ricky', searches, now, new Set()), 0);
  });

  it('skipped people never alert, and free members cannot save searches', async () => {
    act('ricky');
    const saved = app.newSavedSearch('Any', (await import('../../shared/matchFilters.ts')).DEFAULT_FILTERS, 70, []);
    await app.writeSavedSearches('ricky', [saved]);
    const searches = await app.fetchSavedSearches('ricky');
    assert.equal(await app.raiseSavedSearchAlerts('ricky', searches, [m('carol', 'Carol', 95)], new Set(['carol'])), 0);
    act('eve');
    assert.ok(await reason(app.writeSavedSearches('eve', [saved])));
  });
});

describe('Shared move-in space', () => {
  const accepted = (a, b) => ({
    senderId: a, receiverId: b, participantIds: [a, b], status: 'accepted',
    introMessage: '', conversationId: 'c1', createdAt: new Date(), updatedAt: new Date(),
  });
  const waitFor = async (read, ok, ms = 1500) => {
    const end = Date.now() + ms;
    while (Date.now() < end) {
      if (ok(read())) return read();
      await new Promise((r) => setTimeout(r, 25));
    }
    return read();
  };

  beforeEach(async () => {
    await seed(env, [
      ['connection_requests/conn1', accepted('ricky', 'bob')],   // Ricky is Premium, Bob is free
      ['connection_requests/conn2', accepted('dave', 'eve')],    // nobody is Premium
    ]);
  });

  it('opens for members only; a stranger just gets "not yours"', async () => {
    act('ricky');
    const ctx = await app.fetchSpaceContext('conn1', 'ricky');
    assert.equal(ctx.otherUserId, 'bob');
    assert.equal(ctx.otherName, 'User bob');
    assert.equal(ctx.status, 'accepted');
    act('carol');
    assert.equal(await app.fetchSpaceContext('conn1', 'carol'), null);
  });

  it('Premium member creates the space with the 10 starter steps in order', async () => {
    act('ricky');
    assert.equal(await app.spaceExists('conn1'), false);
    await app.createSpace('conn1', 'ricky', 'bob');
    assert.equal(await app.spaceExists('conn1'), true);
    let items = [];
    const stop = app.subscribeChecklist('conn1', (v) => { items = v; }, (e) => { throw e; });
    items = await waitFor(() => items, (v) => v.length === 10);
    stop();
    assert.equal(items.length, 10);
    assert.equal(items[0].title, 'Agree on the move-in date');
    assert.ok(items.every((i) => i.done === false));
  });

  it('nobody can create a space when neither member has Premium', async () => {
    act('eve');
    assert.ok(await reason(app.createSpace('conn2', 'eve', 'dave')));
    act('dave');
    assert.ok(await reason(app.createSpace('conn2', 'dave', 'eve')));
  });

  it('the free partner can use a space the Premium member created', async () => {
    act('ricky');
    await app.createSpace('conn1', 'ricky', 'bob');
    act('bob');
    await app.addChecklistItem('conn1', 'bob', 'Buy a fan');
    let items = [];
    const stop = app.subscribeChecklist('conn1', (v) => { items = v; }, (e) => { throw e; });
    items = await waitFor(() => items, (v) => v.length === 11);
    stop();
    const mine = items.find((i) => i.title === 'Buy a fan');
    assert.ok(mine, 'Bob\'s own step is listed');
    assert.equal(items.at(-1).title, 'Buy a fan', 'own steps come after the starter steps');
    await app.setChecklistDone('conn1', mine.id, true);
    assert.equal((await peek(`spaces/conn1/checklist/${mine.id}`)).data().done, true);
    await app.deleteChecklistItem('conn1', mine.id);
    assert.equal((await peek(`spaces/conn1/checklist/${mine.id}`)).exists(), false);
  });

  it('expenses split equally and settle up clears the balance for both', async () => {
    act('ricky');
    await app.createSpace('conn1', 'ricky', 'bob');
    await app.addExpense('conn1', 'ricky', { title: 'Deposit', amountSatang: 50000, paidBy: 'ricky' });  // 500 baht
    act('bob');
    await app.addExpense('conn1', 'bob', { title: 'Fan', amountSatang: 20000, paidBy: 'bob' });          // 200 baht
    let list = [];
    const stop = app.subscribeExpenses('conn1', (v) => { list = v; }, (e) => { throw e; });
    list = await waitFor(() => list, (v) => v.length === 2);
    assert.equal(computeBalance(list, 'ricky').net, 25000 - 10000); // Bob owes Ricky 150 baht
    assert.equal(computeBalance(list, 'bob').net, -(25000 - 10000));

    await app.settleExpenses('conn1', list.filter((e) => !e.settled).map((e) => e.id));
    list = await waitFor(() => list, (v) => v.every((e) => e.settled));
    stop();
    assert.deepEqual(computeBalance(list, 'ricky'), { net: 0, unsettledCount: 0 });
  });

  it('only the person who added an expense can delete it', async () => {
    act('ricky');
    await app.createSpace('conn1', 'ricky', 'bob');
    await app.addExpense('conn1', 'ricky', { title: 'Rent', amountSatang: 100000, paidBy: 'ricky' });
    let list = [];
    const stop = app.subscribeExpenses('conn1', (v) => { list = v; }, (e) => { throw e; });
    list = await waitFor(() => list, (v) => v.length === 1);
    stop();
    act('bob');
    assert.ok(await reason(app.deleteExpense('conn1', list[0].id)), 'Bob cannot delete Ricky\'s expense');
    act('ricky');
    await app.deleteExpense('conn1', list[0].id);
    assert.equal((await peek(`spaces/conn1/expenses/${list[0].id}`)).exists(), false);
  });

  it('a stranger cannot read the checklist or expenses', async () => {
    act('ricky');
    await app.createSpace('conn1', 'ricky', 'bob');
    act('carol');
    const failures = [];
    const a = app.subscribeChecklist('conn1', () => {}, (e) => failures.push(e));
    const b = app.subscribeExpenses('conn1', () => {}, (e) => failures.push(e));
    await waitFor(() => failures, (v) => v.length === 2);
    a(); b();
    assert.equal(failures.length, 2);
  });
});
