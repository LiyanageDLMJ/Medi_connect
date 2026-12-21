import { Request } from 'express';
import mongoose, { ClientSession } from 'mongoose';
import AuditLog, { AuditResult } from '../models/AuditLog';

interface TrustedActor {
  id?: string;
  userId?: string;
  role?: string;
  userType?: string;
}

export interface AuditEvent {
  actorId: string;
  actorRole: string;
  action: string;
  targetId: string | null;
  result: AuditResult;
  ipAddress: string;
}

interface AuditRequest extends Request {
  user?: TrustedActor;
  auth?: TrustedActor;
}

type AuditWriter = (event: AuditEvent) => Promise<unknown>;
type TransactionAuditWriter = (event: AuditEvent, session: ClientSession) => Promise<unknown>;

const getTrustedActor = (req: Request): TrustedActor | undefined => {
  const auditRequest = req as AuditRequest;
  return auditRequest.user || auditRequest.auth;
};

export const buildAuditEvent = (
  req: Request,
  input: Pick<AuditEvent, 'action' | 'result' | 'targetId'>,
): AuditEvent => {
  const actor = getTrustedActor(req);
  return {
    actorId: actor?.id || actor?.userId || 'anonymous',
    actorRole: actor?.role || actor?.userType || 'anonymous',
    action: input.action,
    targetId: input.targetId,
    result: input.result,
    ipAddress: req.ip || req.socket.remoteAddress || 'unknown',
  };
};

export const writeAuditEvent = async (
  event: AuditEvent,
  writer: AuditWriter = (entry) => AuditLog.create({ ...entry, createdAt: new Date() }),
): Promise<void> => {
  await writer(event);
};

export const auditRequest = async (
  req: Request,
  input: Pick<AuditEvent, 'action' | 'result' | 'targetId'>,
): Promise<void> => {
  await writeAuditEvent(buildAuditEvent(req, input));
};

export const auditMutation = async <T>(
  req: Request,
  input: Pick<AuditEvent, 'action' | 'targetId'>,
  mutation: (session: ClientSession) => Promise<T>,
  actor?: Pick<AuditEvent, 'actorId' | 'actorRole'>,
  writer?: TransactionAuditWriter,
): Promise<T> => {
  const event: AuditEvent = {
    ...buildAuditEvent(req, { ...input, result: 'success' }),
    ...actor,
  };
  return withAuditTransaction(event, mutation, writer);
};

export const withAuditTransaction = async <T>(
  event: AuditEvent,
  mutation: (session: ClientSession) => Promise<T>,
  writer: TransactionAuditWriter = (entry, session) =>
    AuditLog.create([{ ...entry, createdAt: new Date() }], { session }).then(() => undefined),
): Promise<T> => {
  const session = await mongoose.startSession();
  let auditWriteStarted = false;
  try {
    let result!: T;
    await session.withTransaction(async () => {
      result = await mutation(session);
      auditWriteStarted = true;
      await writer(event, session);
    });
    return result;
  } catch (error) {
    if (!auditWriteStarted) {
      await writeAuditEvent({ ...event, result: 'failure' });
    }
    throw error;
  } finally {
    await session.endSession();
  }
};
