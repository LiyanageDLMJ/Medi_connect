import express from 'express';
import User, { isUserType, USER_TYPES } from '../models/UserModel';
import { HttpError } from '../utils/httpError';
import { parsePagination, parseSearchTerm } from '../utils/queryGuards';
import { ALL_ROLES, requireRole } from '../middleware/requireRole';

const router = express.Router();
router.use(requireRole(...ALL_ROLES));

// GET /users?search=&userType=
router.get('/', async (req, res) => {
  try {
    const { search = '', userType } = req.query as { search?: unknown; userType?: unknown };
    const criteria: Record<string, unknown> = {};
    if (userType !== undefined && userType !== '') {
      const matchedType = isUserType(userType) ? USER_TYPES.find((t) => t === userType) : undefined;
      if (!matchedType) {
        res.status(400).json({ message: 'Invalid user type.' });
        return;
      }
      criteria.userType = { $eq: matchedType };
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
      return res.status(err.status).json({ message: err.message });
    }
    console.error('User list error:', err instanceof Error ? err.name : 'unknown error');
    res.status(500).json({ message: 'Server error' });
  }
});

export default router;
