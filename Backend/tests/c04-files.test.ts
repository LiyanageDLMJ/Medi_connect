import fs from 'fs';
import path from 'path';
import request from 'supertest';
import { Types } from 'mongoose';

// Stand-in for Supabase storage, so no cloud service is contacted
const bucket = new Map<string, Buffer>();
jest.mock('@supabase/supabase-js', () => ({
  createClient: () => ({
    storage: {
      from: () => ({
        upload: async (name: string, content: Buffer) => { bucket.set(name, content); return { error: null }; },
        download: async (name: string) =>
          bucket.has(name) ? { data: new Blob([new Uint8Array(bucket.get(name)!)]), error: null } : { data: null, error: { message: 'missing' } },
        getPublicUrl: (name: string) => ({ data: { publicUrl: `https://example-project.supabase.co/storage/v1/object/public/profile-photos/${name}` } }),
        remove: async (names: string[]) => { names.forEach((n) => bucket.delete(n)); return { error: null }; },
      }),
    },
  }),
}));

import app from '../src/app';
import CvDoctorUpdate from '../src/models/CvUpdate';
import Message from '../src/models/MessageModel';
import { bearer, clearDatabase, createApplication, createDoctor, createJob, createRecruiter, startDatabase, stopDatabase, tokenFor } from './helpers';

const uploads = path.resolve(__dirname, '../uploads');
const created: string[] = [];
const PDF = Buffer.from('%PDF-1.4 private test file');

const doctorCv = (userId: unknown, resumeRawUrl: string) =>
  CvDoctorUpdate.create({
    yourName: 'x', professionalTitle: 'x', currentLocation: 'x', careerSummary: 'x', contactPhone: 'x', contactEmail: 'x',
    medicalDegree: 'x', university: 'x', specialization: 'x', experience: 'x', medicalLicenseNumber: 'x',
    medicalLicenseIssuer: 'x', jobTitle: 'x', hospitalInstitution: 'x', employmentPeriod: 'x', resumeRawUrl,
    userId: userId as Types.ObjectId,
  });

beforeAll(startDatabase, 600000);
afterEach(async () => {
  bucket.clear();
  created.splice(0).forEach((file) => fs.rmSync(file, { force: true }));
  await clearDatabase();
});
afterAll(stopDatabase);

describe('TM-04-03 job application CVs', () => {
  const setup = async () => {
    const [applicant, stranger, recruiter, otherRecruiter] = [
      await createDoctor(), await createDoctor(), await createRecruiter(), await createRecruiter(),
    ];
    const name = `cv-test-${Date.now()}.pdf`;
    fs.mkdirSync(uploads, { recursive: true });
    fs.writeFileSync(path.join(uploads, name), PDF);
    created.push(path.join(uploads, name));
    const job = await createJob(recruiter._id);
    const application = await createApplication(applicant._id, job._id, `uploads\\${name}`);
    return { applicant, stranger, recruiter, otherRecruiter, name, url: `/files/applications/${application._id}/cv` };
  };

  it('the old public link no longer works', async () => {
    const { name, applicant } = await setup();
    await request(app).get(`/uploads/${name}`).expect(401);
    await request(app).get(`/uploads/${name}`).set('Authorization', bearer(applicant)).expect(404);
  });

  it('needs a valid token', async () => {
    const { url, applicant } = await setup();
    await request(app).get(url).expect(401);
    await request(app).get(url).set('x-user-id', String(applicant._id)).expect(401);
    await request(app).get(url).set('Authorization', bearer(applicant) + 'x').expect(401);
    await request(app).get(url).set('Authorization', `Bearer ${tokenFor(applicant, { expiresIn: -1 })}`).expect(401);
  });

  it('downloads for the applicant and the recruiter who owns the job', async () => {
    const { url, applicant, recruiter } = await setup();
    for (const user of [applicant, recruiter]) {
      const res = await request(app).get(url).set('Authorization', bearer(user)).expect(200);
      expect(res.headers['content-disposition']).toContain('attachment');
      expect(res.headers['cache-control']).toContain('no-store');
      expect(res.body.equals(PDF)).toBe(true);
    }
  });

  it('gives the same reply for a forbidden and a missing file (TM-04-09)', async () => {
    const { url, stranger, otherRecruiter } = await setup();
    const missing = await request(app).get(`/files/applications/${new Types.ObjectId()}/cv`).set('Authorization', bearer(stranger)).expect(404);
    for (const user of [stranger, otherRecruiter]) {
      const res = await request(app).get(url).set('Authorization', bearer(user)).expect(404);
      expect(res.body).toEqual(missing.body);
    }
  });

  it('a stored path cannot leave the uploads folder', async () => {
    const { applicant } = await setup();
    const job = await createJob('someone');
    const application = await createApplication(applicant._id, job._id, '../package.json');
    await request(app).get(`/files/applications/${application._id}/cv`).set('Authorization', bearer(applicant)).expect(404);
  });
});

