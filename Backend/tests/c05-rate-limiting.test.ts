import fs from 'fs';
import http from 'http';
import path from 'path';
import { AddressInfo } from 'net';
import request from 'supertest';
import { Server } from 'socket.io';
import { io as connect, Socket } from 'socket.io-client';

// Capture reset emails without contacting SMTP
const mockSentLinks: { to: string; resetLink: string }[] = [];
jest.mock('../src/services/mailer', () => ({
  isEmailEnabled: () => true,
  sendPasswordResetEmail: async (mail: { to: string; resetLink: string }) => {
    mockSentLinks.push(mail);
  },
}));

// Stand-in for Supabase storage so uploads never hit the network
const bucket = new Map<string, Buffer>();
jest.mock('@supabase/supabase-js', () => ({
  createClient: () => ({
    storage: {
      from: () => ({
        upload: async (name: string, content: Buffer) => {
          bucket.set(name, content);
          return { error: null };
        },
        download: async () => ({ data: null, error: { message: 'missing' } }),
        getPublicUrl: (name: string) => ({
          data: { publicUrl: `https://example-project.supabase.co/storage/v1/object/public/profile-photos/${name}` },
        }),
        remove: async (names: string[]) => {
          names.forEach((n) => bucket.delete(n));
          return { error: null };
        },
      }),
    },
  }),
}));

import app from '../src/app';
import { attachSocket } from '../src/socketServer';
import {
  API_MAX_REQUESTS,
  AUTH_MAX_REQUESTS,
  SOCKET_MESSAGE_MAX_MESSAGES,
  SOCKET_MESSAGE_WINDOW_MS,
  TOO_MANY_AUTH_REQUESTS,
  TOO_MANY_MESSAGES,
  TOO_MANY_REQUESTS,
  TOO_MANY_UPLOADS,
  UPLOAD_MAX_REQUESTS,
  allowSocketMessage,
  resetRateLimiters,
} from '../src/middleware/rateLimiters';
import { RESET_COOLDOWN_MS } from '../src/services/passwordReset';
import { MAX_PAGE_LIMIT, MAX_SEARCH_LENGTH, parsePagination, parseSearchTerm } from '../src/utils/queryGuards';
import Degree from '../src/models/Degree';
import DegreeApplication from '../src/models/DegreeApplication';
import Job from '../src/models/Job';
import Message from '../src/models/MessageModel';
import CvDoctorUpdate from '../src/models/CvUpdate';
import { bearer, clearDatabase, createApplication, createDoctor, createInstitute, createJob, createRecruiter, startDatabase, stopDatabase, tokenFor, User } from './helpers';

const PDF = Buffer.from('%PDF-1.4 rate-limit test');
const createdFiles: string[] = [];
const uploadsChatDir = path.resolve(__dirname, '../uploads/chat');

beforeAll(startDatabase, 600000);
afterEach(async () => {
  mockSentLinks.length = 0;
  bucket.clear();
  createdFiles.splice(0).forEach((file) => fs.rmSync(file, { force: true }));
  await resetRateLimiters();
  await Degree.deleteMany({});
  await DegreeApplication.deleteMany({});
  await clearDatabase();
});
afterAll(stopDatabase);

describe('TM-05-01 and TM-05-08 auth rate limit and reset cooldown', () => {
  it('blocks the 11th auth attempt from one address with an identical reply', async () => {
    const doctor = await createDoctor();
    for (let i = 0; i < AUTH_MAX_REQUESTS; i++) {
      await request(app).post('/auth/login').send({ email: doctor.email, password: 'wrong' }).expect(401);
    }

    const known = await request(app).post('/auth/login').send({ email: doctor.email, password: 'wrong' }).expect(429);
    const unknown = await request(app)
      .post('/auth/login')
      .send({ email: 'nobody@example.com', password: 'wrong' })
      .expect(429);

    expect(known.body).toEqual({ message: TOO_MANY_AUTH_REQUESTS });
    expect(unknown.body).toEqual(known.body);
  });

  it('enforces a cooldown between password reset emails without revealing account existence', async () => {
    const doctor = await createDoctor();
    const first = await request(app).post('/auth/forgot-password').send({ email: doctor.email }).expect(200);
    const second = await request(app).post('/auth/forgot-password').send({ email: doctor.email }).expect(200);
    const unknown = await request(app).post('/auth/forgot-password').send({ email: 'nobody@example.com' }).expect(200);

    expect(mockSentLinks).toHaveLength(1);
    expect(second.body).toEqual(first.body);
    expect(unknown.body).toEqual(first.body);

    await User.updateOne(
      { _id: doctor._id },
      { resetPasswordLastSentAt: new Date(Date.now() - RESET_COOLDOWN_MS - 1000) }
    );
    await request(app).post('/auth/forgot-password').send({ email: doctor.email }).expect(200);
    expect(mockSentLinks).toHaveLength(2);
  });
});

