import request from 'supertest';
import jwt from 'jsonwebtoken';
import app from '../src/app';
import Job from '../src/models/Job';
import Message from '../src/models/MessageModel';
import { bearer, clearDatabase, createDoctor, createJob, createRecruiter, startDatabase, stopDatabase, tokenFor } from './helpers';

beforeAll(startDatabase, 600000);
afterEach(clearDatabase);
afterAll(stopDatabase);

const SIGN_IN_REQUIRED = { message: 'Please sign in to continue.' };
const PROTECTED_ROUTES = ['/profile', '/users', '/messages', '/JobPost/viewJobs', '/JobSearch/jobs', '/no-such-route'];

const base64url = (value: object) => Buffer.from(JSON.stringify(value)).toString('base64url');

const expectRefused = async (authorization?: string) => {
  for (const route of PROTECTED_ROUTES) {
    const call = request(app).get(route);
    const res = await (authorization ? call.set('Authorization', authorization) : call).expect(401);
    expect(res.body).toEqual(SIGN_IN_REQUIRED);
    expect(res.headers['www-authenticate']).toBe('Bearer');
  }
};

describe('TM-01-01 every protected route checks the session token', () => {
  it('refuses a request with no token', async () => {
    await expectRefused();
  });

  it('no longer accepts the mock x-user-id sign-in', async () => {
    const doctor = await createDoctor();
    await request(app).get('/profile').set('x-user-id', String(doctor._id)).expect(401);
  });

  it('refuses a token that is not sent as a Bearer token', async () => {
    const doctor = await createDoctor();
    await expectRefused(tokenFor(doctor));
    await expectRefused(`Basic ${tokenFor(doctor)}`);
  });

  it('accepts a valid token', async () => {
    const doctor = await createDoctor();
    const res = await request(app).get('/profile').set('Authorization', bearer(doctor)).expect(200);
    expect(res.body.email).toBe(doctor.email);
  });
});

describe('TM-01-03 and TM-01-05 altered, forged and expired tokens are refused', () => {
  it('refuses a token whose payload was edited to name another user', async () => {
    const [attacker, victim] = [await createDoctor(), await createDoctor()];
    const [header, , signature] = tokenFor(attacker).split('.');
    const edited = base64url({ id: String(victim._id), userType: 'Doctor', exp: Math.floor(Date.now() / 1000) + 3600 });
    await expectRefused(`Bearer ${header}.${edited}.${signature}`);
  });

  it('refuses a token signed with another secret, such as the old fallback', async () => {
    const doctor = await createDoctor();
    const forged = jwt.sign({ id: String(doctor._id), userType: 'Doctor' }, 'your_jwt_secret', { expiresIn: '1h' });
    await expectRefused(`Bearer ${forged}`);
  });

  it('refuses an unsigned token (alg "none")', async () => {
    const doctor = await createDoctor();
    const unsigned = `${base64url({ alg: 'none', typ: 'JWT' })}.${base64url({
      id: String(doctor._id), userType: 'Doctor', exp: Math.floor(Date.now() / 1000) + 3600,
    })}.`;
    await expectRefused(`Bearer ${unsigned}`);
  });

  it('refuses an expired token', async () => {
    const doctor = await createDoctor();
    await expectRefused(`Bearer ${tokenFor(doctor, { expiresIn: -1 })}`);
  });

  it('refuses a token with no expiry time', async () => {
    const doctor = await createDoctor();
    await expectRefused(`Bearer ${tokenFor(doctor, {})}`);
  });

  it('refuses a correctly signed token with an invalid user ID or role', async () => {
    const doctor = await createDoctor();
    await expectRefused(`Bearer ${tokenFor({ _id: 'not-a-user-id', userType: 'Doctor' })}`);
    await expectRefused(`Bearer ${tokenFor({ _id: doctor._id, userType: 'Admin' })}`);
  });
});

describe('TM-01-01 a swapped user ID in the request has no effect', () => {
  it('the profile is always the token user, whatever x-user-id says', async () => {
    const [caller, other] = [await createDoctor(), await createDoctor()];
    const res = await request(app).get('/profile')
      .set('Authorization', bearer(caller)).set('x-user-id', String(other._id)).expect(200);
    expect(res.body.email).toBe(caller.email);
  });

  it('a job is posted as the signed-in recruiter, not the recruiterId in the body', async () => {
    const [caller, victim] = [await createRecruiter(), await createRecruiter()];
    await request(app).post('/JobPost/postJobs').set('Authorization', bearer(caller)).send({
      recruiterId: String(victim._id), title: 'Doctor', department: 'Cardiology', jobType: 'Full-Time',
      hospitalName: 'Test Hospital', location: 'Colombo', description: 'x', requirements: 'x', applicationDeadline: new Date(),
    }).expect(201);
    expect(await Job.countDocuments({ recruiterId: String(caller._id) })).toBe(1);
    expect(await Job.countDocuments({ recruiterId: String(victim._id) })).toBe(0);
  });

  it("a recruiter's job list shows only their own jobs", async () => {
    const [caller, victim] = [await createRecruiter(), await createRecruiter()];
    await createJob(victim._id);
    const res = await request(app).get(`/JobPost/viewJobs?recruiterId=${victim._id}`)
      .set('Authorization', bearer(caller)).set('x-user-id', String(victim._id)).expect(200);
    expect(res.body).toEqual([]);
  });

  it('a message is saved with the token user as the sender', async () => {
    const [caller, victim, receiver] = [await createDoctor(), await createDoctor(), await createDoctor()];
    await request(app).post('/messages').set('Authorization', bearer(caller))
      .send({ senderId: String(victim._id), receiverId: String(receiver._id), content: 'hello' }).expect(201);
    expect(await Message.findOne().lean()).toMatchObject({ senderId: String(caller._id), receiverId: String(receiver._id) });
  });

  it("another user's conversation cannot be read or cleared by naming them as user1", async () => {
    const [attacker, alice, bob] = [await createDoctor(), await createDoctor(), await createDoctor()];
    await Message.create({ senderId: String(alice._id), receiverId: String(bob._id), content: 'private' });
    const as = (call: request.Test) => call.set('Authorization', bearer(attacker));

    expect((await as(request(app).get(`/messages?user1=${alice._id}&user2=${bob._id}`)).expect(200)).body).toEqual([]);
    expect((await as(request(app).get(`/messages/latest?user1=${alice._id}`)).expect(200)).body).toEqual([]);
    await as(request(app).delete(`/messages?user1=${alice._id}&user2=${bob._id}`)).expect(200);
    expect(await Message.countDocuments()).toBe(1);
  });
});
