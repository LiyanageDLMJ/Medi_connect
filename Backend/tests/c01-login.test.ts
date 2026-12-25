import request from 'supertest';
import bcrypt from 'bcrypt';
import jwt from 'jsonwebtoken';
import app from '../src/app';
import AuditLog from '../src/models/AuditLog';
import { resetRateLimiters } from '../src/middleware/rateLimiters';
import { clearDatabase, createDoctor, startDatabase, stopDatabase, User } from './helpers';

beforeAll(startDatabase, 600000);
afterEach(async () => {
  await resetRateLimiters();
  await clearDatabase();
});
afterAll(stopDatabase);

const STRONG_PASSWORD = 'Kandy-Lake-47';
const PASSWORD_RULE = {
  message: 'Use 8 to 64 characters with upper and lower case letters, a number and a symbol, and avoid common passwords.',
};

const registerDoctor = (fields: Record<string, unknown> = {}) =>
  request(app).post('/auth/register').send({
    email: 'New.Doctor@Example.com', password: STRONG_PASSWORD, confirmPassword: STRONG_PASSWORD, userType: 'doctor',
    name: 'New Doctor', profession: 'Physician', specialty: 'Cardiology', location: 'Colombo', higherEducation: 'yes',
    ...fields,
  });

const createDoctorWithPassword = async (password: string) =>
  createDoctor({ password: await bcrypt.hash(password, 4) });

describe('TM-01-03 passwords are checked against the policy and stored as bcrypt hashes', () => {
  it('stores a salted bcrypt hash, never the password', async () => {
    const res = await registerDoctor().expect(201);
    expect(res.body.user).toMatchObject({ email: 'new.doctor@example.com', userType: 'Doctor' });
    const stored = await User.findOne({ email: 'new.doctor@example.com' }).select('+password').lean();
    expect(stored?.password).toMatch(/^\$2b\$12\$/);
    expect(await bcrypt.compare(STRONG_PASSWORD, stored!.password)).toBe(true);
  });

  it.each([
    ['is too short', 'Ab1!xyz'],
    ['is too long', `Aa1!${'x'.repeat(61)}`],
    ['has no upper case letter', 'kandy-lake-47'],
    ['has no lower case letter', 'KANDY-LAKE-47'],
    ['has no number', 'Kandy-Lake-xx'],
    ['has no symbol', 'KandyLake4747'],
    ['is a common password', 'Password123!'],
    ['is a common password with letter swaps', 'P@ssw0rd2024!'],
    ['is the site name', 'MediConnect1!'],
    ['is over 72 bytes, which bcrypt would cut', `Aa1!${'é'.repeat(35)}`],
  ])('refuses a password that %s', async (_reason, password) => {
    const res = await registerDoctor({ password, confirmPassword: password }).expect(400);
    expect(res.body).toEqual(PASSWORD_RULE);
    expect(await User.countDocuments()).toBe(0);
  });

  it('ignores reset fields and record IDs sent at registration', async () => {
    await registerDoctor({ resetPasswordToken: 'a'.repeat(64), resetPasswordExpires: new Date(Date.now() + 60000) }).expect(201);
    const stored = await User.findOne().select('+resetPasswordToken').lean();
    expect(stored?.resetPasswordToken).toBeFalsy();
  });
});

describe('TM-01-03 sign-in', () => {
  it('issues a signed token that names the user and expires after one hour', async () => {
    const doctor = await createDoctorWithPassword(STRONG_PASSWORD);
    const res = await request(app).post('/auth/login').send({ email: doctor.email, password: STRONG_PASSWORD }).expect(200);
    const payload = jwt.verify(res.body.token, process.env.JWT_SECRET as string, { algorithms: ['HS256'] }) as jwt.JwtPayload;
    expect(payload).toMatchObject({ id: String(doctor._id), userType: 'Doctor' });
    expect(payload.exp! - payload.iat!).toBe(3600);
    expect(res.body.expiresIn).toBe(3600);
  });

  it('gives the same reply for an unknown email and a wrong password', async () => {
    const doctor = await createDoctorWithPassword(STRONG_PASSWORD);
    const wrongPassword = await request(app).post('/auth/login').send({ email: doctor.email, password: 'Wrong-Passw0rd' }).expect(401);
    const unknownEmail = await request(app).post('/auth/login').send({ email: 'nobody@example.com', password: STRONG_PASSWORD }).expect(401);
    expect(wrongPassword.body).toEqual({ message: 'Incorrect email or password.' });
    expect(unknownEmail.body).toEqual(wrongPassword.body);
  });

  it('uses the same generic response for missing or malformed credentials and audits them anonymously', async () => {
    const doctor = await createDoctorWithPassword(STRONG_PASSWORD);
    const wrongPassword = await request(app)
      .post('/auth/login')
      .send({ email: doctor.email, password: 'Wrong-Passw0rd' })
      .expect(401);
    const missingCredentials = await request(app).post('/auth/login').send({}).expect(401);
    const malformedEmail = await request(app)
      .post('/auth/login')
      .send({ email: { $ne: null }, password: STRONG_PASSWORD })
      .expect(401);

    expect(missingCredentials.body).toEqual(wrongPassword.body);
    expect(malformedEmail.body).toEqual(wrongPassword.body);
    const deniedEvents = await AuditLog.find({ action: 'sign_in', result: 'denied' }).lean();
    expect(deniedEvents).toHaveLength(3);
    expect(deniedEvents.every((event) => event.actorId === 'anonymous' && event.actorRole === 'anonymous')).toBe(true);
  });

  it('cannot sign in with a query operator instead of an email or password', async () => {
    await createDoctorWithPassword(STRONG_PASSWORD);
    const malformedEmail = await request(app)
      .post('/auth/login')
      .send({ email: { $ne: null }, password: STRONG_PASSWORD })
      .expect(401);
    const malformedPassword = await request(app)
      .post('/auth/login')
      .send({ email: 'doctor@example.com', password: { $ne: null } })
      .expect(401);
    expect(malformedEmail.body).toEqual({ message: 'Incorrect email or password.' });
    expect(malformedPassword.body).toEqual(malformedEmail.body);
  });
});
