import { Request, Response } from "express";
import JobApplication from "../../models/JobApplication";
import { parsePagination } from "../../utils/queryGuards";
import Job from "../../models/Job";
import mongoose from "mongoose";
import { signedInUser } from "../../middleware/requireAuth";
import { auditMutation } from "../../utils/auditLog";
import { ACCESS_DENIED } from "../../middleware/requireRole";
import { isRecordOwner } from "../../services/accessControl";
import { canReadApplicationCv } from "../../services/fileAccess";

// Add a new job application
export const addJobApplication = async (req: Request, res: Response) => {
  try {
    const userId = signedInUser(req).id;

    
    const { name, email, phone, experience, jobId } = req.body;
    
    // Check if jobId exists
    if (!jobId || jobId.trim() === "") {
      return res.status(400).json({ message: "Valid Job ID is required" });
    }
    
    // Find job using jobId field (not _id)
    const job = await Job.findOne({ jobId: jobId });
    if (!job) {
      return res.status(400).json({ message: "Job not found" });
    }
    
    
    // Create the job application
    const newApplication = new JobApplication({
      name,
      email,
      phone,
      experience,
      jobId: job._id, // Store as string, matching your Job model
      cv: req.file ? req.file.path : null,
      appliedDate: new Date(),
      status: 'applied',
      userId, // <-- ADD THIS LINE
    });
    
    const savedApplication = await auditMutation(
      req,
      { action: 'job_application_create', targetId: String(newApplication._id) },
      (session) => newApplication.save({ session }),
    );
    
    res.status(201).json({
      message: "Application submitted successfully",
      application: savedApplication
    });
    
  } catch (error: any) {
    console.error("Error in addJobApplication:", error instanceof Error ? error.name : 'unknown error');
    res.status(500).json({ 
      message: "Failed to submit application"
    });
  }
};

// Get all job applications (scoped to jobs owned by the signed-in recruiter)
export const getAllJobApplications = async (req: Request, res: Response) => {
  try {
    const recruiterId = signedInUser(req).id;
    const jobs = await Job.find({ recruiterId }).select("_id");
    const jobIds = jobs.map((job) => job._id);
    const { skip, limit } = parsePagination(req.query as Record<string, unknown>);
    const applications = await JobApplication.find({ jobId: { $in: jobIds } }).skip(skip).limit(limit);
    res.status(200).json(applications);
  } catch (error: any) {
    console.error("Error fetching job applications:", error instanceof Error ? error.name : 'unknown error');
    res.status(500).json({ message: "Failed to fetch applications" });
  }
};

// Get a single job application by ID (applicant or owning recruiter only)
export const getJobApplicationById = async (req: Request, res: Response) => {
  try {
    const user = signedInUser(req);
    const { id } = req.params;
    const application = await JobApplication.findById(id);

    if (!application) {
      return res.status(404).json({ message: "Application not found" });
    }
    if (!(await canReadApplicationCv(user, application))) {
      return res.status(403).json({ message: ACCESS_DENIED });
    }

    res.status(200).json(application);
  } catch (error: any) {
    console.error("Error fetching job application:", error instanceof Error ? error.name : 'unknown error');
    res.status(500).json({ message: "Failed to fetch application" });
  }
};

// Delete a job application by ID (applicant only)
export const deleteJobApplication = async (req: Request, res: Response) => {
  try {
    const user = signedInUser(req);
    const { id } = req.params;
    const application = await JobApplication.findById(id);
    if (!application) {
      return res.status(404).json({ message: "Application not found" });
    }
    if (!isRecordOwner(application.userId, user)) {
      return res.status(403).json({ message: ACCESS_DENIED });
    }

    const deletedApplication = await auditMutation(
      req,
      { action: 'job_application_delete', targetId: id },
      (session) => JobApplication.findOneAndDelete({ _id: id, userId: user.id }, { session }),
    );
    if (!deletedApplication) return res.status(404).json({ message: "Application not found" });
    return res.status(200).json({ message: "Application deleted successfully" });
  } catch (error: any) {
    console.error("Error deleting job application:", error instanceof Error ? error.name : 'unknown error');
    res.status(500).json({ message: "Failed to delete application" });
  }
};

// Get applications belonging to the signed-in user
export const getApplicationsByEmail = async (req: Request, res: Response) => {
  try {
    const user = signedInUser(req);
    const { skip, limit } = parsePagination(req.query as Record<string, unknown>);
    const applications = await JobApplication.find({ userId: user.id })
      .sort({ appliedDate: -1 })
      .skip(skip)
      .limit(limit);
    
    res.status(200).json(applications);
  } catch (error: any) {
    console.error("Failed to fetch applications:", error instanceof Error ? error.name : 'unknown error');
    res.status(500).json({ 
      message: "Failed to fetch applications"
    });
  }
};

// Get all applications for a specific user (self only)
export const getUserApplications = async (req: Request, res: Response) => {
  try {
    const user = signedInUser(req);
    const userId = req.params.userId;
    if (!isRecordOwner(userId, user)) {
      return res.status(403).json({ message: ACCESS_DENIED });
    }
    const { skip, limit } = parsePagination(req.query as Record<string, unknown>);
    const applications = await JobApplication.find({ userId })
      .populate('jobId') // <-- This will fetch the job details!
      .sort({ appliedDate: -1 })
      .skip(skip)
      .limit(limit);
    res.status(200).json(applications);
  } catch (error: any) {
    console.error("Failed to fetch applications:", error instanceof Error ? error.name : 'unknown error');
    res.status(500).json({ 
      message: "Failed to fetch applications"
    });
  }
};