describe('TM-05-02 search escaping, length cap, and pagination cap', () => {
  it('escapes regex characters and enforces the 100-character search limit', () => {
    expect(parseSearchTerm(undefined)).toBeUndefined();
    expect(parseSearchTerm('   ')).toBeUndefined();
    expect(parseSearchTerm('.*+?^${}()|[]\\')).toBe('\\.\\*\\+\\?\\^\\$\\{\\}\\(\\)\\|\\[\\]\\\\');
    expect(parseSearchTerm('a'.repeat(MAX_SEARCH_LENGTH))).toBe('a'.repeat(MAX_SEARCH_LENGTH));
    expect(() => parseSearchTerm('a'.repeat(MAX_SEARCH_LENGTH + 1))).toThrow(/100 characters/);
    expect(() => parseSearchTerm({ $ne: '' })).toThrow(/plain string/);
  });

  it('clamps pagination to 1..50 records per page', () => {
    expect(parsePagination({})).toEqual({ page: 1, limit: MAX_PAGE_LIMIT, skip: 0 });
    expect(parsePagination({ page: '2', limit: '999' })).toEqual({ page: 2, limit: MAX_PAGE_LIMIT, skip: MAX_PAGE_LIMIT });
    expect(parsePagination({ page: '-3', limit: '0' })).toEqual({ page: 1, limit: MAX_PAGE_LIMIT, skip: 0 });
    expect(parsePagination({ page: 'abc', limit: '15' })).toEqual({ page: 1, limit: 15, skip: 0 });
  });

  it('matches search text literally and rejects searches over 100 chars on degree and user routes', async () => {
    const doctor = await createDoctor({ name: 'Dr. Literal (Cardio)' });
    await Degree.create({
      degreeName: 'MSc Cardiology (Hons)',
      institution: 'UOM',
      status: 'Open',
      mode: 'Online',
      applicationDeadline: new Date(Date.now() + 86_400_000),
      eligibility: 'MBBS',
      seatsAvailable: 10,
      duration: '2 years',
      tuitionFee: '10000',
      description: 'desc',
      skillsRequired: 'none',
    });

    const literal = await request(app)
      .get('/higherDegrees/viewHigherDegrees')
      .query({ searchText: '(Hons)' })
      .set('Authorization', bearer(doctor))
      .expect(200);
    expect(literal.body.degrees).toHaveLength(1);

    const wildcard = await request(app)
      .get('/higherDegrees/viewHigherDegrees')
      .query({ searchText: '.*' })
      .set('Authorization', bearer(doctor))
      .expect(200);
    expect(wildcard.body.degrees).toHaveLength(0);

    await request(app)
      .get('/higherDegrees/viewHigherDegrees')
      .query({ searchText: 'a'.repeat(101) })
      .set('Authorization', bearer(doctor))
      .expect(400);

    const userWildcard = await request(app)
      .get('/users')
      .query({ search: '.*' })
      .set('Authorization', bearer(doctor))
      .expect(200);
    expect(userWildcard.body).toHaveLength(0);

    await request(app)
      .get('/users')
      .query({ search: 'a'.repeat(101) })
      .set('Authorization', bearer(doctor))
      .expect(400);

    await request(app)
      .get('/users')
      .query({ userType: { $ne: '' } })
      .set('Authorization', bearer(doctor))
      .expect(400);
  });

  it('returns at most 50 records even when a larger limit is requested', async () => {
    const recruiter = await createRecruiter();
    const docs = Array.from({ length: 55 }, (_, i) => ({
      jobId: `job-${i}`,
      recruiterId: String(recruiter._id),
      title: `Doctor ${i}`,
      department: 'Cardiology',
      jobType: 'Full-Time',
      hospitalName: 'Test Hospital',
      location: 'Colombo',
      description: 'x',
      requirements: 'x',
      applicationDeadline: new Date(),
    }));
    await Job.insertMany(docs);

    const res = await request(app)
      .get('/JobSearch/viewJobs')
      .query({ limit: '200' })
      .set('Authorization', bearer(recruiter))
      .expect(200);
    expect(res.body).toHaveLength(MAX_PAGE_LIMIT);

    await CvDoctorUpdate.insertMany(
      Array.from({ length: 55 }, (_, i) => ({
        yourName: `Candidate ${i}`,
        professionalTitle: 'MD',
        currentLocation: 'Colombo',
        careerSummary: 'x',
        contactPhone: '0770000000',
        contactEmail: `c${i}@example.com`,
        medicalDegree: 'MBBS',
        university: 'UOC',
        specialization: 'Cardiology',
        experience: '5',
        medicalLicenseNumber: `LIC-${i}`,
        medicalLicenseIssuer: 'SLMC',
        jobTitle: 'Doctor',
        hospitalInstitution: 'NHSL',
        employmentPeriod: '2020-2025',
        resumeRawUrl: 'https://example-project.supabase.co/cv.pdf',
      }))
    );

    const candidates = await request(app)
      .get('/api/recruiter/candidates')
      .query({ limit: '200' })
      .set('Authorization', bearer(recruiter))
      .expect(200);
    expect(candidates.body.data).toHaveLength(MAX_PAGE_LIMIT);
    expect(candidates.body.pagination.total).toBe(55);
  });

  it('caps /messages and /messages/latest to 50 records', async () => {
    const [me, other] = [await createDoctor(), await createRecruiter()];
    await Message.insertMany(
      Array.from({ length: 55 }, (_, i) => ({
        senderId: String(me._id),
        receiverId: String(other._id),
        content: `msg ${i}`,
      }))
    );

    const msgs = await request(app)
      .get('/messages')
      .query({ user2: String(other._id), limit: '200' })
      .set('Authorization', bearer(me))
      .expect(200);
    expect(msgs.body).toHaveLength(MAX_PAGE_LIMIT);

    const latest = await request(app)
      .get('/messages/latest')
      .query({ limit: '200' })
      .set('Authorization', bearer(me))
      .expect(200);
    expect(latest.body).toHaveLength(1);
  });

  it('enforces search escaping, length cap, and pagination across degree, candidate, CV, job, and application routes', async () => {
    const [doctor, recruiter, institute] = [await createDoctor(), await createRecruiter(), await createInstitute()];
    const auth = bearer(recruiter);
    const doctorAuth = bearer(doctor);
    const instituteAuth = bearer(institute);
    const tooLong = 'a'.repeat(MAX_SEARCH_LENGTH + 1);

    await Degree.create({
      degreeName: 'MD Surgery (Advanced)',
      institution: 'UOM',
      status: 'Open',
      mode: 'Online',
      applicationDeadline: new Date(Date.now() + 86_400_000),
      eligibility: 'MBBS',
      seatsAvailable: 5,
      duration: '2 years',
      tuitionFee: '12000',
      description: 'desc',
      skillsRequired: 'none',
    });
    const degreeRes = await request(app)
      .get('/degrees/viewDegrees')
      .query({ searchQuery: '(Advanced)', limit: '100' })
      .set('Authorization', auth)
      .expect(200);
    expect(degreeRes.body.degrees).toHaveLength(1);
    await request(app).get('/degrees/viewDegrees').query({ searchQuery: tooLong }).set('Authorization', auth).expect(400);

    await request(app).get('/viewDegreeApplications/view').query({ search: '.*' }).set('Authorization', instituteAuth).expect(200);
    await request(app).get('/viewDegreeApplications/view').query({ search: tooLong }).set('Authorization', instituteAuth).expect(400);

    await CvDoctorUpdate.create({
      yourName: 'Dr. Jane (Neuro)',
      professionalTitle: 'MD',
      currentLocation: 'Colombo',
      careerSummary: 'x',
      contactPhone: '0770000000',
      contactEmail: 'jane@example.com',
      medicalDegree: 'MBBS',
      university: 'UOC',
      specialization: 'Neurology',
      experience: '5',
      graduationDate: '2022',
      medicalLicenseNumber: 'LIC-99',
      medicalLicenseIssuer: 'SLMC',
      jobTitle: 'Doctor',
      hospitalInstitution: 'NHSL',
      employmentPeriod: '2020-2025',
      resumeRawUrl: 'https://example-project.supabase.co/cv.pdf',
    });

    await request(app)
      .get('/CvdoctorUpdate/viewDoctorsCv')
      .query({ yourName: 'Dr. Jane (Neuro)' })
      .set('Authorization', auth)
      .expect(200);
    await request(app).get('/CvdoctorUpdate/viewDoctorsCv').query({ yourName: tooLong }).set('Authorization', auth).expect(400);

    await request(app)
      .get('/api/recruiter/candidates')
      .query({ name: 'Jane', specialty: 'Neurology', graduationYear: '2022', currentLocation: 'Colombo', experience: '5' })
      .set('Authorization', auth)
      .expect(200);
    await request(app)
      .get('/api/recruiter/candidates/advanced-search')
      .query({ name: 'Jane', specialty: 'Neurology', university: 'UOC', location: 'Colombo', experience: '5', limit: '200' })
      .set('Authorization', auth)
      .expect(200);
    await request(app).get('/api/recruiter/candidates/search').query({ name: '(Neuro)' }).set('Authorization', auth).expect(200);
    await request(app).get('/api/recruiter/candidates/specialty/Neurology').set('Authorization', auth).expect(200);
    await request(app).get('/api/recruiter/candidates/year/2022').set('Authorization', auth).expect(200);

    const job = await createJob(recruiter._id);
    await createApplication(doctor._id, job._id, 'uploads/cv.pdf');
    await request(app).get('/JobSearch/jobs').query({ searchText: 'Doctor' }).set('Authorization', auth).expect(200);
    await request(app).get('/JobSearch/jobs').query({ searchText: tooLong }).set('Authorization', auth).expect(400);
    await request(app).get('/JobPost/viewJobs').set('Authorization', auth).expect(200);
    await request(app).get('/JobPost/viewAllJobs').set('Authorization', auth).expect(200);
    await request(app).get('/JobApplication/getApplications').set('Authorization', auth).expect(200);
    await request(app).get(`/JobApplication/user/${doctor._id}`).set('Authorization', doctorAuth).expect(200);
    await request(app).get('/JobApplication/doctor@example.com').set('Authorization', doctorAuth).expect(200);
    await request(app).get('/jobApplicationControl/getApplications').set('Authorization', auth).expect(200);
  });
});

