import http from 'http';
import { AddressInfo } from 'net';
import { Server } from 'socket.io';
import { io as connect, Socket } from 'socket.io-client';
import { attachSocket } from '../src/socketServer';
import { resetRateLimiters } from '../src/middleware/rateLimiters';
import Message from '../src/models/MessageModel';
import { clearDatabase, createDoctor, startDatabase, stopDatabase, tokenFor } from './helpers';

let httpServer: http.Server;
let socketServer: Server;
let url: string;
const clients: Socket[] = [];

beforeAll(async () => {
  await startDatabase();
  httpServer = http.createServer();
  socketServer = attachSocket(httpServer);
  await new Promise<void>((resolve) => httpServer.listen(0, '127.0.0.1', resolve));
  url = `http://127.0.0.1:${(httpServer.address() as AddressInfo).port}`;
}, 600000);
afterEach(async () => {
  clients.splice(0).forEach((client) => client.disconnect());
  await resetRateLimiters();
  await clearDatabase();
});
afterAll(async () => {
  await new Promise((resolve) => socketServer.close(resolve));
  await stopDatabase();
});

const open = (auth?: Record<string, unknown>) => {
  const client = connect(url, { auth, transports: ['websocket'], reconnection: false, forceNew: true });
  clients.push(client);
  return client;
};

const refusal = (client: Socket) =>
  new Promise<string>((resolve, reject) => {
    client.on('connect', () => reject(new Error('the connection was accepted')));
    client.on('connect_error', (err) => resolve(err.message));
  });

const connected = (client: Socket) =>
  new Promise<void>((resolve, reject) => {
    client.on('connect', resolve);
    client.on('connect_error', reject);
  });

const signedIn = async (user: { _id: unknown; userType?: unknown }) => {
  const client = open({ token: tokenFor(user) });
  await connected(client);
  return client;
};

type Ack = { ok: boolean; message?: string };
const send = (client: Socket, payload: unknown) =>
  new Promise<Ack>((resolve) => client.emit('send_message', payload, resolve));

describe('TM-01-02 Socket.IO connections need a valid session token', () => {
  it('refuses a connection with no token', async () => {
    expect(await refusal(open())).toBe('unauthorized');
  });

  it('refuses the old register-style connection that only names a user ID', async () => {
    const doctor = await createDoctor();
    expect(await refusal(open({ userId: String(doctor._id) }))).toBe('unauthorized');
  });

  it('refuses an altered or expired token', async () => {
    const doctor = await createDoctor();
    expect(await refusal(open({ token: `${tokenFor(doctor)}x` }))).toBe('unauthorized');
    expect(await refusal(open({ token: tokenFor(doctor, { expiresIn: -1 }) }))).toBe('unauthorized');
  });

  it('closes the connection when the token expires', async () => {
    const doctor = await createDoctor();
    const client = open({ token: tokenFor(doctor, { expiresIn: 1 }) });
    await connected(client);
    const reason = await new Promise<string>((resolve) => client.on('disconnect', resolve));
    expect(reason).toBe('io server disconnect');
  });
});

describe('TM-01-02 every message is tied to the signed-in user', () => {
  it('saves and delivers the message as the token user, only to the two people in it', async () => {
    const [sender, receiver, stranger] = [await createDoctor(), await createDoctor(), await createDoctor()];
    const [senderClient, receiverClient, strangerClient] = [await signedIn(sender), await signedIn(receiver), await signedIn(stranger)];
    let strangerReceived = false;
    strangerClient.on('receive_message', () => { strangerReceived = true; });
    const delivered = new Promise<Record<string, unknown>>((resolve) => receiverClient.on('receive_message', resolve));

    expect(await send(senderClient, { to: String(receiver._id), message: 'hello' })).toEqual({ ok: true });
    expect(await delivered).toMatchObject({ from: String(sender._id), to: String(receiver._id), message: 'hello' });
    expect(await Message.findOne().lean()).toMatchObject({ senderId: String(sender._id), receiverId: String(receiver._id) });
    expect(strangerReceived).toBe(false);
  });

  it('refuses a message that names a different sender, and saves nothing', async () => {
    const [attacker, victim, receiver] = [await createDoctor(), await createDoctor(), await createDoctor()];
    const reply = await send(await signedIn(attacker), { from: String(victim._id), to: String(receiver._id), message: 'fake' });
    expect(reply).toEqual({ ok: false, message: 'You can only send messages as yourself.' });
    expect(await Message.countDocuments()).toBe(0);
  });

  it('refuses a message with no valid receiver', async () => {
    const doctor = await createDoctor();
    const client = await signedIn(doctor);
    expect((await send(client, { to: { $ne: null }, message: 'x' })).ok).toBe(false);
    expect((await send(client, 'not an object')).ok).toBe(false);
    expect(await Message.countDocuments()).toBe(0);
  });
});
