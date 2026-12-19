# C-04 Secrets and sensitive data protection

| | |
|---|---|
| Owner | D.L.M.J. Liyanage (225064J), Member 04 |
| Risk and policy | R-04 Information Disclosure, MC-TSP-04 |
| Threats | TM-04-01 to TM-04-04, TM-04-08, TM-04-09 |

## Running the backend

1. In `Backend`, copy `.env.example` to `.env` and fill in every required value.
2. Run `npm install`, then `npm start`.

Email is optional. Without `EMAIL_USER` and `EMAIL_PASS` the server runs, but "forgot password" is switched off.

The server stops at start-up if a required setting is missing. The message names the setting and never prints its value.

Share `.env` values privately between members. Never commit them or paste them into an issue or pull request.

## What the control does

| Policy statement | Implementation |
|---|---|
| 1. No secrets in code, no start without them | `src/Config/env.ts` is the only file that reads the environment. The frontend holds no keys. |
| 2. Committed credentials are changed | See "Changing the exposed credentials" below. |
| 3. No password or reset data in replies | The three fields are hidden by default in `UserModel.ts`. A filter in `src/utils/sensitiveFields.ts` also removes them from every JSON reply. Other users' profiles leave out email, age and phone number. |
| 4. No public links to uploads | `/uploads` is no longer public. `src/Routes/FileRoutes.ts` checks the token and the ownership rule, then sends the file as a download. CVs go through the backend to a private bucket. |
| 5. TLS 1.2 or later and security headers | Helmet headers on every reply. In production the server needs a certificate or an HTTPS proxy, and it refuses plain HTTP requests. |
| 6. Generic errors | `src/middleware/errorHandler.ts` and the controllers send a generic message. Details go to the server log only. |

## Changing the exposed credentials

The old values are in the public Git history, so deleting them from the code is not enough. Each one must be changed at the provider.

| Credential | Where to change it | Date changed | Old one rejected |
|---|---|---|---|
| MongoDB Atlas user password | Atlas > Database Access > Edit user | | |
| Supabase database password and API keys | New project, or Project Settings > Database and API Keys | | |
| Cloudinary API secret (two different values in history) | No longer used. Disable the old keys in Cloudinary > Settings > API Keys | | |
| JWT signing secret | New random value in `.env`. Everyone has to sign in again. | | |

All uploads to the cloud now go to Supabase. Run `npm run setup:storage` once for a new project. It creates `cvdata` (private, for CVs) and `profile-photos` (public, because other users see the photos).

## Tests

Run `npm test` in `Backend`. The tests use a temporary in-memory MongoDB and contact no real service. The first run downloads MongoDB once.

| File | Covers |
|---|---|
| `tests/c04-secrets.test.ts` | TM-04-01, TM-04-08 |
| `tests/c04-responses.test.ts` | TM-04-02, TM-04-04 |
| `tests/c04-files.test.ts` | TM-04-03, TM-04-09 |

## For the other members

- **Member 01 (C-01):** `src/middleware/requireAuth.ts` checks the token and sets `req.user` to `{ id, userType }`. It is used only on the file routes so far. `/profile` still uses the mock sign-in. Until messages are tied to the token, a sender ID in a message can be forged.
- **Member 02 (C-02):** uploads are still checked by declared type only, not by file content.
- **Member 03 (C-03):** downloads, denials and credential changes are not audited yet (TM-04-07).
- **Member 06 (C-06):** the file ownership rules are in `src/services/fileAccess.ts`.

## Known limits

- Chat images and profile photos uploaded before this change still use public Cloudinary links.
- Old CV and upload files remain in the Git history of the public repository.
