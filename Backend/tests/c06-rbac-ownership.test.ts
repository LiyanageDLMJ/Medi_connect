import request from 'supertest';
import { Types } from 'mongoose';
import app from '../src/app';
import MedicalStudent from '../src/models/MedicalStudentModel';
import EducationalInstitute from '../src/models/EducationalInstituteModel';
import CvDoctorUpdate from '../src/models/CvUpdate';
import MedicalStudentCv from '../src/models/MedicalStudentCv';
import Degree from '../src/models/Degree';
import DegreeApplication from '../src/models/DegreeApplication';
import Job from '../src/models/Job';
import JobApplication from '../src/models/JobApplication';
import Message from '../src/models/MessageModel';
import { requireRole } from '../src/middleware/requireRole';
import {
  bearer,
  clearDatabase,
  createApplication,
  createDoctor,
  createJob,
  createRecruiter,
  HASH,
  startDatabase,
  stopDatabase,
  User,
} from './helpers';

let seq = 0;

const createStudent = (fields = {}): Promise<any> =>
  MedicalStudent.create({
    name: 'Test Student',
    email: `student${++seq}@example.com`,
    password: HASH,
    currentInstitute: 'Colombo Med',
    yearOfStudy: 3,
    fieldOfStudy: 'Medicine',
    ...fields,
  });

const createInstitute = (fields = {}): Promise<any> =>
  EducationalInstitute.create({
    name: `Institute ${++seq}`,
    instituteName: `Institute ${seq}`,
    email: `institute${seq}@example.com`,
    password: HASH,
    instituteType: 'medical_college',
    accreditation: 'UGC',
    establishedYear: 1990,
    ...fields,
  });

const createDoctorCv = (userId: unknown) =>
  CvDoctorUpdate.create({
    yourName: 'Dr Test',
    professionalTitle: 'MD',
    currentLocation: 'Colombo',
    careerSummary: 'Summary',
    contactPhone: '0770000000',
    contactEmail: 'doc@example.com',
    medicalDegree: 'MBBS',
    university: 'UOC',
    specialization: 'Cardiology',
    experience: '5 years',
    medicalLicenseNumber: 'ML-123',
    medicalLicenseIssuer: 'SLMC',
    jobTitle: 'Physician',
    hospitalInstitution: 'General Hospital',
    employmentPeriod: '2020-2025',
    resumeRawUrl: 'https://example-project.supabase.co/storage/v1/object/cvdata/x/cv.pdf',
    userId: userId as Types.ObjectId,
  });

const createStudentCv = (userId: unknown) =>
  MedicalStudentCv.create({
    userId: userId as Types.ObjectId,
    fullName: 'Student Test',
    email: 'student@example.com',
    phone: '0770000001',
    location: 'Kandy',
    degree: 'MBBS',
    university: 'UOP',
    graduationYear: 2027,
    specialization: 'Surgery',
    experienceYears: 1,
    resumeRawUrl: 'https://example-project.supabase.co/storage/v1/object/cvdata/x/student.pdf',
  });

const futureDate = () => new Date(Date.now() + 30 * 24 * 60 * 60 * 1000);

const createDegree = (instituteId: string, name = 'MSc Cardiology') =>
  Degree.create({
    degreeName: name,
    institution: 'Test University',
    instituteId,
    status: 'Open',
    mode: 'Online',
    applicationDeadline: futureDate(),
    duration: '2 years',
    tuitionFee: '$10000',
  });

beforeAll(startDatabase, 600000);
afterEach(async () => {
  await Degree.deleteMany({});
  await DegreeApplication.deleteMany({});
  await clearDatabase();
});
afterAll(stopDatabase);

