# ValuBridge 409A Security Specification (Phase 0 TDD)

## 1. Data Invariants
- Every corporate document belongs to a parent `/organizations/{orgId}` whose `ownerId` or `/members/{userId}` document governs access.
- Document IDs (`orgId`, `userId`, `valuationId`, `assetId`, `scheduleId`, `filingId`, `patentId`, `logId`) must match `^[a-zA-Z0-9_-]+$` and be <= 128 chars.
- Timestamps (`createdAt`, `updatedAt`) are validated strictly against `request.time`.
- `ValuationRun` documents in `FINALIZED` status are immutable for non-admin users.
- `AuditLog` documents are strictly append-only (`allow update, delete: if false;`).
- `stripe_events` are strictly server/backend-only (`allow read, write: if false;`).
- `TaxFiling3921` records never store plaintext SSNs and are restricted to org owners/admins/auditors.

## 2. Dirty Dozen Attack Payloads (Expected: PERMISSION_DENIED)
1. Unauthenticated read/write to `/organizations/org1/valuations/val1`.
2. Unverified email (`email_verified: false`) attempting to create an organization.
3. Cross-tenant read/create into `/organizations/orgB/valuations/val1` by a user belonging only to `orgA`.
4. Shadow field injection (`isVerified: true`) on `Organization` or `ValuationRun` creation.
5. Oversized ID poisoning (`orgId` of 1,500 chars or invalid characters `../admin`).
6. Client-spoofed `createdBy` or `ownerId` (`createdBy != request.auth.uid`).
7. Self-assigned privilege escalation creating `/admins/{uid}` or `/organizations/{orgId}/members/{uid}` with `role: 'admin'` by non-owner.
8. Updating a `FINALIZED` `ValuationRun` by a non-admin user.
9. Updating or deleting an `AuditLog` entry (`update, delete` must fail even for admins).
10. Client-forged timestamps (`createdAt != request.time`).
11. Unbounded string injection (`appraiserNotes` > 2000 chars or `title` > 300 chars).
12. Blanket `list` scraping across `/organizations/{orgId}/valuations` by an unauthenticated or non-owner/non-creator user.
