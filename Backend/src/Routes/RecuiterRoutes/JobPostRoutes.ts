import express from "express";
import { ALL_ROLES, requireRole } from "../../middleware/requireRole";
import {
  viewJobs,
  addJob,
  updateJob,
  deleteJob,
  getJobById,
  viewAllJobs,
} from "../../controllers/RecuiterControllers/jobPostController";

const router = express.Router();

// Helper to handle async errors
const asyncHandler = (fn: Function) => (req: express.Request, res: express.Response, next: express.NextFunction) => {
  Promise.resolve(fn(req, res, next)).catch(next);
};

// Route to view all job posts (current recruiter's jobs)
router.get("/viewJobs", requireRole("Recruiter"), asyncHandler(viewJobs));

// Route to view a job post by ID (catalogue detail view)
router.get("/viewJobs/:id", requireRole(...ALL_ROLES), asyncHandler(getJobById));

// Route to add a new job post
router.post("/postJobs", requireRole("Recruiter"), asyncHandler(addJob));

// Route to update a job post by ID (owning recruiter only)
router.put("/updateJobs/:id", requireRole("Recruiter"), asyncHandler(updateJob));

// Route to delete a job post by ID (owning recruiter only)
router.delete("/deleteJobs/:id", requireRole("Recruiter"), asyncHandler(deleteJob));

// Route to view all job posts (all recruiters)
router.get("/viewAllJobs", requireRole(...ALL_ROLES), asyncHandler(viewAllJobs));


export default router;
