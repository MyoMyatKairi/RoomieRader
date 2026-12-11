// Stands in for frontend/src/services/firebase.ts when the real app services run in tests.
// `db` is swapped per test user so one test can act as several members.
export let db;
export const auth = { currentUser: null };
export const googleProvider = {};
export function setDb(next) {
  db = next;
}
export const OperationType = {
  CREATE: 'create', UPDATE: 'update', DELETE: 'delete', LIST: 'list', GET: 'get', WRITE: 'write',
};
// Keep the real reason visible so a failing test says why.
export function handleFirestoreError(error, operationType, path) {
  throw new Error(`Firestore ${operationType} failed on ${path}: ${error instanceof Error ? error.message : error}`);
}
