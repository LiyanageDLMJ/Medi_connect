import express from 'express';
import Message from '../models/MessageModel';
import { signedInUser } from '../middleware/requireAuth';
import { auditMutation, auditRequest } from '../utils/auditLog';

const router = express.Router();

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
  try {
    const filter = user2 ? conversationBetween(me, String(user2)) : involving(me);
    const msgs = await Message.find(filter).sort({ createdAt: 1 });
    res.json(msgs);
  } catch (err) {
    console.error('Fetch messages error:', err instanceof Error ? err.name : 'unknown error');
    res.status(500).json({ message: 'Server error' });
  }
});

// POST /messages
router.post('/', async (req, res) => {
  try {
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

// DELETE /messages/:id - delete a single message by ID
router.delete('/:id', async (req, res) => {
  try {
    const { id } = req.params;

    // Validate ObjectId format
    if (!id || !/^[0-9a-fA-F]{24}$/.test(id)) {
      return res.status(400).json({ message: 'Invalid message ID format' });
    }

    const existing = await Message.findById(id);
    if (!existing) {
      await auditRequest(req, { action: 'message_delete', result: 'failure', targetId: id });
      return res.status(404).json({ message: 'Message not found' });
    }

    await auditMutation(
      req,
      { action: 'message_delete', targetId: id },
      (session) => Message.findByIdAndDelete(id, { session }),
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
  if (!user2) {
    return res.status(400).json({ message: 'user2 is required' });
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
    console.error('Fetch latest messages error:', err instanceof Error ? err.name : 'unknown error');
    res.status(500).json({ message: 'Server error' });
  }
});

export default router;
