import assert from 'node:assert/strict';
import { test } from 'node:test';
import { Request } from 'express';
import AuditLog from '../models/AuditLog';
import { buildAuditEvent, writeAuditEvent } from './auditLog';

const request = (values: Record<string, unknown> = {}) =>
  Object.assign({ ip: '192.0.2.10', socket: { remoteAddress: '192.0.2.10' } }, values) as unknown as Request;

test('audit events use trusted actor data and contain no request payload', () => {
  const req = request({
    user: { id: 'user-123', userType: 'Doctor' },
    headers: { 'x-user-id': 'attacker-id' },
    body: { password: 'must-not-be-recorded', phoneNumber: '5550100' },
  });

  assert.deepEqual(buildAuditEvent(req, {
    action: 'profile_update',
    result: 'success',
    targetId: 'profile-123',
  }), {
    actorId: 'user-123',
    actorRole: 'Doctor',
    action: 'profile_update',
    targetId: 'profile-123',
    result: 'success',
    ipAddress: '192.0.2.10',
  });
});

test('unauthenticated requests are attributed to anonymous', () => {
  const event = buildAuditEvent(request({
    headers: { 'x-user-id': 'untrusted-id' },
  }), {
    action: 'sign_in',
    result: 'denied',
    targetId: null,
  });

  assert.equal(event.actorId, 'anonymous');
  assert.equal(event.actorRole, 'anonymous');
});

test('audit write failures propagate to the caller', async () => {
  const failure = new Error('audit storage unavailable');

  await assert.rejects(
    writeAuditEvent({
      actorId: 'anonymous',
      actorRole: 'anonymous',
      action: 'sign_in',
      targetId: null,
      result: 'denied',
      ipAddress: '192.0.2.10',
    }, async () => {
      throw failure;
    }),
    failure,
  );
});

test('audit records are stored in the dedicated collection with immutable fields', () => {
  assert.equal(AuditLog.collection.collectionName, 'audit_logs');
  assert.equal(AuditLog.schema.get('strict'), 'throw');

  for (const field of ['actorId', 'actorRole', 'action', 'targetId', 'result', 'ipAddress', 'createdAt']) {
    assert.equal(AuditLog.schema.path(field)?.options.immutable, true, `${field} should be immutable`);
  }
});
