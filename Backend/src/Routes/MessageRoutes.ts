import express from 'express';
import { Types } from 'mongoose';
import Message from '../models/MessageModel';
import { signedInUser } from '../middleware/requireAuth';
import { ACCESS_DENIED, ALL_ROLES, requireRole } from '../middleware/requireRole';
import { isConversationMember } from '../services/accessControl';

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
    const filter = user2 ? conversationBetween(me, user2) : involving(me);
    const msgs = await Message.find(filter).sort({ createdAt: 1 });
    res.json(msgs);
  } catch (err) {
    console.error('Fetch messages error', err);
    res.status(500).json({ message: 'Server error' });
  }
});

// POST /messages
router.post('/', async (req, res) => {
  try {
    const me = signedInUser(req).id;
    const { receiverId, content, fileUrl, fileType } = req.body ?? {};
    if (!isValidObjectId(receiverId)) {
      return res.status(400).json({ message: 'Invalid receiver ID format' });
    }
    // Sender is always taken from the verified session token (ignores any client-supplied senderId)
    const msg = await Message.create({ senderId: me, receiverId, content, fileUrl, fileType });
    res.status(201).json(msg);
  } catch (err) {
    console.error('Save message error', err);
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

    const msg = await Message.findById(id);
    if (!msg) {
      return res.status(404).json({ message: 'Message not found' });
    }
    if (!isConversationMember(msg, user)) {
      return res.status(403).json({ message: ACCESS_DENIED });
    }

    await Message.findByIdAndDelete(id);
    console.log(`Message ${id} deleted successfully`);
    res.json({ message: 'Message deleted successfully' });
  } catch (err) {
    console.error('Delete message error:', err);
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
    const result = await Message.deleteMany(conversationBetween(me, user2));
    res.json({ message: 'Chat cleared', deletedCount: result.deletedCount });
  } catch (err) {
    console.error('Clear chat error', err);
    res.status(500).json({ message: 'Server error' });
  }
});

// GET /messages/latest
router.get('/latest', async (req, res) => {
  const me = signedInUser(req).id;
  try {
    const msgs = await Message.find(involving(me)).sort({ createdAt: -1 });

    // Map to latest message per unique conversation
    const latestMap = new Map();
    msgs.forEach(msg => {
      // Conversation key: always store as lower id first for uniqueness
      const key = [msg.senderId, msg.receiverId].sort((a, b) => a.localeCompare(b)).join('-');
      if (!latestMap.has(key)) {
        latestMap.set(key, msg);
      }
    });
    res.json(Array.from(latestMap.values()));
  } catch (err) {
    console.error('Fetch latest messages error', err);
    res.status(500).json({ message: 'Server error' });
  }
});

export default router;
