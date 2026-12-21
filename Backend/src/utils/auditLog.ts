import { Request } from 'express';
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
