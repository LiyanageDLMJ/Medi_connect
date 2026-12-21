import express from 'express';
import User from '../models/UserModel';
import { HttpError } from '../utils/httpError';
import { parsePagination, parseSearchTerm } from '../utils/queryGuards';

const router = express.Router();

// GET /users?search=&userType=
router.get('/', async (req, res) => {
  try {
    const { search = '', userType } = req.query as { search?: unknown; userType?: string };
    const criteria: any = {};
    if (userType) {
      criteria.userType = userType;
    }
    const safeSearch = parseSearchTerm(search);
    if (safeSearch) {
      criteria.name = { $regex: safeSearch, $options: 'i' };
    }
    const { skip, limit } = parsePagination(req.query as Record<string, unknown>);
    const users = await User.find(
      criteria,
      { _id: 1, name: 1, userType: 1, companyName: 1, photoUrl: 1 },
      { skip, limit }
    ).lean();
    res.json(users);
  } catch (err) {
    if (err instanceof HttpError) {
      res.status(err.status).json({ message: err.message });
      return;
    }
    console.error('User list error', err);
    res.status(500).json({ message: 'Server error' });
  }
});

export default router;