describe('TM-06-01 approved roles and immutable role', () => {
  const baseRegistration = {
    email: 'candidate@example.com',
    password: 'Kandy-Lake-47',
    confirmPassword: 'Kandy-Lake-47',
    name: 'Role Tester',
    profession: 'Physician',
    specialty: 'Cardiology',
    location: 'Colombo',
    higherEducation: 'yes',
  };

  it.each(['Admin', 'SuperAdmin', 'admin', 'root', 'constructor', 'toString', '__proto__'])(
    'rejects unapproved role "%s" at registration',
    async (userType) => {
      await request(app)
        .post('/auth/register')
        .send({ ...baseRegistration, userType })
        .expect(400);
      expect(await User.countDocuments()).toBe(0);
    }
  );

  it('ignores injected privilege fields at registration', async () => {
    const res = await request(app)
      .post('/auth/register')
      .send({
        ...baseRegistration,
        userType: 'doctor',
        role: 'Admin',
        isAdmin: true,
        permissions: ['*'],
        privileges: ['all'],
      })
      .expect(201);

    expect(res.body.user.userType).toBe('Doctor');
    const saved = await User.findById(res.body.user.id).lean();
    expect(saved?.userType).toBe('Doctor');
    expect((saved as any)?.isAdmin).toBeUndefined();
    expect((saved as any)?.role).toBeUndefined();
    expect((saved as any)?.permissions).toBeUndefined();
  });

  it.each([
    { userType: 'Recruiter' },
    { role: 'Admin' },
    { isAdmin: true },
    { permissions: ['*'] },
  ])('rejects profile updates attempting to change role or privileges: %j', async (payload) => {
    const doctor = await createDoctor();
    await request(app)
      .put('/profile')
      .set('Authorization', bearer(doctor))
      .send(payload)
      .expect(403);

    const fresh = await User.findById(doctor._id).lean();
    expect(fresh?.userType).toBe('Doctor');
  });

  it('keeps userType immutable at the Mongoose schema level', async () => {
    const doctor = await createDoctor();
    await User.findByIdAndUpdate(doctor._id, { userType: 'Recruiter' });
    const afterUpdate = await User.findById(doctor._id).lean();
    expect(afterUpdate?.userType).toBe('Doctor');

    const doc = await User.findById(doctor._id);
    doc!.userType = 'EducationalInstitute';
    await expect(doc!.save()).rejects.toThrow();
    const afterSave = await User.findById(doctor._id).lean();
    expect(afterSave?.userType).toBe('Doctor');
  });
});

