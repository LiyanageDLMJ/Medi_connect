import crypto from 'crypto';
import request from 'supertest';
import bcrypt from 'bcrypt';

// Captures reset emails instead of sending them
const mockSentLinks: { to: string; resetLink: string }[] = [];
jest.mock('../src/services/mailer', () => ({
  isEmailEnabled: () => true,
  sendPasswordResetEmail: async (mail: { to: string; resetLink: string }) => { mockSentLinks.push(mail); },
}));

import app from '../src/app';
import AuditLog from '../src/models/AuditLog';
import { resetRateLimiters } from '../src/middleware/rateLimiters';
import { RESET_COOLDOWN_MS } from '../src/services/passwordReset';
import { clearDatabase, createDoctor, startDatabase, stopDatabase, User } from './helpers';

beforeAll(startDatabase, 600000);
afterEach(async () => {
  mockSentLinks.length = 0;
  await resetRateLimiters();
  await clearDatabase();
});
afterAll(stopDatabase);

const NEW_PASSWORD = 'Galle-Fort-1663';
const INVALID_LINK = { message: 'This reset link is invalid or has expired. Please request a new one.' };

const requestReset = (email: string) => request(app).post('/auth/forgot-password').send({ email });
const resetWith = (token: unknown, newPassword = NEW_PASSWORD) =>
  request(app).post('/auth/reset-password').send({ token, newPassword });

const tokenFromLink = (link: string) => new URL(link).hash.replace('#token=', '');

const storedPassword = async (userId: unknown) => (await User.findById(userId).select('+password').lean())?.password;

const doctorWithResetLink = async () => {
  const doctor = await createDoctor();
  await requestReset(doctor.email).expect(200);
  return { doctor, token: tokenFromLink(mockSentLinks[mockSentLinks.length - 1].resetLink) };
};

describe('TM-01-04 forgot password', () => {
  it('gives the same reply whether or not the account exists, and emails only real accounts', async () => {
    const doctor = await createDoctor();
    const known = await requestReset(doctor.email).expect(200);
    const unknown = await requestReset('nobody@example.com').expect(200);
    expect(known.body).toEqual(unknown.body);
    expect(mockSentLinks.map((mail) => mail.to)).toEqual([doctor.email]);
    const resetEvents = await AuditLog.find({ action: 'password_reset_request' }).lean();
    expect(resetEvents).toHaveLength(2);
    expect(resetEvents).toEqual(expect.arrayContaining([
      expect.objectContaining({ targetId: String(doctor._id) }),
      expect.objectContaining({ targetId: null }),
    ]));
  });

  it('stores only a hash of the token, which expires in 30 minutes', async () => {
    const { doctor, token } = await doctorWithResetLink();
    const stored = await User.findById(doctor._id).select('+resetPasswordToken +resetPasswordExpires').lean();
    expect(stored?.resetPasswordToken).not.toContain(token);
    expect(stored?.resetPasswordToken).toBe(crypto.createHash('sha256').update(token).digest('hex'));
    const minutesLeft = (stored!.resetPasswordExpires!.getTime() - Date.now()) / 60000;
    expect(minutesLeft).toBeGreaterThan(29);
    expect(minutesLeft).toBeLessThanOrEqual(30);
  });

  it('puts the token in the link fragment, which browsers do not send to servers', async () => {
    await doctorWithResetLink();
    const link = new URL(mockSentLinks[0].resetLink);
    expect(link.pathname).toBe('/reset-password');
    expect(link.search).toBe('');
    expect(link.hash).toMatch(/^#token=[0-9a-f]{64}$/);
  });
});

describe('TM-01-04 reset password', () => {
  it('works once and refuses the same link a second time', async () => {
    const { doctor, token } = await doctorWithResetLink();
    await resetWith(token).expect(200);
    const afterFirstReset = await storedPassword(doctor._id);
    expect(await bcrypt.compare(NEW_PASSWORD, afterFirstReset!)).toBe(true);

    expect((await resetWith(token, 'Second-Try-2024').expect(400)).body).toEqual(INVALID_LINK);
    expect(await storedPassword(doctor._id)).toBe(afterFirstReset);
  });

  it('lets only one of two simultaneous uses of a link succeed', async () => {
    const { token } = await doctorWithResetLink();
    const results = await Promise.all([resetWith(token), resetWith(token, 'Second-Try-2024')]);
    expect(results.map((res) => res.status).sort()).toEqual([200, 400]);
  });

  it('refuses an expired link', async () => {
    const { doctor, token } = await doctorWithResetLink();
    await User.updateOne({ _id: doctor._id }, { resetPasswordExpires: new Date(Date.now() - 1000) });
    expect((await resetWith(token).expect(400)).body).toEqual(INVALID_LINK);
    expect(await storedPassword(doctor._id)).toBe(doctor.password);
  });

  it('refuses an earlier link once a new one is requested', async () => {
    const { doctor, token: first } = await doctorWithResetLink();
    await User.updateOne(
      { _id: doctor._id },
      { resetPasswordLastSentAt: new Date(Date.now() - RESET_COOLDOWN_MS - 1000) }
    );
    await requestReset(doctor.email).expect(200);
    await resetWith(first).expect(400);
    await resetWith(tokenFromLink(mockSentLinks[1].resetLink)).expect(200);
  });

  it.each([
    ['a query operator', { $ne: '' }],
    ['a made-up token', 'f'.repeat(64)],
    ['the stored hash itself', 'HASH'],
    ['an empty token', ''],
  ])('refuses %s and changes no password', async (_case, token) => {
    const { doctor, token: realToken } = await doctorWithResetLink();
    const sent = token === 'HASH' ? crypto.createHash('sha256').update(realToken).digest('hex') : token;
    expect((await resetWith(sent).expect(400)).body).toEqual(INVALID_LINK);
    expect(await storedPassword(doctor._id)).toBe(doctor.password);
  });

  it('applies the password policy, and a refused password does not use up the link', async () => {
    const { token } = await doctorWithResetLink();
    await resetWith(token, 'Password123!').expect(400);
    await resetWith(token).expect(200);
  });
});
