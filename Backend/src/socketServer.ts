import { Server, Socket } from "socket.io";
import { Server as HttpServer } from "node:http";
import { getConfig } from "./Config/env";
import Message from './models/MessageModel';
import { AuthUser, verifySessionToken } from "./services/sessionToken";
import { withAuditTransaction, writeAuditEvent } from "./utils/auditLog";
import { allowSocketMessage, TOO_MANY_MESSAGES } from "./middleware/rateLimiters";

export const UNAUTHORIZED = 'unauthorized';

interface SessionData {
  user: AuthUser;
}

type MessageAck = (reply: { ok: boolean; message?: string }) => void;

const OBJECT_ID = /^[0-9a-f]{24}$/i;
const roomOf = (userId: string) => `user:${userId}`;
const sessionUser = (socket: Socket): AuthUser => (socket.data as SessionData).user;
const textOrUndefined = (value: unknown) => (typeof value === 'string' ? value : undefined);

const authenticate = (socket: Socket, next: (err?: Error) => void) => {
  const session = verifySessionToken(socket.handshake.auth?.token);
  if (!session) {
    void writeAuditEvent({
      actorId: 'anonymous',
      actorRole: 'anonymous',
      action: 'socket_authentication',
      targetId: null,
      result: 'denied',
      ipAddress: socket.handshake.address || 'unknown',
    }).then(() => next(new Error(UNAUTHORIZED)), () => next(new Error(UNAUTHORIZED)));
    return;
  }
  (socket.data as SessionData).user = session.user;
  const expiryTimer = setTimeout(() => socket.disconnect(true), session.expiresAtMs - Date.now());
  socket.once('disconnect', () => clearTimeout(expiryTimer));
  next();
};

const sendMessage = async (io: Server, socket: Socket, payload: unknown, ack: MessageAck) => {
  const sender = sessionUser(socket);
  if (!allowSocketMessage(sender.id)) {
    ack({ ok: false, message: TOO_MANY_MESSAGES });
    return;
  }
  if (typeof payload !== 'object' || payload === null) {
    await writeAuditEvent({
      actorId: sender.id,
      actorRole: sender.userType,
      action: 'message_send',
      targetId: null,
      result: 'denied',
      ipAddress: socket.handshake.address || 'unknown',
    });
    ack({ ok: false, message: 'The message could not be sent.' });
    return;
  }
  const { to, from, message, fileUrl, fileType } = payload as Record<string, unknown>;
  if (from !== undefined && from !== sender.id) {
    await writeAuditEvent({
      actorId: sender.id,
      actorRole: sender.userType,
      action: 'message_send',
      targetId: typeof to === 'string' && OBJECT_ID.test(to) ? to : null,
      result: 'denied',
      ipAddress: socket.handshake.address || 'unknown',
    });
    ack({ ok: false, message: 'You can only send messages as yourself.' });
    return;
  }
  if (typeof to !== 'string' || !OBJECT_ID.test(to)) {
    await writeAuditEvent({
      actorId: sender.id,
      actorRole: sender.userType,
      action: 'message_send',
      targetId: null,
      result: 'denied',
      ipAddress: socket.handshake.address || 'unknown',
    });
    ack({ ok: false, message: 'The message could not be sent.' });
    return;
  }

  const saved = await withAuditTransaction({
    actorId: sender.id,
    actorRole: sender.userType,
    action: 'message_send',
    targetId: to,
    result: 'success',
    ipAddress: socket.handshake.address || 'unknown',
  }, async (session) => {
    const [created] = await Message.create([{
      senderId: sender.id,
      receiverId: to,
      content: textOrUndefined(message),
      fileUrl: textOrUndefined(fileUrl),
      fileType: textOrUndefined(fileType),
    }], { session });
    return created;
  });
  io.to(roomOf(to)).to(roomOf(sender.id)).emit("receive_message", {
    _id: saved._id,
    from: sender.id,
    to,
    message: saved.content,
    fileUrl: saved.fileUrl,
    fileType: saved.fileType,
    userType: sender.userType,
    createdAt: saved.createdAt,
  });
  ack({ ok: true });
};

export const attachSocket = (httpServer: HttpServer): Server => {
  const io = new Server(httpServer, {
    cors: { origin: [getConfig().frontendUrl] },
  });

  io.use(authenticate);

  io.on("connection", (socket) => {
    socket.join(roomOf(sessionUser(socket).id));
    socket.on("send_message", (payload: unknown, ack?: unknown) => {
      const reply: MessageAck = typeof ack === 'function' ? (ack as MessageAck) : () => undefined;
      sendMessage(io, socket, payload, reply).catch((err: unknown) => {
        console.error('Socket message could not be saved:', err instanceof Error ? err.name : 'unknown error');
        reply({ ok: false, message: 'The message could not be sent.' });
      });
    });
  });

  return io;
};
