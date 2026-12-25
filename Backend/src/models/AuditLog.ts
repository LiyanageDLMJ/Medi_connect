import mongoose, { Schema } from 'mongoose';

export type AuditResult = 'success' | 'failure' | 'denied';

export interface IAuditLog {
  actorId: string;
  actorRole: string;
  action: string;
  targetId: string | null;
  result: AuditResult;
  ipAddress: string;
  createdAt: Date;
}

const auditLogSchema = new Schema<IAuditLog>({
  actorId: { type: String, required: true, immutable: true },
  actorRole: { type: String, required: true, immutable: true },
  action: { type: String, required: true, immutable: true },
  targetId: { type: String, default: null, immutable: true },
  result: { type: String, enum: ['success', 'failure', 'denied'], required: true, immutable: true },
  ipAddress: { type: String, required: true, immutable: true },
  createdAt: { type: Date, default: Date.now, immutable: true },
}, {
  collection: 'audit_logs',
  strict: 'throw',
  versionKey: false,
});

const rejectMutation = () => {
  throw new Error('Audit log entries are append-only');
};

auditLogSchema.pre('updateOne', rejectMutation);
auditLogSchema.pre('updateMany', rejectMutation);
auditLogSchema.pre('findOneAndUpdate', rejectMutation);
auditLogSchema.pre('replaceOne', rejectMutation);
auditLogSchema.pre('findOneAndReplace', rejectMutation);
auditLogSchema.pre('deleteOne', rejectMutation);
auditLogSchema.pre('deleteMany', rejectMutation);
auditLogSchema.pre('findOneAndDelete', rejectMutation);
auditLogSchema.pre('save', function () {
  if (!this.isNew) {
    rejectMutation();
  }
});

export default mongoose.model<IAuditLog>('AuditLog', auditLogSchema);
