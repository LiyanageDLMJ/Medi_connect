import express, { Request, Response } from "express";
import upload from "../../middleware/multerConfig"; // Import multer configuration
import { uploadLimiter } from "../../middleware/rateLimiters";
import { CANDIDATE_ROLES, requireRole } from "../../middleware/requireRole";
import {
  addJobApplication,
  getAllJobApplications,
  getJobApplicationById,
  deleteJobApplication,
  getUserApplications,

  getApplicationsByEmail,
} from "../../controllers/physicianControllers/jobApplicationController";

const router = express.Router();

// Route to add a new job application with file upload
router.post("/addApplication", requireRole(...CANDIDATE_ROLES), uploadLimiter, upload.single("cv"), addJobApplication as express.RequestHandler);

// Route to get all job applications (recruiter's own jobs only)
router.get("/getApplications", requireRole("Recruiter"), getAllJobApplications);

// Route to get a single job application by ID (applicant or owning recruiter)
router.get("/getApplication/:id", requireRole("Doctor", "MedicalStudent", "Recruiter"), getJobApplicationById as express.RequestHandler);

// Route to delete a job application by ID (applicant only)
router.delete("/deleteApplication/:id", requireRole(...CANDIDATE_ROLES), deleteJobApplication as express.RequestHandler);

// Get all applications for a user (self only)
router.get("/user/:userId", requireRole(...CANDIDATE_ROLES), getUserApplications);

// Get single application details (self only)
router.get("/:id", requireRole(...CANDIDATE_ROLES), getApplicationsByEmail as express.RequestHandler);



export default router;