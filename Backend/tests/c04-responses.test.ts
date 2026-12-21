import request from 'supertest';
import bcrypt from 'bcrypt';
import app from '../src/app';
import Job from '../src/models/Job';
import { createResetToken } from '../src/services/passwordReset';
import { bearer, clearDatabase, createDoctor, createRecruiter, HASH, RESET_TOKEN, startDatabase, stopDatabase, User } from './helpers';

beforeAll(startDatabase, 600000);
afterEach(async () => {
  jest.restoreAllMocks();
  await clearDatabase();
});
afterAll(stopDatabase);

const expectNoSecrets = (body: unknown) => {
  const text = JSON.stringify(body);
  for (const forbidden of [HASH, RESET_TOKEN, 'resetPasswordToken', 'resetPasswordExpires', '"password"']) {
    expect(text).not.toContain(forbidden);
  }
};

describe('TM-04-02 replies contain no password, reset or unneeded personal data', () => {
  it('own profile', async () => {
    const doctor = await createDoctor();
    const res = await request(app).get('/profile').set('Authorization', bearer(doctor)).expect(200);
    expect(res.body.email).toBe(doctor.email);
    expectNoSecrets(res.body);
  });

  it("another user's profile has no contact details", async () => {
    const doctor = await createDoctor();
    const recruiter = await createRecruiter();
    const one = await request(app).get(`/profile/${doctor._id}`).set('Authorization', bearer(recruiter)).expect(200);
    const two = await request(app).get(`/profile/${recruiter._id}`).set('Authorization', bearer(doctor)).expect(200);
    expect(one.body).toMatchObject({ name: 'Test Doctor', specialty: 'Cardiology' });
    expect(one.body).not.toHaveProperty('email');
    expect(one.body).not.toHaveProperty('age');
    expect(two.body).not.toHaveProperty('contactNumber');
    expectNoSecrets([one.body, two.body]);
  });

  it('profile update returns no secrets and cannot set the password', async () => {
    const log = jest.spyOn(console, 'log').mockImplementation(() => undefined);
    const doctor = await createDoctor();
    const res = await request(app).put('/profile').set('Authorization', bearer(doctor))
      .field('bio', 'New bio').field('password', 'changed').expect(200);
    expect(res.body.user.bio).toBe('New bio');
    expectNoSecrets(res.body);
    const stored = await User.findById(doctor._id).select('+password');
    expect(stored?.password).toBe(HASH);
    expect(JSON.stringify(log.mock.calls)).not.toContain('changed');
  });

  it('user list has no email addresses', async () => {
    const doctor = await createDoctor();
    const res = await request(app).get('/users').set('Authorization', bearer(doctor)).expect(200);
    expect(res.body).toHaveLength(1);
    expect(res.body[0]).not.toHaveProperty('email');
    expectNoSecrets(res.body);
  });

  it('the response filter catches a route that forgets to remove them', async () => {
    const doctor = await createDoctor();
    const everything = await User.findById(doctor._id).select('+password +resetPasswordToken +resetPasswordExpires').lean();
    expect(everything?.password).toBe(HASH);
    jest.spyOn(User, 'find').mockReturnValue({ lean: async () => [everything] } as any);
    const res = await request(app).get('/users').set('Authorization', bearer(doctor)).expect(200);
    expectNoSecrets(res.body);
  });

  it('sign-in and password reset still work with the hidden fields', async () => {
    const password = await bcrypt.hash('Old-Passw0rd', 4);
    const doctor = await createDoctor({ password });
    await request(app).post('/auth/login').send({ email: doctor.email, password: 'wrong' }).expect(401);
    const login = await request(app).post('/auth/login').send({ email: doctor.email, password: 'Old-Passw0rd' }).expect(200);
    expect(login.body.token).toBeTruthy();
    expectNoSecrets(login.body);
    const token = await createResetToken(doctor._id);
    await request(app).post('/auth/reset-password').send({ token, newPassword: 'New-Passw0rd' }).expect(200);
    await request(app).post('/auth/login').send({ email: doctor.email, password: 'New-Passw0rd' }).expect(200);
  });
});

describe('password reset without email settings', () => {
  it('gives the same reply for known and unknown accounts', async () => {
    const doctor = await createDoctor();
    const known = await request(app).post('/auth/forgot-password').send({ email: doctor.email }).expect(503);
    const unknown = await request(app).post('/auth/forgot-password').send({ email: 'nobody@example.com' }).expect(503);
    expect(known.body).toEqual(unknown.body);
  });
});

describe('TM-04-04 headers, TLS and generic errors', () => {
  it('sends the security headers and hides the framework', async () => {
    const { headers } = await request(app).get('/api').set('Authorization', bearer(await createDoctor())).expect(200);
    expect(headers['strict-transport-security']).toContain('max-age=');
    expect(headers['x-content-type-options']).toBe('nosniff');
    expect(headers['x-frame-options']).toBe('SAMEORIGIN');
    expect(headers['content-security-policy']).toContain("default-src 'none'");
    expect(headers).not.toHaveProperty('x-powered-by');
  });

  it('returns only a generic message when a route fails', async () => {
    const log = jest.spyOn(console, 'error').mockImplementation(() => undefined);
    const detail = 'E11000 internal-db-host.example collection jobs';
    jest.spyOn(Job, 'find').mockImplementation(() => { throw new Error(detail); });
    const res = await request(app).get('/JobSearch/jobs').set('Authorization', bearer(await createDoctor())).expect(500);
    expect(JSON.stringify(res.body)).not.toContain('internal-db-host');
    expect(Object.keys(res.body)).toEqual(['message']);
    expect(log.mock.calls.some((call) => String(call[1]).includes(detail))).toBe(true);
  });

  it('gives a generic reply for an invalid record ID', async () => {
    jest.spyOn(console, 'error').mockImplementation(() => undefined);
    const res = await request(app).get('/JobSearch/not-an-id').set('Authorization', bearer(await createDoctor())).expect(500);
    expect(JSON.stringify(res.body)).not.toMatch(/Cast|ObjectId|model/);
  });

  it('gives a generic reply for malformed JSON and unknown routes', async () => {
    const bad = await request(app).post('/auth/login').set('Content-Type', 'application/json').send('{"email":').expect(400);
    expect(bad.body).toEqual({ message: 'The request could not be read.' });
    const missing = await request(app).get('/no-such-route').set('Authorization', bearer(await createDoctor())).expect(404);
    expect(missing.body).toEqual({ message: 'Not found' });
  });
});