describe('TM-06-02 server-side RBAC, deny by default', () => {
  it('requireRole with empty allowlist denies by default', () => {
    const res = { status: jest.fn().mockReturnThis(), json: jest.fn().mockReturnThis() };
    const next = jest.fn();
    requireRole()({ user: { id: '507f1f77bcf86cd799439011', userType: 'Doctor' } } as any, res as any, next);
    expect(res.status).toHaveBeenCalledWith(403);
    expect(next).not.toHaveBeenCalled();
  });

  it('blocks Doctors and Medical Students from Recruiter functions', async () => {
    const [doctor, student] = [await createDoctor(), await createStudent()];
    const fakeId = new Types.ObjectId();

    for (const user of [doctor, student]) {
      const auth = bearer(user);
      await request(app).get('/JobPost/viewJobs').set('Authorization', auth).expect(403);
      await request(app).post('/JobPost/postJobs').set('Authorization', auth).send({}).expect(403);
      await request(app).put(`/JobPost/updateJobs/${fakeId}`).set('Authorization', auth).send({}).expect(403);
      await request(app).delete(`/JobPost/deleteJobs/${fakeId}`).set('Authorization', auth).expect(403);
      await request(app).get('/jobApplicationControl/getApplications').set('Authorization', auth).expect(403);
      await request(app).patch(`/jobApplicationControl/markAsViewed/${fakeId}`).set('Authorization', auth).expect(403);
      await request(app).patch(`/jobApplicationControl/updateStatus/${fakeId}`).set('Authorization', auth).send({ status: 'offer' }).expect(403);
      await request(app).get('/api/recruiter/candidates').set('Authorization', auth).expect(403);
      await request(app).get('/JobApplication/getApplications').set('Authorization', auth).expect(403);
      await request(app).get('/CvdoctorUpdate/viewDoctorsCv?yourName=Dr').set('Authorization', auth).expect(403);
      await request(app).get('/CvdoctorUpdate/getDoctorCv?yourName=Dr').set('Authorization', auth).expect(403);
    }
  });

  it('blocks non-EducationalInstitute roles from degree management and applicant review', async () => {
    const [doctor, student, recruiter] = [await createDoctor(), await createStudent(), await createRecruiter()];
    const fakeId = new Types.ObjectId();

    for (const user of [doctor, student, recruiter]) {
      const auth = bearer(user);
      await request(app).post('/degrees/postDegree').set('Authorization', auth).send({}).expect(403);
      await request(app).put(`/degrees/updateDegree/${fakeId}`).set('Authorization', auth).send({}).expect(403);
      await request(app).delete(`/degrees/deleteDegree/${fakeId}`).set('Authorization', auth).expect(403);
      await request(app).get('/viewDegreeApplications/view').set('Authorization', auth).expect(403);
      await request(app).get('/degrees/viewDegrees?instituteOnly=true').set('Authorization', auth).expect(403);
    }
  });

  it('blocks Recruiters and Educational Institutes from candidate-only actions', async () => {
    const [recruiter, institute] = [await createRecruiter(), await createInstitute()];
    const fakeId = new Types.ObjectId();

    for (const user of [recruiter, institute]) {
      const auth = bearer(user);
      await request(app).post('/JobApplication/addApplication').set('Authorization', auth).send({}).expect(403);
      await request(app).delete(`/JobApplication/deleteApplication/${fakeId}`).set('Authorization', auth).expect(403);
      await request(app).get(`/JobApplication/user/${user._id}`).set('Authorization', auth).expect(403);
      await request(app).post('/degreeApplications/apply').set('Authorization', auth).send({}).expect(403);
      await request(app).post('/files/cv').set('Authorization', auth).attach('cv', Buffer.from('%PDF-1.4'), 'cv.pdf').expect(403);
      await request(app).post('/CvdoctorUpdate/addDoctorCv').set('Authorization', auth).send({}).expect(403);
      await request(app).post('/medicalStudentCv').set('Authorization', auth).send({}).expect(403);
    }
  });

  it('keeps Doctor CV and Medical Student CV routes restricted to their matching role', async () => {
    const [doctor, student] = [await createDoctor(), await createStudent()];
    await request(app).post('/medicalStudentCv').set('Authorization', bearer(doctor)).send({}).expect(403);
    await request(app).get(`/medicalStudentCv/${student._id}`).set('Authorization', bearer(doctor)).expect(403);
    await request(app).post('/CvdoctorUpdate/addDoctorCv').set('Authorization', bearer(student)).send({}).expect(403);
    await request(app).get(`/CvdoctorUpdate/getCvByUserId/${doctor._id}`).set('Authorization', bearer(student)).expect(403);
  });
});

