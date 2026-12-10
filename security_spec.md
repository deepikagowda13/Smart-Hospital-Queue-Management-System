# Security Specification — MedFlow Hospital Queue System

## 1. Data Invariants
1. **Zero PII on Public Waiting Room Board**: `board_tickets` must never store patient names, phone numbers, email addresses, or clinical symptom notes. All PII lives strictly in `tickets_private` and `appointments`.
2. **Owner & Staff Isolation on PII**: `tickets_private` and `appointments` can only be read or listed by their creator (`ownerId == request.auth.uid`) or verified hospital staff (`isAdmin()`).
3. **Referential Integrity**: Every `board_tickets` and `appointments` creation verifies the referenced `departmentId` exists in `/departments/{departmentId}`. Every `tickets_private` creation verifies atomic existence of its sibling `board_tickets/{ticketId}` via `existsAfter`.
4. **Immutable Ownership & Timestamps**: `ownerId` and `createdAt` cannot be modified after creation. `createdAt` and `updatedAt` must equal `request.time`.
5. **Terminal State Locking**: Once a `board_tickets` document reaches `completed` or `cancelled`, non-admin users cannot transition it back to active states. Once an `appointments` document reaches `cancelled`, non-admin users cannot re-open it.
6. **Verified Identity**: All writes require `request.auth != null` and `request.auth.token.email_verified == true`.
7. **Strict Schema Enforcement**: Every write is validated by `isValid*` helpers checking exact `keys().hasAll(...)`, `keys().hasOnly(...)`, types, max string lengths, and regex ID patterns.

## 2. The "Dirty Dozen" Attack Payloads
1. **Identity Spoofing on Ticket**: Non-admin user creates `board_tickets/t1` with `ownerId: "victim-uid"` -> Rejected (`ownerId == request.auth.uid`).
2. **Shadow Field Injection**: User creates `board_tickets/t1` adding ghost field `isPriorityOverride: true` -> Rejected (`hasOnly` check).
3. **Unverified Email Spoofing**: User with `email: "d58940848@gmail.com"` and `email_verified: false` tries to call next patient -> Rejected (`email_verified == true`).
4. **PII Blanket Read**: Non-owner user queries `tickets_private` with `list` -> Rejected (`resource.data.ownerId == request.auth.uid || isAdmin()`).
5. **PII Direct Get**: Non-owner user executes `getDoc(doc(db, 'tickets_private/t1'))` -> Rejected (`existing().ownerId == request.auth.uid || isAdmin()`).
6. **ID Poisoning**: Attacker creates document with 500-char ID or `/` / `$` characters -> Rejected (`isValidId(ticketId)`).
7. **Resource Exhaustion (1MB String)**: Attacker sets `triageNotes` to 50,000 characters -> Rejected (`triageNotes.size() <= 400`).
8. **Orphaned Ticket**: User creates ticket referencing non-existent `departmentId: "fake_dept"` -> Rejected (`exists(/databases/$(database)/documents/departments/...)`).
9. **State Shortcutting / Unauthorized Call**: Patient tries to update their own `board_tickets` status to `in_service` or `assignedRoom: "Room 1"` -> Rejected (non-admin can only cancel their own waiting ticket).
10. **Terminal State Reversal**: Patient attempts to update a `completed` ticket back to `waiting` -> Rejected (`existing().status in ['waiting', 'called']`).
11. **Timestamp Forgery**: Client submits custom past `createdAt` timestamp instead of `serverTimestamp()` -> Rejected (`incoming().createdAt == request.time`).
12. **Self-Privilege Escalation**: Authenticated user creates `/admins/{theirUid}` -> Rejected (only existing `isAdmin()` can write `/admins/{uid}`).
