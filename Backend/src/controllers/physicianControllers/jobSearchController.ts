import { Request, Response } from 'express';
import Job from '../../models/Job';
import { HttpError } from '../../utils/httpError';
import { parsePagination, parseSearchTerm } from '../../utils/queryGuards';

// Fetch jobs based on filters
export const searchJobs = async (req: Request, res: Response) => {
  try {
    const { searchText, hospital, location, type, salary, status } = req.query;
    const { skip, limit } = parsePagination(req.query as Record<string, unknown>);
    
    const filter: any = {};
    const safeSearch = parseSearchTerm(searchText);
    if (safeSearch) {
      filter.title = { $regex: safeSearch, $options: 'i' };
    }
    if (hospital) filter.hospital = hospital;
    if (location) filter.location = location;
    if (type) filter.type = type;
    if (salary) filter.salary = salary;
    if (status) filter.status = status;

    const jobs = await Job.find(filter).skip(skip).limit(limit);
    res.json(jobs);
  } catch (error) {
    if (error instanceof HttpError) {
      res.status(error.status).json({ message: error.message });
      return;
    }
    console.error("Server Error:", error);
    res.status(500).json({ message: 'Server Error' });
  }
};


// Get all jobs (existing)
export const getAllJobs = async (req: Request, res: Response) => {
  try {
    const { skip, limit } = parsePagination(req.query as Record<string, unknown>);
    const jobs = await Job.find().sort({ postedDate: -1 }).skip(skip).limit(limit);
    res.status(200).json(jobs);
  } catch (error: any) {
    console.error("Failed to fetch jobs:", error);
    res.status(500).json({ 
      message: "Failed to fetch jobs"
    });
  }
};

// Get single job by ID (NEW - this was missing)
export const getJobById = async (req: Request, res: Response) => {
  try {
    const { jobId } = req.params;
    
    console.log(`Fetching job with ID: ${jobId}`);
    
    if (!jobId) {
      return res.status(400).json({ message: "Job ID is required" });
    }
    
    const job = await Job.findById(jobId);
    
    if (!job) {
      return res.status(404).json({ message: "Job not found" });
    }
    
    res.status(200).json(job);
  } catch (error: any) {
    console.error("Error fetching job details:", error);
    res.status(500).json({ 
      message: "Failed to fetch job details"
    });
  }
};