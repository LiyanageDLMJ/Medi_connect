import fs from 'fs';
import http from 'http';
import https from 'https';
import { getConfig } from './Config/env';

const start = async () => {
  // Check the settings first, before any module that uses them is loaded.
  const config = getConfig();

  const { default: app } = await import('./app');
  const { default: connectDB } = await import('./Config/db');
  const { attachSocket } = await import('./socketServer');

  await connectDB();

  const server = config.tls
    ? https.createServer(
        {
          cert: fs.readFileSync(config.tls.certFile),
          key: fs.readFileSync(config.tls.keyFile),
          minVersion: 'TLSv1.2',
        },
        app
      )
    : http.createServer(app);

  attachSocket(server);
  server.listen(config.port, () => {
    console.log(`Server and Socket.IO are running on port ${config.port}`);
  });
};

start().catch((err) => {
  // The message names the problem. The stack and settings are not printed.
  console.error('Start-up failed:', err instanceof Error ? err.message : 'unknown error');
  process.exit(1);
});
