import express from 'express';
import request from 'supertest';
import { errorHandler, GENERIC_ERROR } from '../src/middleware/errorHandler';

describe('error handler logging', () => {
  it('does not log exception messages or personal identifiers from the URL', async () => {
    const app = express();
    app.get('/profiles/:id', (_req, _res, next) => next(new Error('private@example.com')));
    app.use(errorHandler);
    const log = jest.spyOn(console, 'error').mockImplementation(() => undefined);

    try {
      const response = await request(app).get('/profiles/private-user-id');

      expect(response.status).toBe(500);
      expect(response.body).toEqual({ message: GENERIC_ERROR });
      expect(log).toHaveBeenCalledWith('Unhandled request error:', 'Error');
      expect(JSON.stringify(log.mock.calls)).not.toContain('private@example.com');
      expect(JSON.stringify(log.mock.calls)).not.toContain('private-user-id');
    } finally {
      log.mockRestore();
    }
  });
});
