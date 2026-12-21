import bcrypt from 'bcrypt';
import request from 'supertest';
import app from '../src/app';
import AuditLog from '../src/models/AuditLog';
import Doctor from '../src/models/DoctorModel';
import { auditMutation, buildAuditEvent, writeAuditEvent } from '../src/utils/auditLog';
import {
  bearer,
  clearDatabase,
  createDoctor,
  startDatabase,
  stopDatabase,
  User,
} from './helpers';

const makeRequest = (fields: Record<string, unknown> = {}) =>
  Object.assign({ ip: '192.0.2.10', socket: { remoteAddress: '192.0.2.10' } }, fields) as any;

beforeAll(startDatabase, 600000);
afterEach(async () => {
  jest.restoreAllMocks();
  await clearDatabase();
});
afterAll(stopDatabase);

describe('C-03 append-only audit logging', () => {
  it('records a successful registration with the created account as actor', async () => {
    const res = await request(app).post('/auth/register').send({
      email: 'new.doctor@example.com',
      password: 'Kandy-Lake-47',
      confirmPassword: 'Kandy-Lake-47',
      userType: 'doctor',
      name: 'New Doctor',
      profession: 'Physician',
      specialty: 'Cardiology',
      location: 'Colombo',
      higherEducation: 'yes',
    }).expect(201);

    const entry = await AuditLog.findOne({ action: 'registration' }).lean();
    expect(entry).toMatchObject({
      actorId: String(res.body.user.id),
      actorRole: 'Doctor',
      result: 'success',
    });
  });

  it('stores the actor, action, result, target, IP, and UTC timestamp without request data', async () => {
    const req = makeRequest({
      user: { id: 'user-123', userType: 'Doctor' },
      headers: { 'x-user-id': 'untrusted-id' },
      body: { password: 'must-not-be-recorded', phoneNumber: '5550100' },
    });

    await writeAuditEvent(buildAuditEvent(req, {
      action: 'profile_update',
      result: 'success',
      targetId: 'profile-123',
    }));

    const entry = await AuditLog.findOne().lean();
    expect(entry).toMatchObject({
      actorId: 'user-123',
      actorRole: 'Doctor',
      action: 'profile_update',
      targetId: 'profile-123',
      result: 'success',
      ipAddress: '192.0.2.10',
    });
    expect(entry?.createdAt.toISOString()).toMatch(/Z$/);
    expect(JSON.stringify(entry)).not.toContain('must-not-be-recorded');
    expect(JSON.stringify(entry)).not.toContain('5550100');
    expect(AuditLog.collection.collectionName).toBe('audit_logs');
  });

  it('attributes unauthenticated attempts to anonymous instead of trusting an ID header', () => {
    const entry = buildAuditEvent(makeRequest({
      headers: { 'x-user-id': 'untrusted-id' },
    }), {
      action: 'sign_in',
      result: 'denied',
      targetId: null,
    });

    expect(entry.actorId).toBe('anonymous');
    expect(entry.actorRole).toBe('anonymous');
  });

  it('does not commit a mutation if the audit insert fails', async () => {
    const req = makeRequest({ user: { id: 'user-123', userType: 'Doctor' } });

    await expect(auditMutation(
      req,
      { action: 'doctor_cv_update', targetId: 'record-123' },
      async (session) => {
        await Doctor.create([{
          name: 'Test Doctor',
          email: 'audit-rollback@example.com',
          password: 'not-a-real-password-hash',
          userType: 'Doctor',
          profession: 'Physician',
          specialty: 'Cardiology',
          location: 'Colombo',
          higherEducation: 'yes',
        }], { session });
      },
      undefined,
      async () => {
        throw new Error('audit storage unavailable');
      },
    )).rejects.toThrow('audit storage unavailable');

    await expect(Doctor.countDocuments({ email: 'audit-rollback@example.com' })).resolves.toBe(0);
  });

  it('rejects attempts to edit or delete audit entries', async () => {
    await writeAuditEvent({
      actorId: 'anonymous',
      actorRole: 'anonymous',
      action: 'sign_in',
      targetId: null,
      result: 'denied',
      ipAddress: '192.0.2.10',
    });

    await expect(AuditLog.updateOne({}, { action: 'changed' })).rejects.toThrow('append-only');
    await expect(AuditLog.deleteMany({})).rejects.toThrow('append-only');
    await expect(AuditLog.countDocuments()).resolves.toBe(1);
  });

  it('records failed sign-ins as anonymous and omits credentials', async () => {
    const password = await bcrypt.hash('Valid-Passw0rd', 4);
    const doctor = await createDoctor({ password });

    await request(app).post('/auth/login').send({
      email: doctor.email,
      password: 'Wrong-Passw0rd',
    }).expect(401);

    const entry = await AuditLog.findOne({ action: 'sign_in' }).lean();
    expect(entry).toMatchObject({ actorId: 'anonymous', actorRole: 'anonymous', result: 'denied' });
    expect(JSON.stringify(entry)).not.toContain('Wrong-Passw0rd');
    expect(JSON.stringify(entry)).not.toContain(doctor.email);
  });

  it('records an unauthenticated route denial before returning 401', async () => {
    await request(app).get('/profile').expect(401);

    const entry = await AuditLog.findOne({ action: 'access_denied' }).lean();
    expect(entry).toMatchObject({
      actorId: 'anonymous',
      actorRole: 'anonymous',
      result: 'denied',
    });
  });

  it('rolls back a profile update when audit storage fails', async () => {
    const doctor = await createDoctor();
    jest.spyOn(AuditLog, 'create').mockRejectedValue(new Error('audit storage unavailable'));

    await request(app)
      .put('/profile')
      .set('Authorization', bearer(doctor))
      .send({ bio: 'must not be saved' })
      .expect(500);

    const stored = await User.findById(doctor._id).lean();
    expect(stored?.bio).toBe('');
  });

  it('does not expose audit records through an application route', async () => {
    const doctor = await createDoctor();
    await request(app).get('/audit-logs').set('Authorization', bearer(doctor)).expect(404);
  });
});
