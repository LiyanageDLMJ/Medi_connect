import express from 'express';
import { Types } from 'mongoose';
import Message from '../models/MessageModel';
import { signedInUser } from '../middleware/requireAuth';
import { ACCESS_DENIED, ALL_ROLES, requireRole } from '../middleware/requireRole';
import { isConversationMember } from '../services/accessControl';
import { auditMutation, auditRequest } from '../utils/auditLog';
import { parsePagination } from '../utils/queryGuards';

const router = express.Router();
router.use(requireRole(...ALL_ROLES));

const isValidObjectId = (value: unknown): value is string =>
  typeof value === 'string' && Types.ObjectId.isValid(value) && /^[0-9a-fA-F]{24}$/.test(value);

const conversationBetween = (userId: string, otherUserId: string) => ({
  $or: [
    { senderId: userId, receiverId: otherUserId },
    { senderId: otherUserId, receiverId: userId },
  ],
});

const involving = (userId: string) => ({ $or: [{ senderId: userId }, { receiverId: userId }] });

// GET /messages?user2=
router.get('/', async (req, res) => {
  const me = signedInUser(req).id;
  const { user2 } = req.query as { user2?: string };
  if (user2 !== undefined && !isValidObjectId(user2)) {
    return res.status(400).json({ message: 'Invalid user ID format' });
  }
  try {
    const { skip, limit } = parsePagination(req.query as Record<string, unknown>);
    const filter = user2 ? conversationBetween(me, String(user2)) : involving(me);
    const msgs = await Message.find(filter).sort({ createdAt: 1 }).skip(skip).limit(limit);
    res.json(msgs);
  } catch (err) {
    console.error('Fetch messages error:', err instanceof Error ? err.name : 'unknown error');
    res.status(500).json({ message: 'Server error' });
  }
});

// POST /messages
router.post('/', async (req, res) => {
  try {
    const me = signedInUser(req).id;
    const { receiverId, content, fileUrl, fileType } = req.body ?? {};
    const senderId = signedInUser(req).id;
    const msg = await auditMutation(
      req,
      { action: 'message_create', targetId: typeof receiverId === 'string' ? receiverId : null },
      async (session) => {
        const [created] = await Message.create([{ senderId, receiverId, content, fileUrl, fileType }], { session });
        return created;
      },
    );
    res.status(201).json(msg);
  } catch (err) {
    console.error('Save message error:', err instanceof Error ? err.name : 'unknown error');
    res.status(500).json({ message: 'Server error' });
  }
});

// DELETE /messages/:id - delete a single message by ID (conversation members only)
router.delete('/:id', async (req, res) => {
  try {
    const user = signedInUser(req);
    const { id } = req.params;

    // Validate ObjectId format
    if (!isValidObjectId(id)) {
      return res.status(400).json({ message: 'Invalid message ID format' });
    }

    const existing = await Message.findById(id);
    if (!existing) {
      await auditRequest(req, { action: 'message_delete', result: 'failure', targetId: id });
      return res.status(404).json({ message: 'Message not found' });
    }
    if (!isConversationMember(existing, user)) {
      return res.status(403).json({ message: ACCESS_DENIED });
    }

    await auditMutation(
      req,
      { action: 'message_delete', targetId: id },
      (session) => Message.findOneAndDelete({
        _id: id,
        $or: [{ senderId: user.id }, { receiverId: user.id }],
      }, { session }),
    );
    res.json({ message: 'Message deleted successfully' });
  } catch (err) {
    console.error('Delete message error:', err instanceof Error ? err.name : 'unknown error');
    res.status(500).json({ message: 'Server error' });
  }
});

// DELETE /messages?user2=
router.delete('/', async (req, res) => {
  const me = signedInUser(req).id;
  const { user2 } = req.query as { user2?: string };
  if (!isValidObjectId(user2)) {
    return res.status(400).json({ message: 'Valid user2 is required' });
  }
  try {
    const result = await auditMutation(
      req,
      { action: 'conversation_delete', targetId: String(user2) },
      (session) => Message.deleteMany(conversationBetween(me, String(user2)), { session }),
    );
    res.json({ message: 'Chat cleared', deletedCount: result.deletedCount });
  } catch (err) {
    console.error('Clear chat error:', err instanceof Error ? err.name : 'unknown error');
    res.status(500).json({ message: 'Server error' });
  }
});

// GET /messages/latest
router.get('/latest', async (req, res) => {
  const me = signedInUser(req).id;
  try {
    const { skip, limit } = parsePagination(req.query as Record<string, unknown>);
    const latest = await Message.aggregate([
      { $match: involving(me) },
      { $sort: { createdAt: -1 } },
      {
        $group: {
          _id: {
            $cond: [
              { $lte: ['$senderId', '$receiverId'] },
              { $concat: ['$senderId', '-', '$receiverId'] },
              { $concat: ['$receiverId', '-', '$senderId'] },
            ],
          },
          doc: { $first: '$$ROOT' },
        },
      },
      { $replaceRoot: { newRoot: '$doc' } },
      { $sort: { createdAt: -1 } },
      { $skip: skip },
      { $limit: limit },
    ]);
    res.json(latest);
  } catch (err) {
    console.error('Fetch latest messages error:', err instanceof Error ? err.name : 'unknown error');
    res.status(500).json({ message: 'Server error' });
  }
});

export default router;
