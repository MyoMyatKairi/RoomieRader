import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { initializeTestEnvironment } from '@firebase/rules-unit-testing';
import { Timestamp, doc, setDoc } from 'firebase/firestore';

const here = path.dirname(fileURLToPath(import.meta.url));
export const RULES_PATH = path.resolve(here, '../firestore.rules');

// Placeholder identities. No real address is needed: admin comes only from /admins/{uid}.
export const ADMIN = { uid: 'adminUid', email: 'admin@example.test' };
export const SPOOF_EMAIL = 'admin@example.test';

export async function createEnv(projectId) {
  return initializeTestEnvironment({
    projectId,
    firestore: { rules: fs.readFileSync(RULES_PATH, 'utf8') },
  });
}

/** Firestore for a signed-in user. Email is verified unless stated otherwise. */
export function as(env, uid, claims = {}) {
  return env.authenticatedContext(uid, { email: `${uid}@example.test`, email_verified: true, ...claims }).firestore();
}

export const anon = (env) => env.unauthenticatedContext().firestore();

export const ts = (ms = Date.now()) => Timestamp.fromMillis(ms);
export const future = () => ts(Date.now() + 7 * 24 * 3600 * 1000);
export const past = () => ts(Date.now() - 7 * 24 * 3600 * 1000);

/** Write documents bypassing rules. entries: [path, data][] */
export async function seed(env, entries) {
  await env.withSecurityRulesDisabled(async (ctx) => {
    const db = ctx.firestore();
    for (const [p, data] of entries) await setDoc(doc(db, p), data);
  });
}

export function profile(uid, over = {}) {
  const now = ts();
  return {
    userId: uid, displayName: `User ${uid}`, avatarUrl: '', bio: 'hi', age: 25, occupation: 'dev',
    currentCity: 'Bangkok', preferredLocation: 'Sathorn', languages: ['English'], lifestyleIntro: 'quiet',
    isAvailable: true, profileCompleted: true, questionnaireCompleted: true, isDiscoverable: true,
    visibilityShowAge: true, visibilityShowOccupation: true, visibilityShowCity: true, visibilityShowBio: true,
    minBudget: 5000, maxBudget: 15000, preferredCity: 'Bangkok', preferredNeighborhood: 'Sathorn',
    moveInDate: '2026-01-01', roomArrangement: 'shared', specificRequirements: '',
    status: 'active', createdAt: now, updatedAt: now, ...over,
  };
}

export function privateUser(uid, over = {}) {
  const now = ts();
  return {
    userId: uid, email: `${uid}@example.test`, status: 'active',
    notificationMatches: true, notificationRequests: true, notificationMessages: true,
    createdAt: now, updatedAt: now, ...over,
  };
}

export function category(over = {}) {
  const now = ts();
  return {
    slug: 'cleanliness', name: 'Cleanliness', description: 'd', weightPercent: 20, displayOrder: 1,
    isActive: true, createdAt: now, updatedAt: now, ...over,
  };
}

export function connRequest(sender, receiver, over = {}) {
  const now = ts();
  return {
    senderId: sender, receiverId: receiver, participantIds: [sender, receiver], status: 'pending',
    introMessage: 'hello', conversationId: '', createdAt: now, updatedAt: now, ...over,
  };
}

export function conversation(a, b, requestId, over = {}) {
  const now = ts();
  return {
    connectionRequestId: requestId, participantIds: [a, b], lastMessageText: '', lastMessageSenderId: '',
    lastMessageAt: now, createdAt: now, updatedAt: now, ...over,
  };
}

export function monthKey(d = new Date()) {
  return d.getUTCFullYear() * 100 + (d.getUTCMonth() + 1);
}
