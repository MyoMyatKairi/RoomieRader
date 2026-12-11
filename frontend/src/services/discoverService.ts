import {
  collection,
  doc,
  getDoc,
  getDocs,
  query,
  serverTimestamp,
  Timestamp,
  where,
  writeBatch,
  deleteDoc,
  setDoc,
} from 'firebase/firestore';
import { db, handleFirestoreError, OperationType } from './firebase.ts';
import { applyMatchFilters, normalizeFilters, type MatchFilters } from '@shared/matchFilters.ts';
import type { MatchSummary } from '@shared/types.ts';

// ==================== SKIP / REWIND ====================

export interface SkipRecord {
  targetUserId: string;
  createdAt: number;
}

export async function fetchSkips(uid: string): Promise<SkipRecord[]> {
  try {
    const snap = await getDocs(query(collection(db, 'skips'), where('userId', '==', uid)));
    return snap.docs
      .map((d) => ({
        targetUserId: String(d.data().targetUserId),
        createdAt: d.data().createdAt instanceof Timestamp ? d.data().createdAt.toMillis() : Date.now(),
      }))
      .sort((a, b) => b.createdAt - a.createdAt);
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, 'skips');
  }
}

export async function skipMatch(uid: string, targetUserId: string): Promise<void> {
  try {
    await setDoc(doc(db, 'skips', `${uid}_${targetUserId}`), {
      userId: uid,
      targetUserId,
      createdAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, `skips/${uid}_${targetUserId}`);
  }
}

/** Premium: brings a skipped match back. */
export async function rewindSkip(uid: string, targetUserId: string): Promise<void> {
  try {
    await deleteDoc(doc(db, 'skips', `${uid}_${targetUserId}`));
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, `skips/${uid}_${targetUserId}`);
  }
}

// ==================== SAVED SEARCHES ====================

export const MAX_SAVED_SEARCHES = 5;

export interface SavedSearch {
  id: string;
  name: string;
  filters: MatchFilters;
  /** Raise an alert for new matches scoring at least this much. */
  alertMinScore: number;
  /** Matches already counted, so each one alerts once. */
  seenIds: string[];
}

const MAX_SEEN_IDS = 200;

function toSavedSearch(raw: unknown): SavedSearch | null {
  if (!raw || typeof raw !== 'object') return null;
  const r = raw as Record<string, unknown>;
  if (typeof r.id !== 'string' || typeof r.name !== 'string') return null;
  return {
    id: r.id,
    name: r.name.slice(0, 40),
    filters: normalizeFilters(r.filters),
    alertMinScore: Number(r.alertMinScore) || 80,
    seenIds: Array.isArray(r.seenIds) ? r.seenIds.map(String).slice(-MAX_SEEN_IDS) : [],
  };
}

export async function fetchSavedSearches(uid: string): Promise<SavedSearch[]> {
  try {
    const data = (await getDoc(doc(db, 'saved_searches', uid))).data();
    if (!data || !Array.isArray(data.searches)) return [];
    return data.searches.map(toSavedSearch).filter((s): s is SavedSearch => s !== null);
  } catch (err) {
    handleFirestoreError(err, OperationType.GET, `saved_searches/${uid}`);
  }
}

export async function writeSavedSearches(uid: string, searches: SavedSearch[]): Promise<void> {
  try {
    await setDoc(doc(db, 'saved_searches', uid), {
      userId: uid,
      searches: searches.slice(0, MAX_SAVED_SEARCHES).map((s) => ({
        ...s,
        seenIds: s.seenIds.slice(-MAX_SEEN_IDS),
      })),
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `saved_searches/${uid}`);
  }
}

/** A new search starts with today's matches already "seen", so only later arrivals alert. */
export function newSavedSearch(
  name: string,
  filters: MatchFilters,
  alertMinScore: number,
  currentMatches: MatchSummary[]
): SavedSearch {
  return {
    id: Math.random().toString(36).slice(2, 10),
    name: name.trim().slice(0, 40) || 'My search',
    filters,
    alertMinScore,
    seenIds: applyMatchFilters(currentMatches, filters, true).map((m) => m.candidateUserId),
  };
}

const dayKey = () => new Date().toISOString().slice(0, 10).replace(/-/g, '');

/**
 * Finds matches that arrived since the last check and raises one bell alert per
 * search. Returns how many alerts were raised. Runs when the app opens.
 */
export async function raiseSavedSearchAlerts(
  uid: string,
  searches: SavedSearch[],
  matches: MatchSummary[],
  skippedIds: Set<string>
): Promise<number> {
  const available = matches.filter((m) => !skippedIds.has(m.candidateUserId));
  const batch = writeBatch(db);
  let alerts = 0;
  const updated = searches.map((s) => {
    const hits = applyMatchFilters(available, s.filters, true);
    const fresh = hits.filter((m) => m.overallScore >= s.alertMinScore && !s.seenIds.includes(m.candidateUserId));
    if (fresh.length === 0) return s;
    alerts += 1;
    const names = fresh.slice(0, 2).map((m) => m.displayName).join(', ');
    batch.set(doc(db, 'notifications', `ss_${uid}_${s.id}_${dayKey()}`), {
      userId: uid,
      actorId: uid,
      type: 'saved_search',
      title: `New match for ${s.name}`.slice(0, 120),
      body: `${fresh.length === 1 ? '1 new match fits' : `${fresh.length} new matches fit`} your saved search: ${names}${fresh.length > 2 ? '…' : ''}`.slice(0, 300),
      linkPath: '/discover',
      isRead: false,
      createdAt: serverTimestamp(),
    });
    return { ...s, seenIds: [...s.seenIds, ...fresh.map((m) => m.candidateUserId)].slice(-MAX_SEEN_IDS) };
  });
  if (alerts === 0) return 0;
  batch.set(doc(db, 'saved_searches', uid), {
    userId: uid,
    searches: updated,
    updatedAt: serverTimestamp(),
  });
  await batch.commit();
  return alerts;
}