describe('TM-06-03 record-level ownership checks', () => {
  it('allows only the owning Doctor to read, modify, or delete their CV', async () => {
    const [owner, otherDoctor] = [await createDoctor(), await createDoctor()];
    const cv = await createDoctorCv(owner._id);

    await request(app).get(`/CvdoctorUpdate/getCvByUserId/${owner._id}`).set('Authorization', bearer(otherDoctor)).expect(403);
    await request(app).put(`/CvdoctorUpdate/ReplaceCv/${cv._id}`).set('Authorization', bearer(otherDoctor)).send({ yourName: 'Hacked' }).expect(403);
    await request(app).patch(`/CvdoctorUpdate/updateCv/${cv._id}`).set('Authorization', bearer(otherDoctor)).send({ yourName: 'Hacked' }).expect(403);
    await request(app).delete(`/CvdoctorUpdate/deleteCv/${cv._id}`).set('Authorization', bearer(otherDoctor)).expect(403);

    expect((await CvDoctorUpdate.findById(cv._id))?.yourName).toBe('Dr Test');
    await request(app).get(`/CvdoctorUpdate/getCvByUserId/${owner._id}`).set('Authorization', bearer(owner)).expect(200);
    await request(app)
      .put(`/CvdoctorUpdate/ReplaceCv/${cv._id}`)
      .set('Authorization', bearer(owner))
      .send({ ...cv.toObject(), yourName: 'Dr Replaced', userId: String(otherDoctor._id) })
      .expect(200);
    expect((await CvDoctorUpdate.findById(cv._id))?.yourName).toBe('Dr Replaced');
    await request(app).patch(`/CvdoctorUpdate/updateCv/${cv._id}`).set('Authorization', bearer(owner)).send({ yourName: 'Dr Updated', userId: String(otherDoctor._id) }).expect(200);
    expect(String((await CvDoctorUpdate.findById(cv._id))?.userId)).toBe(String(owner._id));

    const storageHost = process.env.APPROVED_STORAGE_HOST
      ?? new URL(process.env.SUPABASE_URL ?? 'https://example-project.supabase.co').hostname;
    const fetchMock = jest.spyOn(globalThis, 'fetch').mockResolvedValue(
      new Response(Buffer.from('%PDF-1.4 test file'), { status: 200 }),
    );
    try {
      const created = await request(app)
        .post('/CvdoctorUpdate/addDoctorCv')
        .set('Authorization', bearer(owner))
        .send({
          resumeRawUrl: `https://${storageHost}/storage/v1/object/cvdata/x/created.pdf`,
          yourName: 'Dr Created',
          professionalTitle: 'MD',
          currentLocation: 'Colombo',
          careerSummary: 'Summary',
          contactPhone: '0770000000',
          contactEmail: 'created@example.com',
          medicalDegree: 'MBBS',
          university: 'UOC',
          specialization: 'Cardiology',
          experience: '5 years',
          medicalLicenseNumber: 'ML-456',
          medicalLicenseIssuer: 'SLMC',
          jobTitle: 'Physician',
          hospitalInstitution: 'General Hospital',
          employmentPeriod: '2020-2025',
          certificationInput: 'not-json',
          userId: String(otherDoctor._id),
        })
        .expect(201);
      expect(String(created.body.data.userId)).toBe(String(owner._id));
    } finally {
      fetchMock.mockRestore();
    }
  });

  it('finds legacy Doctor CV records by the owner email when they have no userId', async () => {
    const owner = await createDoctor();
    const cv = await createDoctorCv(owner._id);
    await CvDoctorUpdate.updateOne(
      { _id: cv._id },
      { $unset: { userId: 1 }, $set: { contactEmail: owner.email } },
    );

    const response = await request(app)
      .get(`/CvdoctorUpdate/getCvByUserId/${owner._id}`)
      .set('Authorization', bearer(owner))
      .expect(200);
    expect(response.body.cvData.contactEmail).toBe(owner.email);
  });

  it('allows only the owning Medical Student (or applied Recruiter) to read, and only owner to alter CV', async () => {
    const [owner, otherStudent, recruiter, otherRecruiter] = [
      await createStudent(),
      await createStudent(),
      await createRecruiter(),
      await createRecruiter(),
    ];
    const cv = await createStudentCv(owner._id);
    const job = await createJob(recruiter._id);
    await createApplication(owner._id, job._id, 'uploads/cv.pdf');

    await request(app).get(`/medicalStudentCv/${owner._id}`).set('Authorization', bearer(otherStudent)).expect(403);
    await request(app).get(`/medicalStudentCv/${owner._id}`).set('Authorization', bearer(otherRecruiter)).expect(403);
    await request(app).put(`/medicalStudentCv/${cv._id}`).set('Authorization', bearer(otherStudent)).send({ fullName: 'Hacked' }).expect(403);
    await request(app).delete(`/medicalStudentCv/${cv._id}`).set('Authorization', bearer(otherStudent)).expect(403);

    await request(app).get(`/medicalStudentCv/${owner._id}`).set('Authorization', bearer(owner)).expect(200);
    await request(app).get(`/medicalStudentCv/${owner._id}`).set('Authorization', bearer(recruiter)).expect(200);
    await request(app)
      .put(`/medicalStudentCv/${cv._id}`)
      .set('Authorization', bearer(owner))
      .send({ fullName: 'Updated Student', userId: String(otherStudent._id) })
      .expect(200);
    expect((await MedicalStudentCv.findById(cv._id))?.fullName).toBe('Updated Student');
    expect(String((await MedicalStudentCv.findById(cv._id))?.userId)).toBe(String(owner._id));
    await request(app).delete(`/medicalStudentCv/${cv._id}`).set('Authorization', bearer(owner)).expect(200);
  });

  it('creates a Medical Student CV for the signed-in owner after validating its stored PDF', async () => {
    const owner = await createStudent();
    const fetchMock = jest.spyOn(globalThis, 'fetch').mockResolvedValue(
      new Response(Buffer.from('%PDF-1.4 test file'), { status: 200 }),
    );

    try {
      const response = await request(app)
        .post('/medicalStudentCv')
        .set('Authorization', bearer(owner))
        .send({
          userId: String(owner._id),
          data: {
            fullName: 'Student Test',
            email: 'student@example.com',
            phone: '0770000001',
            location: 'Kandy',
            degree: 'MBBS',
            university: 'UOP',
            graduationYear: 2027,
            specialization: 'Surgery',
            experienceYears: 1,
            resumeRawUrl: 'https://example-project.supabase.co/storage/v1/object/cvdata/x/student.pdf',
          },
        })
        .expect(201);

      expect(String(response.body.cv.userId)).toBe(String(owner._id));
      expect((await MedicalStudentCv.findOne({ userId: owner._id }))?.fullName).toBe('Student Test');
    } finally {
      fetchMock.mockRestore();
    }
  });

  it('isolates job listings and applications between Recruiters', async () => {
    const [recruiterA, recruiterB, applicant] = [await createRecruiter(), await createRecruiter(), await createDoctor()];
    const jobA = await createJob(recruiterA._id);
    const jobB = await createJob(recruiterB._id);
    const appA = await createApplication(applicant._id, jobA._id, 'uploads/a.pdf');

    await request(app).put(`/JobPost/updateJobs/${jobA.jobId}`).set('Authorization', bearer(recruiterB)).send({ title: 'Stolen' }).expect(403);
    await request(app).delete(`/JobPost/deleteJobs/${jobA._id}`).set('Authorization', bearer(recruiterB)).expect(403);

    const listB = await request(app).get('/JobPost/viewJobs').set('Authorization', bearer(recruiterB)).expect(200);
    expect(listB.body.map((j: any) => String(j._id))).toEqual([String(jobB._id)]);

    // Ownership transfer attempt is ignored
    await request(app)
      .put(`/JobPost/updateJobs/${jobA.jobId}`)
      .set('Authorization', bearer(recruiterA))
      .send({ title: 'Updated', recruiterId: String(recruiterB._id) })
      .expect(200);
    expect((await Job.findById(jobA._id))?.recruiterId).toBe(String(recruiterA._id));

    // Recruiter B cannot access or change applications for Recruiter A's job
    const appsB = await request(app).get('/JobApplication/getApplications').set('Authorization', bearer(recruiterB)).expect(200);
    expect(appsB.body).toEqual([]);
    await request(app).get(`/JobApplication/getApplication/${appA._id}`).set('Authorization', bearer(recruiterB)).expect(403);
    await request(app).patch(`/jobApplicationControl/markAsViewed/${appA._id}`).set('Authorization', bearer(recruiterB)).expect(403);
    await request(app).patch(`/jobApplicationControl/updateStatus/${appA._id}`).set('Authorization', bearer(recruiterB)).send({ status: 'rejected' }).expect(403);

    // Owning Recruiter A can access and update status
    await request(app).get(`/JobApplication/getApplication/${appA._id}`).set('Authorization', bearer(recruiterA)).expect(200);
    await request(app).patch(`/jobApplicationControl/markAsViewed/${appA._id}`).set('Authorization', bearer(recruiterA)).expect(200);
    await request(app).patch(`/jobApplicationControl/updateStatus/${appA._id}`).set('Authorization', bearer(recruiterA)).send({ status: 'in-review' }).expect(200);
    await request(app).delete(`/JobPost/deleteJobs/${jobA._id}`).set('Authorization', bearer(recruiterA)).expect(200);
    expect(await Job.findById(jobA._id)).toBeNull();
  });

  it('prevents a candidate from reading or deleting another candidate’s job application', async () => {
    const [owner, stranger, recruiter] = [await createDoctor(), await createDoctor(), await createRecruiter()];
    const job = await createJob(recruiter._id);
    const application = await createApplication(owner._id, job._id, 'uploads/a.pdf');

    await request(app).get(`/JobApplication/user/${owner._id}`).set('Authorization', bearer(stranger)).expect(403);
    await request(app).get(`/JobApplication/getApplication/${application._id}`).set('Authorization', bearer(stranger)).expect(403);
    await request(app).delete(`/JobApplication/deleteApplication/${application._id}`).set('Authorization', bearer(stranger)).expect(403);
    expect(await JobApplication.findById(application._id)).not.toBeNull();

    await request(app).get(`/JobApplication/user/${owner._id}`).set('Authorization', bearer(owner)).expect(200);
    await request(app).delete(`/JobApplication/deleteApplication/${application._id}`).set('Authorization', bearer(owner)).expect(200);
  });

  it('isolates degree listings and degree applications between Educational Institutes', async () => {
    const [instA, instB, student] = [await createInstitute(), await createInstitute(), await createStudent()];
    const degreeA = await createDegree(String(instA._id), 'MSc A');
    const degreeB = await createDegree(String(instB._id), 'MSc B');

    await DegreeApplication.create({
      name: 'Applicant A',
      email: 'a@example.com',
      degreeId: degreeA.courseId,
      degreeName: degreeA.degreeName,
      institution: degreeA.institution,
      userId: String(student._id),
    });
    await DegreeApplication.create({
      name: 'Applicant B',
      email: 'b@example.com',
      degreeId: degreeB.courseId,
      degreeName: degreeB.degreeName,
      institution: degreeB.institution,
      userId: String(student._id),
    });

    await request(app).put(`/degrees/updateDegree/${degreeA._id}`).set('Authorization', bearer(instB)).send({ degreeName: 'Hacked' }).expect(403);
    await request(app).delete(`/degrees/deleteDegree/${degreeA._id}`).set('Authorization', bearer(instB)).expect(403);

    const ownDegrees = await request(app).get('/degrees/viewDegrees?instituteOnly=true').set('Authorization', bearer(instB)).expect(200);
    expect(ownDegrees.body.degrees.map((d: any) => d.degreeName)).toEqual(['MSc B']);

    const appsA = await request(app).get('/viewDegreeApplications/view').set('Authorization', bearer(instA)).expect(200);
    expect(appsA.body.applications.map((a: any) => a.name)).toEqual(['Applicant A']);

    // Querying another institute's degreeId returns nothing
    const crossQuery = await request(app).get(`/viewDegreeApplications/view?degreeId=${degreeB.courseId}`).set('Authorization', bearer(instA)).expect(200);
    expect(crossQuery.body.applications).toEqual([]);
  });

  it('creates, filters, updates, and deletes degrees for the owning institute', async () => {
    const institute = await createInstitute();
    const deadline = futureDate();
    const created = await request(app)
      .post('/degrees/postDegree')
      .set('Authorization', bearer(institute))
      .send({
        degreeName: 'MSc Cardiology',
        institution: 'Test University',
        status: 'Open',
        mode: 'Online',
        applicationDeadline: deadline.toISOString(),
        eligibility: 'Medical degree',
        seatsAvailable: '10',
        applicantsApplied: '0',
        duration: '2 years',
        tuitionFee: '$10000',
        description: 'Postgraduate degree',
        skillsRequired: 'Clinical experience',
        perks: 'Scholarship',
      })
      .expect(201);

    const filterUrl = `/degrees/viewDegrees?searchQuery=Cardiology&status=Open&mode=Online&duration=2%20years&tuitionFee=upTo10000&startDate=${new Date().toISOString()}&endDate=${new Date(Date.now() + 60 * 24 * 60 * 60 * 1000).toISOString()}&instituteOnly=true`;
    const filtered = await request(app).get(filterUrl).set('Authorization', bearer(institute)).expect(200);
    expect(filtered.body.degrees.map((degree: any) => degree._id)).toContain(created.body._id);
    await request(app).get('/degrees/filters').set('Authorization', bearer(institute)).expect(200);
    await request(app).get(`/degrees/viewDegrees/${created.body._id}`).set('Authorization', bearer(institute)).expect(200);

    await request(app)
      .put(`/degrees/updateDegree/${created.body._id}`)
      .set('Authorization', bearer(institute))
      .send({ degreeName: 'Updated Cardiology', instituteId: String(new Types.ObjectId()) })
      .expect(200);
    expect(String((await Degree.findById(created.body._id))?.instituteId)).toBe(String(institute._id));

    await request(app).delete(`/degrees/deleteDegree/${created.body._id}`).set('Authorization', bearer(institute)).expect(200);
    expect(await Degree.findById(created.body._id)).toBeNull();
  });

  it('accepts a degree application from a signed-in candidate and increments the application count', async () => {
    const [institute, student] = [await createInstitute(), await createStudent()];
    const degree = await createDegree(String(institute._id));

    await request(app)
      .post('/degreeApplications/apply')
      .set('Authorization', bearer(student))
      .send({
        name: 'Applicant Student',
        email: 'applicant@example.com',
        degreeId: degree.courseId,
        degreeName: degree.degreeName,
        institution: degree.institution,
      })
      .expect(201);

    expect(await DegreeApplication.countDocuments({ userId: String(student._id) })).toBe(1);
    expect((await Degree.findById(degree._id))?.applicantsApplied).toBe(1);
  });
});