describe('TM-05-03 upload count, size, and quota limits', () => {
  it('allows 30 uploads per hour per user and refuses the 31st', async () => {
    const doctor = await createDoctor();
    const auth = bearer(doctor);
    for (let i = 0; i < UPLOAD_MAX_REQUESTS; i++) {
      await request(app).post('/files/cv').set('Authorization', auth).attach('cv', PDF, 'cv.pdf').expect(201);
    }

    const blocked = await request(app).post('/files/cv').set('Authorization', auth).attach('cv', PDF, 'cv.pdf').expect(429);
    expect(blocked.body).toEqual({ message: TOO_MANY_UPLOADS });
  });

  it('rejects multiple files in one request and oversized files', async () => {
    const doctor = await createDoctor();
    const auth = bearer(doctor);

    await request(app)
      .post('/chat/upload')
      .set('Authorization', auth)
      .attach('file', PDF, { filename: 'a.pdf', contentType: 'application/pdf' })
      .attach('file', PDF, { filename: 'b.pdf', contentType: 'application/pdf' })
      .expect(400);

    const over5Mb = Buffer.alloc(5 * 1024 * 1024 + 1, 0x25);
    await request(app)
      .post('/files/cv')
      .set('Authorization', auth)
      .attach('cv', over5Mb, { filename: 'big.pdf', contentType: 'application/pdf' })
      .expect(413);

    const over8Mb = Buffer.alloc(8_000_001, 0x25);
    await request(app)
      .post('/chat/upload')
      .set('Authorization', auth)
      .attach('file', over8Mb, { filename: 'big.pdf', contentType: 'application/pdf' })
      .expect(413);

    // Ensure valid chat upload still succeeds
    const ok = await request(app)
      .post('/chat/upload')
      .set('Authorization', auth)
      .attach('file', PDF, { filename: 'ok.pdf', contentType: 'application/pdf' })
      .expect(200);
    if (ok.body.fileUrl) createdFiles.push(path.join(uploadsChatDir, path.basename(ok.body.fileUrl)));
  });

  it('rejects JSON bodies over 1 MB', async () => {
    const doctor = await createDoctor();
    await request(app)
      .post('/messages')
      .set('Authorization', bearer(doctor))
      .send({ content: 'x'.repeat(1024 * 1024 + 100) })
      .expect(413);
  });
});

