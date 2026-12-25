import { Request, Response } from "express";
import JobPost from "../../models/Job";
import { signedInUser } from "../../middleware/requireAuth";
import { auditMutation } from "../../utils/auditLog";



// View all job posts (for current recruiter)
export const viewJobs = async (req: Request, res: Response) => {
  try {
    const recruiterId = String(signedInUser(req).id);
    const { skip, limit } = parsePagination(req.query as Record<string, unknown>);
    // Find jobs posted by this recruiter
    const jobs = await JobPost.find({ recruiterId: { $eq: recruiterId } }).skip(skip).limit(limit);
    res.status(200).json(jobs);
  } catch (error: any) {
    console.error("Failed to fetch jobs:", error instanceof Error ? error.name : 'unknown error');
    res.status(500).json({ message: "Failed to fetch jobs" });
  }
};

// Add a new job post
export const addJob = async (req: Request, res: Response) => {
  try {
    const jobData = req.body;
    jobData.recruiterId = signedInUser(req).id;
    // Auto-generate a jobId (you can improve this later)
    jobData.jobId = Math.floor(Math.random() * 100000);
    const newJob = new JobPost(jobData);
    await auditMutation(
      req,
      { action: 'job_post_create', targetId: String(newJob._id) },
      (session) => newJob.save({ session }),
    );
    res.status(201).json({ message: "Job posted successfully", job: newJob, });
  } catch (error: any) {
    console.error("Failed to post job:", error instanceof Error ? error.name : 'unknown error');
    res.status(500).json({ message: "Failed to post job" });
  }
};

// Update a job post (owning recruiter only)
export const updateJob = async (req: Request, res: Response) => {
  try {
    const user = signedInUser(req);
    const { id } = req.params;
    const updatedJob = await auditMutation(
      req,
      { action: 'job_post_update', targetId: id },
      (session) => JobPost.findOneAndUpdate(
        { jobId: id },
        req.body,
        { new: true, session },
      ),
    );
    
    res.status(200).json({ message: "Job updated successfully", job: updatedJob });
  } catch (error: any) {
    console.error("Failed to update job:", error instanceof Error ? error.name : 'unknown error');
    res.status(500).json({ message: "Failed to update job" });
  }
};

// Delete a job post (owning recruiter only)
export const deleteJob = async (req: Request, res: Response) => {
  try {
    const user = signedInUser(req);
    const { id } = req.params;
    const deletedJob = await auditMutation(
      req,
      { action: 'job_post_delete', targetId: id },
      (session) => JobPost.findByIdAndDelete(id, { session }),
    );

    if (!existing) {
      return res.status(404).json({ message: "Job not found" });
    }
    if (!isRecordOwner(existing.recruiterId, user)) {
      return res.status(403).json({ message: ACCESS_DENIED });
    }

    await JobPost.findByIdAndDelete(id);
    res.status(200).json({ message: "Job deleted successfully" });
  } catch (error: any) {
    console.error("Failed to delete job:", error instanceof Error ? error.name : 'unknown error');
    res.status(500).json({ message: "Failed to delete job" });
  }
};

// Get a single job by ID
export const getJobById = async (req: Request, res: Response) => {
  try {
    const { id } = req.params; // Extract the jobId from the URL

    // Query the database using the jobId field
    const job = await JobPost.findOne({ jobId: id });

    if (!job) {
      return res.status(404).json({ message: "Job not found" });
    }

    res.status(200).json(job);
  } catch (error: any) {
    console.error("Error fetching job by ID:", error instanceof Error ? error.name : 'unknown error');
    res.status(500).json({ message: "Failed to fetch job details" });
  }
};

// View all jobs (for job and internship page, not filtered by recruiter)
export const viewAllJobs = async (req: Request, res: Response) => {
  try {
    const { skip, limit } = parsePagination(req.query as Record<string, unknown>);
    const jobs = await JobPost.find().skip(skip).limit(limit);
    res.status(200).json(jobs);
  } catch (error: any) {
    console.error("Failed to fetch all jobs:", error instanceof Error ? error.name : 'unknown error');
    res.status(500).json({ message: "Failed to fetch all jobs" });
  }
};


