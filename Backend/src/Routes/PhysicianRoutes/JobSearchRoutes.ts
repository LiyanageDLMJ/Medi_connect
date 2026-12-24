import express, { Request, Response } from 'express';
import { searchJobs, getAllJobs, getJobById } from '../../controllers/physicianControllers/jobSearchController';
import { validateQuery } from '../../middleware/c02Validation';
import { jobSearchSchema } from '../../validation/c02Schemas';
import { ALL_ROLES, requireRole } from '../../middleware/requireRole';

const router = express.Router();
router.use(requireRole(...ALL_ROLES));

router.get('/jobs', validateQuery(jobSearchSchema), searchJobs);
router.get('/viewJobs', getAllJobs);
router.get('/job/:id', getJobById as express.RequestHandler); // Add this route for job details
// Get single job by ID (NEW - add this route)
router.get('/:jobId', getJobById as express.RequestHandler);

export default router;