describe('TM-04-03 saved CVs in cloud storage', () => {
  const uploadCv = async (user: any) =>
    (await request(app).post('/files/cv').set('Authorization', bearer(user)).attach('cv', PDF, 'cv.pdf').expect(201)).body.resumeRawUrl;

  it('upload needs a sign-in and a PDF', async () => {
    const doctor = await createDoctor();
    await request(app).post('/files/cv').expect(401);
    await request(app).post('/files/cv').set('Authorization', bearer(doctor)).attach('cv', Buffer.from('x'), 'cv.exe').expect(400);
    expect(bucket.size).toBe(0);
  });

  it('the stored link is not a public link', async () => {
    expect(await uploadCv(await createDoctor())).not.toContain('/object/public/');
  });

  it('only the owner and a recruiter they applied to can download it', async () => {
    const [owner, stranger, recruiter, otherRecruiter] = [
      await createDoctor(), await createDoctor(), await createRecruiter(), await createRecruiter(),
    ];
    await doctorCv(owner._id, await uploadCv(owner));
    const job = await createJob(recruiter._id);
    await createApplication(owner._id, job._id, 'uploads/none.pdf');
    const get = (user: any) => request(app).get(`/files/cv/${owner._id}`).set('Authorization', bearer(user));
    expect((await get(owner).expect(200)).body.equals(PDF)).toBe(true);
    await get(recruiter).expect(200);
    await get(stranger).expect(404);
    await get(otherRecruiter).expect(404);
  });

  it("saving a link to someone else's CV does not give access to it or delete it", async () => {
    const [victim, attacker] = [await createDoctor(), await createDoctor()];
    const forged = await doctorCv(attacker._id, await uploadCv(victim));
    await request(app).get(`/files/cv/${attacker._id}`).set('Authorization', bearer(attacker)).expect(404);
    await request(app).delete(`/CvdoctorUpdate/deleteCv/${forged._id}`).set('Authorization', bearer(attacker)).expect(200);
    expect(bucket.size).toBe(1);
  });

  it('lets the CV owner delete their stored file', async () => {
    const owner = await createDoctor();
    const cv = await doctorCv(owner._id, await uploadCv(owner));

    await request(app).delete(`/CvdoctorUpdate/deleteCv/${cv._id}`).set('Authorization', bearer(owner)).expect(200);
    expect(bucket.size).toBe(0);
  });
});

describe('TM-04-03 chat files', () => {
  const send = async (user: any, type = 'application/pdf', name = 'note.pdf') => {
    const res = await request(app).post('/chat/upload').set('Authorization', bearer(user)).attach('file', PDF, { filename: name, contentType: type });
    if (res.body.fileUrl) created.push(path.join(uploads, 'chat', path.basename(res.body.fileUrl)));
    return res;
  };

  it('upload needs a sign-in and an accepted type', async () => {
    await request(app).post('/chat/upload').attach('file', PDF, 'note.pdf').expect(401);
    const res = await send(await createDoctor(), 'text/html', 'page.html');
    expect(res.status).toBe(400);
    expect(res.body).toEqual({ message: 'Unsupported file type.' });
  });

  it('only the sender and receiver can download it, and not by a public link', async () => {
    const [sender, receiver, stranger] = [await createDoctor(), await createRecruiter(), await createDoctor()];
    const { fileUrl } = (await send(sender)).body;
    await Message.create({ senderId: String(sender._id), receiverId: String(receiver._id), fileUrl });
    const get = (user: any) => request(app).get(fileUrl).set('Authorization', bearer(user));
    expect((await get(sender).expect(200)).headers['content-disposition']).toContain('attachment');
    await get(receiver).expect(200);
    await get(stranger).expect(404);
    await request(app).get(fileUrl).expect(401);
    await request(app).get(`/uploads/chat/${path.basename(fileUrl)}`).expect(401);
  });

  it("linking someone else's file in your own message gives no access", async () => {
    const [sender, attacker] = [await createDoctor(), await createDoctor()];
    const { fileUrl } = (await send(sender)).body;
    await Message.create({ senderId: String(attacker._id), receiverId: String(attacker._id), fileUrl });
    await request(app).get(fileUrl).set('Authorization', bearer(attacker)).expect(404);
  });
});

describe('profile photos in Supabase', () => {
  const change = (user: any, type = 'image/png') =>
    request(app).put('/profile').set('Authorization', bearer(user)).attach('photo', Buffer.from('img'), { filename: 'me.png', contentType: type });

  it('uploads, retrieves, and deletes a profile photo through its dedicated routes', async () => {
    const doctor = await createDoctor();
    const auth = bearer(doctor);

    await request(app).post('/profile-photo/upload').set('Authorization', auth).expect(400);
    const upload = await request(app)
      .post('/profile-photo/upload')
      .set('Authorization', auth)
      .attach('profilePhoto', Buffer.from('img'), { filename: 'me.png', contentType: 'image/png' })
      .expect(200);
    expect(upload.body.data.photoUrl).toContain(`/profile-photos/${doctor._id}/`);

    const photo = await request(app).get(`/profile-photo/${doctor._id}`).set('Authorization', auth).expect(200);
    expect(photo.body.data.photoUrl).toBe(upload.body.data.photoUrl);

    await request(app).delete('/profile-photo').set('Authorization', auth).expect(200);
    expect(bucket.size).toBe(0);
  });

  it('stores the photo, and removes it with the account', async () => {
    jest.spyOn(console, 'log').mockImplementation(() => undefined);
    const doctor = await createDoctor();
    const res = await change(doctor).expect(200);
    expect(res.body.user.photoUrl).toContain(`/profile-photos/${doctor._id}/`);
    expect(bucket.size).toBe(1);
    await request(app).delete('/profile').set('Authorization', bearer(doctor)).send({}).expect(200);
    expect(bucket.size).toBe(0);
  });

  it('rejects SVG, which can carry scripts', async () => {
    await change(await createDoctor(), 'image/svg+xml').expect(400);
    expect(bucket.size).toBe(0);
  });

  it("cannot delete another user's photo through a forged photoUrl", async () => {
    jest.spyOn(console, 'log').mockImplementation(() => undefined);
    const [victim, attacker] = [await createDoctor(), await createDoctor()];
    const { photoUrl } = (await change(victim).expect(200)).body.user;
    await request(app).put('/profile').set('Authorization', bearer(attacker)).field('photoUrl', photoUrl).expect(200);
    await request(app).delete('/profile').set('Authorization', bearer(attacker)).send({}).expect(200);
    expect(bucket.size).toBe(1);
  });
});