describe('TM-05-04, TM-05-06, TM-05-09 API and Socket.IO quotas', () => {
  it('enforces 100 API requests per 15 min per user regardless of role', async () => {
    const [doctor, recruiter] = [await createDoctor(), await createRecruiter()];
    for (let i = 0; i < API_MAX_REQUESTS; i++) {
      await request(app).get('/profile').set('Authorization', bearer(doctor)).expect(200);
    }

    const blocked = await request(app).get('/profile').set('Authorization', bearer(doctor)).expect(429);
    expect(blocked.body).toEqual({ message: TOO_MANY_REQUESTS });
    // Separate user keeps their own quota
    await request(app).get('/profile').set('Authorization', bearer(recruiter)).expect(200);
  });

  it('exposes no route to reset rate-limit counters', async () => {
    const doctor = await createDoctor();
    await request(app).post('/rate-limit/reset').set('Authorization', bearer(doctor)).expect(404);
  });

  it('enforces the per-user Socket.IO message quota and resets after the window', () => {
    const start = 1_000_000;
    for (let i = 0; i < SOCKET_MESSAGE_MAX_MESSAGES; i++) {
      expect(allowSocketMessage('user-a', start)).toBe(true);
    }
    expect(allowSocketMessage('user-a', start + 1000)).toBe(false);
    expect(allowSocketMessage('user-b', start + 1000)).toBe(true);
    expect(allowSocketMessage('user-a', start + SOCKET_MESSAGE_WINDOW_MS + 1)).toBe(true);
  });

  it('rejects flooded send_message events over a live Socket.IO connection', async () => {
    const httpServer = http.createServer();
    const socketServer: Server = attachSocket(httpServer);
    await new Promise<void>((resolve) => httpServer.listen(0, '127.0.0.1', resolve));
    const url = `http://127.0.0.1:${(httpServer.address() as AddressInfo).port}`;

    const [sender, receiver] = [await createDoctor(), await createDoctor()];
    const client: Socket = connect(url, { auth: { token: tokenFor(sender) }, transports: ['websocket'], reconnection: false });
    await new Promise<void>((resolve, reject) => {
      client.on('connect', resolve);
      client.on('connect_error', reject);
    });

    // Exhaust the user's socket quota directly, then verify the handler refuses the next message
    for (let i = 0; i < SOCKET_MESSAGE_MAX_MESSAGES; i++) {
      allowSocketMessage(String(sender._id));
    }
    const ack = await new Promise<{ ok: boolean; message?: string }>((resolve) =>
      client.emit('send_message', { to: String(receiver._id), message: 'flood' }, resolve)
    );
    expect(ack).toEqual({ ok: false, message: TOO_MANY_MESSAGES });

    client.disconnect();
    await new Promise((resolve) => socketServer.close(resolve));
  });
});
