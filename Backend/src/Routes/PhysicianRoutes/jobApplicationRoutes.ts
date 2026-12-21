import express, { Request, Response } from "express";
import upload from "../../middleware/multerConfig"; // Import multer configuration
import { uploadLimiter } from "../../middleware/rateLimiters";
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
router.post("/addApplication", uploadLimiter, upload.single("cv"), addJobApplication as express.RequestHandler);

// Route to get all job applications
router.get("/getApplications", getAllJobApplications);

// Route to get a single job application by ID
router.get("/getApplication/:id", getJobApplicationById as express.RequestHandler);

// Route to delete a job application by ID
router.delete("/deleteApplication/:id", deleteJobApplication as express.RequestHandler);

// Get all applications for a user
router.get("/user/:userId", getUserApplications);

// Get single application details
router.get("/:id", getApplicationsByEmail as express.RequestHandler);



export default router;