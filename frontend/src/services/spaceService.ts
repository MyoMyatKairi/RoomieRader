import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  onSnapshot,
  serverTimestamp,
  setDoc,
  Timestamp,
  updateDoc,
  writeBatch,
  type Unsubscribe,
} from 'firebase/firestore';
import { db, handleFirestoreError, OperationType } from './firebase.ts';
import { DEFAULT_CHECKLIST, type SharedExpense } from '@shared/spaces.ts';

// A shared space is stored under the ID of the accepted connection between the two members.

export interface ChecklistItem {
  id: string;
  title: string;
  done: boolean;
  createdAt: number;
}

export interface SpaceContext {
  connectionId: string;
  status: string;
  otherUserId: string;
  otherName: string;
  otherAvatarUrl: string | null;
}

const toMillis = (v: unknown): number => (v instanceof Timestamp ? v.toMillis() : Date.now());
const newId = (prefix: string) => `${prefix}_${Math.random().toString(36).slice(2, 10)}${Date.now().toString(36)}`;

/** The connection and the other member's name, or null if this is not your connection. */
export async function fetchSpaceContext(connectionId: string, me: string): Promise<SpaceContext | null> {
  try {
    const conn = (await getDoc(doc(db, 'connection_requests', connectionId))).data();
    const members: string[] = Array.isArray(conn?.participantIds) ? conn.participantIds.map(String) : [];
    if (!conn || !members.includes(me)) return null;
    const otherUserId = members.find((id) => id !== me) ?? '';
    const other = (await getDoc(doc(db, 'profiles', otherUserId))).data();
    return {
      connectionId,
      status: String(conn.status),
      otherUserId,
      otherName: String(other?.displayName || 'Your roommate'),
      otherAvatarUrl: typeof other?.avatarUrl === 'string' && other.avatarUrl ? other.avatarUrl : null,
    };
  } catch (err) {
    // Someone else's connection: the database refuses the read. Treat it as "not yours".
    if (typeof err === 'object' && err && 'code' in err && (err as { code: string }).code === 'permission-denied') {
      return null;
    }
    handleFirestoreError(err, OperationType.GET, `connection_requests/${connectionId}`);
  }
}

export async function spaceExists(connectionId: string): Promise<boolean> {
  try {
    return (await getDoc(doc(db, 'spaces', connectionId))).exists();
  } catch (err) {
    handleFirestoreError(err, OperationType.GET, `spaces/${connectionId}`);
  }
}

/** Creates the space with the starter checklist in one step. */
export async function createSpace(connectionId: string, me: string, other: string): Promise<void> {
  try {
    const batch = writeBatch(db);
    batch.set(doc(db, 'spaces', connectionId), {
      participantIds: [me, other],
      createdBy: me,
      createdAt: serverTimestamp(),
    });
    for (const title of DEFAULT_CHECKLIST) {
      batch.set(doc(db, 'spaces', connectionId, 'checklist', newId('item')), {
        title,
        done: false,
        createdBy: me,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }
    await batch.commit();
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, `spaces/${connectionId}`);
  }
}

const starterOrder = (title: string) => {
  const i = (DEFAULT_CHECKLIST as readonly string[]).indexOf(title);
  return i === -1 ? DEFAULT_CHECKLIST.length : i;
};

export function subscribeChecklist(
  connectionId: string,
  onUpdate: (items: ChecklistItem[]) => void,
  onError: (error: Error) => void
): Unsubscribe {
  return onSnapshot(
    collection(db, 'spaces', connectionId, 'checklist'),
    (snap) =>
      onUpdate(
        snap.docs
          .map((d) => ({
            id: d.id,
            title: String(d.data().title),
            done: d.data().done === true,
            createdAt: toMillis(d.data().createdAt),
          }))
          // Starter items keep their order; your own items follow, oldest first.
          .sort((a, b) => starterOrder(a.title) - starterOrder(b.title) || a.createdAt - b.createdAt)
      ),
    onError
  );
}

export function subscribeExpenses(
  connectionId: string,
  onUpdate: (expenses: SharedExpense[]) => void,
  onError: (error: Error) => void
): Unsubscribe {
  return onSnapshot(
    collection(db, 'spaces', connectionId, 'expenses'),
    (snap) =>
      onUpdate(
        snap.docs
          .map((d) => ({
            id: d.id,
            title: String(d.data().title),
            amountSatang: Number(d.data().amountSatang),
            paidBy: String(d.data().paidBy),
            settled: d.data().settled === true,
            createdAt: new Date(toMillis(d.data().createdAt)).toISOString(),
            createdBy: String(d.data().createdBy),
          }))
          .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
      ),
    onError
  );
}

export async function addChecklistItem(connectionId: string, me: string, title: string): Promise<void> {
  const clean = title.trim().slice(0, 120);
  if (!clean) throw new Error('Write what needs to be done.');
  try {
    await setDoc(doc(db, 'spaces', connectionId, 'checklist', newId('item')), {
      title: clean,
      done: false,
      createdBy: me,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, `spaces/${connectionId}/checklist`);
  }
}

export async function setChecklistDone(connectionId: string, itemId: string, done: boolean): Promise<void> {
  try {
    await updateDoc(doc(db, 'spaces', connectionId, 'checklist', itemId), { done, updatedAt: serverTimestamp() });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `spaces/${connectionId}/checklist/${itemId}`);
  }
}

export async function deleteChecklistItem(connectionId: string, itemId: string): Promise<void> {
  try {
    await deleteDoc(doc(db, 'spaces', connectionId, 'checklist', itemId));
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, `spaces/${connectionId}/checklist/${itemId}`);
  }
}

export async function addExpense(
  connectionId: string,
  me: string,
  input: { title: string; amountSatang: number; paidBy: string }
): Promise<void> {
  const title = input.title.trim().slice(0, 80);
  if (!title) throw new Error('Write what the expense was for.');
  try {
    await setDoc(doc(db, 'spaces', connectionId, 'expenses', newId('exp')), {
      title,
      amountSatang: input.amountSatang,
      paidBy: input.paidBy,
      settled: false,
      createdBy: me,
      createdAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, `spaces/${connectionId}/expenses`);
  }
}

/** Marks every listed expense as paid back ("settle up"). */
export async function settleExpenses(connectionId: string, expenseIds: string[]): Promise<void> {
  try {
    const batch = writeBatch(db);
    for (const id of expenseIds) {
      batch.update(doc(db, 'spaces', connectionId, 'expenses', id), { settled: true });
    }
    await batch.commit();
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `spaces/${connectionId}/expenses`);
  }
}

export async function deleteExpense(connectionId: string, expenseId: string): Promise<void> {
  try {
    await deleteDoc(doc(db, 'spaces', connectionId, 'expenses', expenseId));
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, `spaces/${connectionId}/expenses/${expenseId}`);
  }
}
