import fs from 'fs';
import os from 'os';
import path from 'path';
import {
  rejectMongoOperators,
  validateBody,
  validateQuery,
  validateUploadedFileContent,
  validateStorageUrlFileContent,
  stripSensitiveProfileFields,
} from '../src/middleware/c02Validation';
import { applicationStatusSchema, jobSearchSchema, profileUpdateSchema } from '../src/validation/c02Schemas';

describe('C-02 input validation', () => {
  test.each([
    [{ status: { $ne: 'CLOSED' } }, {}],
    [{}, { status: { $ne: 'CLOSED' } }],
  ])('rejects MongoDB operators', (body, query) => {
    const req = { body, query };
    const res = {
      status: jest.fn().mockReturnThis(),
      json: jest.fn().mockReturnThis(),
    };
    const next = jest.fn();

    rejectMongoOperators(req as any, res as any, next);

    expect(res.status).toHaveBeenCalledWith(400);
    expect(next).not.toHaveBeenCalled();
  });

  test('rejects invalid schemas', () => {
    expect(profileUpdateSchema.safeParse({ name: 'User', password: 'secret' }).success).toBe(false);
    expect(jobSearchSchema.safeParse({ status: 'OPEN', extra: true }).success).toBe(false);
    expect(jobSearchSchema.safeParse({ status: 3 }).success).toBe(false);
    expect(applicationStatusSchema.safeParse({ status: 'unknown' }).success).toBe(false);
  });

  test('allows and replaces a body with parsed fields', () => {
    const req = { body: { name: 'User' } };
    const res = {
      status: jest.fn().mockReturnThis(),
      json: jest.fn().mockReturnThis(),
    };
    const next = jest.fn();

    validateBody(profileUpdateSchema)(req as any, res as any, next);

    expect(req.body).toEqual({ name: 'User' });
    expect(next).toHaveBeenCalled();
  });

  test('strips sensitive profile fields before strict validation', () => {
    const req = { body: { name: 'User', password: 'changed' } };
    const next = jest.fn();

    stripSensitiveProfileFields(req as any, {} as any, next);

    expect(req.body).toEqual({ name: 'User' });
    expect(next).toHaveBeenCalled();
  });

  test('validates query parameters', () => {
    const res = {
      status: jest.fn().mockReturnThis(),
      json: jest.fn().mockReturnThis(),
    };
    const next = jest.fn();
    const req = { query: { status: 'OPEN' } };

    validateQuery(jobSearchSchema)(req as any, res as any, next);

    expect(next).toHaveBeenCalled();
  });

  test('validates uploaded PDF content', () => {
    const filePath = path.join(os.tmpdir(), `c02-${process.pid}.pdf`);
    fs.writeFileSync(filePath, '%PDF-1.7 test');
    const req = { file: { path: filePath } };
    const res = {
      status: jest.fn().mockReturnThis(),
      json: jest.fn().mockReturnThis(),
    };
    const next = jest.fn();

    validateUploadedFileContent('pdf')(req as any, res as any, next);

    expect(next).toHaveBeenCalled();
  });

  test('rejects uploaded files with invalid content', () => {
    const filePath = path.join(os.tmpdir(), `c02-${process.pid}.bin`);
    fs.writeFileSync(filePath, 'not a pdf');
    const req = { file: { path: filePath } };
    const res = {
      status: jest.fn().mockReturnThis(),
      json: jest.fn().mockReturnThis(),
    };

    validateUploadedFileContent('pdf')(req as any, res as any, jest.fn());

    expect(res.status).toHaveBeenCalledWith(400);
    expect(fs.existsSync(filePath)).toBe(false);
  });

  test('validates storage URL file content', async () => {
    const fetchMock = jest.spyOn(global, 'fetch').mockResolvedValue({
      ok: true,
      arrayBuffer: async () => Uint8Array.from(Buffer.from('%PDF-1.7')).buffer,
    } as Response);
    const req = { body: { resumeRawUrl: 'https://storage.example/cv.pdf' } };
    const res = {
      status: jest.fn().mockReturnThis(),
      json: jest.fn().mockReturnThis(),
    };
    const next = jest.fn();

    await validateStorageUrlFileContent('pdf')(req as any, res as any, next);

    expect(next).toHaveBeenCalled();
    fetchMock.mockRestore();
  });
});
