# RoomieMatch Firestore Security Specification

## 1. Data Invariants
1. **PII Isolation**: Private user emails and notification settings live exclusively in `/users/{userId}` and are readable only by the owner or an administrator. Public discovery profiles in `/profiles/{userId}` contain zero email or contact PII.
2. **Admin Role Integrity**: Users cannot self-assign admin privileges. Administrator verification requires `email_verified == true` and an existing `/admins/{uid}` document. No email address grants admin by itself; the first admin document is created once outside the app (Firebase console or Admin SDK).
3. **Questionnaire Immutability for Members**: Only administrators can create, modify, or deactivate `/question_categories` and `/questions`.
4. **Connection State Machine & Atomicity**: A connection request cannot target oneself, must start in `status == 'pending'`, locks permanently once terminal (`accepted`, `rejected`, `cancelled`), and transitioning to `accepted` requires atomically creating the paired `/conversations/{conversationId}` document in the same batch (`existsAfter`).
5. **Master Gate Chat Isolation**: Messages in `/conversations/{conversationId}/messages/{messageId}` require parent conversation participant membership via `get()`, enforce immutable message creation, and forbid arbitrary updates or deletes.
6. **Temporal & Structural Integrity**: Every document enforces strict `keys().hasAll(...) && keys().hasOnly(...)`, explicit `.size()` bounds on every string and array, `isValidId()` on single-document path IDs, and server-verified `request.time` timestamps.

## 2. The "Dirty Dozen" Attack Payloads (All Must Return PERMISSION_DENIED)
1. **PII Blanket Read**: Non-owner `userB` attempts `get(/users/userA)` -> DENIED.
2. **Shadow Field Injection**: `userA` updates `/profiles/userA` adding ghost field `isAdmin: true` -> DENIED by `affectedKeys().hasOnly(...)` and `isValidPublicProfile()`.
3. **Self-Suspended Bypass**: `userA` creates `/profiles/userA` with `status: 'suspended'` or updates `status` directly -> DENIED.
4. **Admin Email Spoof**: A user whose token carries the owner's email (verified or not) but has no `/admins/{uid}` document attempts to edit `/question_categories/cat1` -> DENIED. An unverified user who does have an `/admins/{uid}` document is also DENIED.
5. **Self-Connection Request**: `userA` creates `/connection_requests/req1` with `senderId: userA, receiverId: userA` -> DENIED.
6. **State Shortcutting**: `userA` creates `/connection_requests/req1` directly with `status: 'accepted'` -> DENIED.
7. **Terminal State Overwrite**: `userB` attempts to change an already `rejected` connection request back to `accepted` -> DENIED.
8. **Orphaned Acceptance (No Conversation)**: `userB` updates `connection_requests/req1` to `status: 'accepted'` without atomically creating `/conversations/{conversationId}` -> DENIED by `existsAfter()`.
9. **Unauthorized Chat Eavesdropping**: `userC` (non-participant) attempts `get` or `list` on `/conversations/conv1/messages` -> DENIED by Master Gate `get()` on parent conversation.
10. **Sender Spoofing in Chat**: `userA` writes to `/conversations/conv1/messages/m1` with `senderId: userB` -> DENIED.
11. **Denial-of-Wallet ID Poisoning**: `userA` writes to `/favorites/<200-char-invalid-id>` -> DENIED by `isValidId()`.
12. **Client Timestamp Forgery**: `userA` creates a message or report with a forged past `createdAt` instead of `request.time` -> DENIED.

## 3. Automated tests
Run `npm run test:rules` from the repo root (Firestore emulator, Java 21+).
- `backend/tests/dirty-dozen.test.mjs`: payloads 1-12 above, each with a positive control.
- `backend/tests/admin.test.mjs`: admin comes only from `/admins/{uid}`; spoofed email, unverified admin and self-grant are denied.
- `backend/tests/premium.test.mjs`: subscriptions, payment price/slip checks, plan limits and usage counters.
