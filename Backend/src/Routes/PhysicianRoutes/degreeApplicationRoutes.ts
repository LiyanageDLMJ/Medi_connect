// Routes/PhysicianRoutes/DegreeApplicationRoutes.ts
import express from 'express';
import { submitApplication } from '../../controllers/physicianControllers/degreeApplicationController.ts';
import { CANDIDATE_ROLES, requireRole } from '../../middleware/requireRole';

const router = express.Router();

// POST route for submitting degree applications
router.post('/apply', requireRole(...CANDIDATE_ROLES), (req, res) => {
  submitApplication(req, res).catch(err => {
    console.error('Route handler error:', err instanceof Error ? err.name : 'unknown error');
    res.status(500).json({
      success: false,
      message: 'Internal server error'
    });
  });
});

export default router;