# C-03 Audit logging: Atlas setup

The backend writes audit entries to the `MediConnect.audit_logs` collection. Create this collection before deploying: MongoDB transactions cannot create it on first write. The application stores only actor ID and role, action, target ID, result, IP address, and server-generated UTC time.

## Verified Atlas configuration (21 December 2026)

- `MediConnect.audit_logs` exists.
- `auditWriter` has only `insert` on `MediConnect.audit_logs`.
- `auditReviewer` has only `find` on `MediConnect.audit_logs`.
- `mediConnectAppData` grants the application’s normal CRUD and index permissions on the enumerated non-audit collections; it does not include `audit_logs`.
- `medi_connect_app` has only `mediConnectAppData` and `auditWriter`. A live Atlas check confirmed application reads and audit inserts succeed while audit reads, updates, and deletes are denied.
- `audit_reviewer` has only `auditReviewer`. A live check confirmed audit reads succeed while inserts, updates, and deletes are denied.

Live checks wrote non-sensitive `permissions_verification` entries and confirmed a failed sign-in is recorded as `anonymous` with a generic client response. These entries can be shown as viva evidence. The reviewer URI is kept only in the ignored local `Backend/.env.audit-reviewer`; never commit or share its password in chat.

The model also rejects updates and deletes in Mongoose. Atlas privileges are the enforcement boundary for operations that bypass the model. The application’s `Backend/.env` uses the scoped app account. Do not remove or rotate the project’s other broad database users without coordinating with their owners.

## Storage alert

An enabled Atlas alert named `Disk space % used on Data Partition above 80` sends email notifications to all project users. The existing 90% alert remains enabled as an additional threshold.

## Verification

Run `npm test` from `Backend`. The C-03 tests check event fields and UTC time, anonymous failed sign-ins, no sensitive request data in entries, rollback when an audit insert fails, and Mongoose edit/delete rejection. Atlas permission and alert checks must be demonstrated in the Atlas project; they cannot be verified from local tests.

Saved viva evidence: [backend test output](./evidence/C-03-backend-tests-2026-12-21.txt) and [Atlas verification](./evidence/C-03-atlas-verification-2026-12-21.txt).
