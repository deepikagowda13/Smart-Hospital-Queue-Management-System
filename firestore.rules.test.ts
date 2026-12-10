/**
 * Security Rules Verification Suite (Phase 0 Dirty Dozen Payloads)
 * Reference test suite covering adversarial write/read assertions against firestore.rules.
 */
export const dirtyDozenCases = [
  {
    name: '1. Identity Spoofing on BoardTicket',
    collection: 'board_tickets',
    expected: 'PERMISSION_DENIED',
    reason: 'ownerId !== request.auth.uid'
  },
  {
    name: '2. Shadow Field Injection (isPriorityOverride)',
    collection: 'board_tickets',
    expected: 'PERMISSION_DENIED',
    reason: 'keys().hasOnly rejects undeclared keys'
  },
  {
    name: '3. Unverified Admin Email Spoofing',
    collection: 'departments',
    expected: 'PERMISSION_DENIED',
    reason: 'isVerified requires email_verified == true'
  },
  {
    name: '4. PII Blanket List on tickets_private',
    collection: 'tickets_private',
    expected: 'PERMISSION_DENIED',
    reason: 'allow list enforces resource.data.ownerId == request.auth.uid || isAdmin()'
  },
  {
    name: '5. Cross-User Get on appointments',
    collection: 'appointments',
    expected: 'PERMISSION_DENIED',
    reason: 'allow get enforces existing().ownerId == request.auth.uid || isAdmin()'
  },
  {
    name: '6. Document ID Poisoning (>128 chars or invalid chars)',
    collection: 'board_tickets',
    expected: 'PERMISSION_DENIED',
    reason: 'isValidId enforces ^[a-zA-Z0-9_\\-]+$ and size <= 128'
  },
  {
    name: '7. Oversized Payload on triageNotes (>400 chars)',
    collection: 'tickets_private',
    expected: 'PERMISSION_DENIED',
    reason: 'isValidPrivateTicket enforces triageNotes.size() <= 400'
  },
  {
    name: '8. Orphaned Ticket Referencing Non-Existent Department',
    collection: 'board_tickets',
    expected: 'PERMISSION_DENIED',
    reason: 'exists(/databases/$(database)/documents/departments/$(incoming().departmentId))'
  },
  {
    name: '9. Patient Self-Promoting Ticket to in_service',
    collection: 'board_tickets',
    expected: 'PERMISSION_DENIED',
    reason: 'Non-admin update restricted to status: cancelled via affectedKeys().hasOnly'
  },
  {
    name: '10. Terminal State Reversal (completed -> waiting)',
    collection: 'board_tickets',
    expected: 'PERMISSION_DENIED',
    reason: 'Non-admin update requires existing().status in [waiting, called]'
  },
  {
    name: '11. Client Timestamp Forgery on createdAt',
    collection: 'appointments',
    expected: 'PERMISSION_DENIED',
    reason: 'createdAt == request.time required'
  },
  {
    name: '12. Self-Privilege Escalation on /admins/{uid}',
    collection: 'admins',
    expected: 'PERMISSION_DENIED',
    reason: 'Only existing isAdmin() can write admins collection'
  }
] as const;
