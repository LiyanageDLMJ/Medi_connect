import express, { Request, Response, RequestHandler } from 'express';
import { 
  getApplications, 
  markAsViewed, 
  updateStatus 
} from '../../controllers/RecuiterControllers/jobApplicationControllerByRecuiter';
import { validateBody } from '../../middleware/c02Validation';
import { applicationStatusSchema } from '../../validation/c02Schemas';
import { requireRole } from '../../middleware/requireRole';

const router = express.Router();
router.use(requireRole('Recruiter'));

// Get all applications
router.get('/getApplications', getApplications as RequestHandler);

// Mark application as viewed
router.patch('/markAsViewed/:id', markAsViewed as RequestHandler);

// Update application status
router.patch('/updateStatus/:id', validateBody(applicationStatusSchema), updateStatus as RequestHandler);



export default router;