describe('TM-06-04 conversation membership checks', () => {
  it('blocks non-members from reading, impersonating, deleting, or clearing another conversation', async () => {
    const [alice, bob, eve] = [await createDoctor(), await createRecruiter(), await createDoctor()];
    const msg = await Message.create({ senderId: String(alice._id), receiverId: String(bob._id), content: 'Private note' });

    const eveAll = await request(app).get('/messages').set('Authorization', bearer(eve)).expect(200);
    expect(eveAll.body).toEqual([]);

    const eveWithBob = await request(app).get(`/messages?user2=${bob._id}`).set('Authorization', bearer(eve)).expect(200);
    expect(eveWithBob.body).toEqual([]);

    const eveLatest = await request(app).get('/messages/latest').set('Authorization', bearer(eve)).expect(200);
    expect(eveLatest.body).toEqual([]);

    // Impersonation attempt is ignored: senderId is always forced to the signed-in user (C-01 / C-06)
    const forgedRes = await request(app)
      .post('/messages')
      .set('Authorization', bearer(eve))
      .send({ senderId: String(alice._id), receiverId: String(bob._id), content: 'Forged' })
      .expect(201);
    expect(forgedRes.body.senderId).toBe(String(eve._id));

    // Deleting a message from another conversation is rejected
    await request(app).delete(`/messages/${msg._id}`).set('Authorization', bearer(eve)).expect(403);
    expect(await Message.findById(msg._id)).not.toBeNull();

    // Clearing chat deletes only Eve's own message above, never Alice <-> Bob's message
    const cleared = await request(app).delete(`/messages?user2=${bob._id}`).set('Authorization', bearer(eve)).expect(200);
    expect(cleared.body.deletedCount).toBe(1);
    expect(await Message.findById(msg._id)).not.toBeNull();

    // Members can read and delete
    const aliceThread = await request(app).get(`/messages?user2=${bob._id}`).set('Authorization', bearer(alice)).expect(200);
    expect(aliceThread.body).toHaveLength(1);
    await request(app).delete(`/messages/${msg._id}`).set('Authorization', bearer(bob)).expect(200);
    expect(await Message.findById(msg._id)).toBeNull();
  });
});
