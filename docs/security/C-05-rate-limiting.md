# C-05 Rate limiting and resource quotas

| | |
|---|---|
| Owner | N.P.D.C. Karunarathna (225052V), Member 05 |
| Risk and policy | R-05 Denial of Service, MC-TSP-05 |
| Threats | TM-05-01 to TM-05-09 (MU-05-01 to MU-05-04) |

## What the control does

| Policy statement | Implementation |
|---|---|
| 1. Auth attempts capped at 10 per 15 min per address | `authLimiter` in `src/middleware/rateLimiters.ts` wraps `/auth/*` in `src/app.ts` using `express-rate-limit` with an identical `429` message for every account (`TM-05-01`, `TM-05-08`). |
| 2. Waiting period between password reset emails | `createResetToken()` in `src/services/passwordReset.ts` atomically enforces a 2-minute cooldown via the hidden `resetPasswordLastSentAt` field in `UserModel.ts`. Requests during cooldown skip sending and return the identical `200` message. |
| 3. 100 requests / 15 min and 30 uploads / hour per user | `apiLimiter` runs after `requireAuth` in `src/app.ts`; `uploadLimiter` (and `profileUploadLimiter` for multipart `PUT /profile`) guards all upload routes; `allowSocketMessage()` enforces 100 `send_message` events / 15 min per user in `src/socketServer.ts`. Quotas do not depend on role (`TM-05-09`) and no route exposes or resets counters (`TM-05-06`). |
| 4. Search text escaped and max 100 characters | `parseSearchTerm()` in `src/utils/queryGuards.ts` rejects non-strings and strings over 100 characters with `400`, and escapes regex metacharacters. Applied across job, degree, degree application, CV, candidate, and user searches. |
| 5. Results capped at 50 records per page | `parsePagination()` in `src/utils/queryGuards.ts` clamps `limit` to `1..50` and enforces `page >= 1`. Applied across list/search routes, including `GET /messages` and `GET /messages/latest` (aggregated). |
| 6. One file per upload; 5 MB CV/photo, 10 MB chat | `limits: { files: 1, fileSize }` enforced on `FileRoutes.ts` (5 MB), `profilePhotoUpload.ts` (5 MB), `multerConfig.ts` (5 MB CV and degree images), and `ChatUploadRoutes.ts` (8 MB — within the 10 MB policy ceiling and aligned with SonarQube S5693). `express.json` and `express.urlencoded` tightened to `1mb`. |

## Storage design

Counters are held in the API process memory inside trust boundary `TB1` (via `express-rate-limit`'s `MemoryStore` and a `Map` for Socket.IO). This avoids adding per-request database writes that could exhaust the free MongoDB Atlas operation budget during a flood. Counters reset on server restart; multi-instance deployments should move them to a shared store such as Redis.

## Tests

Run `npm test` in `Backend`:

- `tests/c05-rate-limiting.test.ts` covers `TM-05-01`, `TM-05-02`, `TM-05-03`, `TM-05-04`, `TM-05-06`, `TM-05-08`, and `TM-05-09`.
- `tests/c01-reset.test.ts`, `tests/c01-login.test.ts`, and `tests/c01-socket.test.ts` reset the in-memory limiters in `afterEach` so tests stay isolated.

## Residual risk

R-05 remains **Medium (2 x 3 = 6)** after treatment because application-level per-address and per-user limits cannot fully stop a distributed flood from many addresses (`TM-05-05`). Network-level DDoS protection is outside the current scope; sign-in failure monitoring under C-03 acts as the compensating control.
