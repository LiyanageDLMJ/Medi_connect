# C-03 Audit logging: Atlas setup

The backend writes audit entries to the `MediConnect.audit_logs` collection. Create this collection before deploying: MongoDB transactions cannot create it on first write. The application stores only actor ID and role, action, target ID, result, IP address, and server-generated UTC time.

## Database permissions

Use Atlas **Security → Database Access** to create custom roles and users:

1. Create a custom `auditWriter` role with only `insert` on `MediConnect.audit_logs`.
2. Create a custom `auditReviewer` role with only `find` on `MediConnect.audit_logs`.
3. Give the app principal its required permissions on application collections, plus `auditWriter`. Do not leave a database-wide `readWrite` grant that also permits editing or deleting `audit_logs`; enumerate the non-audit collections when defining the app role.
4. Give the review principal only `auditReviewer`. Do not expose an audit-log read route in the application.
5. Test the roles using separate users: app writes succeed but reads, updates, and deletes on `audit_logs` fail; reviewer reads succeed but writes fail.

The model also rejects updates and deletes in Mongoose. Atlas privileges are the enforcement boundary for operations that bypass the model.

## Storage alert

In Atlas, open **Project → Alerts → Add Alert**. Select the project's disk/storage utilization metric, set a threshold of **80%**, and notify the project owners/on-call recipients. Verify the alert is enabled and record its name and recipient in the viva evidence.

## Verification

Run `npm test` from `Backend`. The C-03 tests check event fields and UTC time, anonymous failed sign-ins, no sensitive request data in entries, rollback when an audit insert fails, and Mongoose edit/delete rejection. Atlas permission and alert checks must be demonstrated in the Atlas project; they cannot be verified from local tests.
