# C-06 Role-based access control with ownership checks

| | |
|---|---|
| Owner | A.M.A.D. Weerasinghe (225110A), Member 06 |
| Risk and policy | R-06 Elevation of Privilege, MC-TSP-06 |
| Threats | TM-06-01 to TM-06-04 |
| Diagram | [figure-6-rbac-misuse-case.drawio](figure-6-rbac-misuse-case.drawio) |

## Actors

- **Doctors and Medical Students:** manage their own profiles, CVs, applications, and private conversations.
- **Recruiters and Educational Institutes:** also review applicants and manage job or degree listings belonging to their organization.
- **Misuser (Low-Privileged User):** attempts to assign a privileged role, call another role's endpoints, read/modify another owner's records, or access another user's private conversation.

## Misuse cases and mitigations (Table 7)

| Misuse case | Use case threatened | Security use case | Threat | Implementation |
|---|---|---|---|---|
| MU-06-01 Assign self a privileged role | Register or update profile | Approved roles and immutable role | TM-06-01 | `UserController.ts` checks `userType` against an explicit allowlist (`Object.hasOwn` guard) and strips privilege fields; `UserModel.ts` marks `userType` `immutable: true`; `rejectRoleChange` middleware blocks role/privilege edits on `PUT /profile` with `403`. |
| MU-06-02 Invoke another role's function | Review applicants or manage listings | Server-side RBAC, deny by default | TM-06-02 | `src/middleware/requireRole.ts` enforces role allowlists on every protected route after `requireAuth` and returns `403` when the allowlist is empty or does not include the token's `userType`. |
| MU-06-03 Read or alter another owner's record | Manage CV or view application | Record-level ownership check | TM-06-03 | `src/services/accessControl.ts` and `src/services/fileAccess.ts` verify ownership on Doctor CVs, Medical Student CVs, job listings, job applications, degree listings, and degree applications. Cross-owner requests return `403` (or `404` on `/files/*` to preserve C-04 enumeration resistance). |
| MU-06-04 Access another conversation | Read private conversation | Check conversation membership | TM-06-04 | `src/Routes/MessageRoutes.ts` scopes all message reads and bulk clears to the signed-in user, validates ObjectIds, ignores any client-supplied `senderId` on `POST /messages` (forcing the token user), and checks `isConversationMember()` before deleting a message (`403`). `socketServer.ts` delivers messages only to the sender and receiver rooms. |

## Route role matrix

| Route prefix | Allowed roles | Ownership / scope rule |
|---|---|---|
| `/auth/*` | Public | Approved roles only on `POST /auth/register`; `userType` immutable after creation. |
| `/profile`, `/profile-photo`, `/users`, `/api`, `/JobSearch`, `/higherDegrees`, `/chat/upload` | All 4 roles | Profile writes/deletes scoped to `req.user.id`; `GET /profile/:userId` returns public fields only. |
| `/messages` | All 4 roles | Reads/deletes restricted to conversations involving `req.user.id`; `senderId` locked to token user. |
| `/files/cv` (POST) | `Doctor`, `MedicalStudent` | Stored under `req.user.id`. |
| `/files/cv/:userId`, `/files/applications/:id/cv`, `/files/chat/:filename` | All 4 roles | Enforced via `fileAccess.ts` (returns `404` when unauthorized). |
| `/CvdoctorUpdate/addDoctorCv`, `ReplaceCv/:id`, `updateCv/:id`, `deleteCv/:id` | `Doctor` | Owner `cv.userId === req.user.id`. |
| `/CvdoctorUpdate/getCvByUserId/:userId` | `Doctor`, `Recruiter` | Owning doctor, or recruiter who received an application from that doctor. |
| `/CvdoctorUpdate/viewDoctorsCv`, `getDoctorCv` | `Recruiter` | Recruiter candidate lookup. |
| `/medicalStudentCv` (POST, PUT, DELETE) | `MedicalStudent` | Owner `cv.userId === req.user.id`. |
| `/medicalStudentCv/:userId` (GET) | `MedicalStudent`, `Recruiter` | Owning student, or recruiter who received an application from that student. |
| `/JobPost/viewAllJobs`, `/JobPost/viewJobs/:id` | All 4 roles | Catalogue read. |
| `/JobPost/viewJobs`, `postJobs`, `updateJobs/:id`, `deleteJobs/:id` | `Recruiter` | Owning recruiter `job.recruiterId === req.user.id`. |
| `/JobApplication/addApplication`, `deleteApplication/:id`, `user/:userId`, `/:id` | `Doctor`, `MedicalStudent` | Owner `application.userId === req.user.id`. |
| `/JobApplication/getApplications` | `Recruiter` | Applications for the signed-in recruiter's jobs only. |
| `/JobApplication/getApplication/:id` | `Doctor`, `MedicalStudent`, `Recruiter` | Applicant or owning recruiter. |
| `/jobApplicationControl/*` | `Recruiter` | Applications for the signed-in recruiter's jobs only. |
| `/api/recruiter/candidates/*` | `Recruiter` | Recruiter-only candidate comparison and search. |
| `/degrees/viewDegrees`, `viewDegrees/:id`, `filters` | All 4 roles | `instituteOnly=true` requires `EducationalInstitute` and scopes to `instituteId === req.user.id`. |
| `/degrees/postDegree`, `updateDegree/:id`, `deleteDegree/:id` | `EducationalInstitute` | Owning institute `degree.instituteId === req.user.id`. |
| `/degreeApplications/apply` | `Doctor`, `MedicalStudent` | Stores `userId: req.user.id` and forces `status: 'Submitted'`. |
| `/viewDegreeApplications/view` | `EducationalInstitute` | Applications for degrees owned by `req.user.id` only. |

## Tests

Run `npm test` in `Backend`.

| File | Covers |
|---|---|
| `tests/c06-rbac-ownership.test.ts` | TM-06-01, TM-06-02, TM-06-03, TM-06-04 |

## Notes

- Existing `Degree` records created before `instituteId` was added have no owner ID and are denied on update/delete by default until backfilled with the owning institute's user ID.
- The backend test suite runs against an in-memory MongoDB instance with no live provider calls.
