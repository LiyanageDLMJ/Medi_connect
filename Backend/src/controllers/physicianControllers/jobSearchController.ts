import { Request, Response } from 'express';
import Job from '../../models/Job';

// Fetch jobs based on filters
export const searchJobs = async (req: Request, res: Response) => {
  try {
    const { searchText, hospital, location, type, salary, status } = req.query;
    
    const filter: any = {};
    if (searchText) {
      const escaped = String(searchText).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      filter.title = { $regex: escaped, $options: 'i' };
    }
    if (hospital) filter.hospital = hospital;
    if (location) filter.location = location;
    if (type) filter.type = type;
    if (salary) filter.salary = salary;
    if (status) filter.status = status;

    const jobs = await Job.find(filter).limit(50);
    res.json(jobs);
  } catch (error) {
    console.error("Server Error:", error instanceof Error ? error.name : 'unknown error');
    res.status(500).json({ message: 'Server Error' });
  }
};


// Get all jobs (existing)
export const getAllJobs = async (req: Request, res: Response) => {
  try {
    const jobs = await Job.find().sort({ postedDate: -1 });
    res.status(200).json(jobs);
  } catch (error: any) {
    console.error("Failed to fetch jobs:", error instanceof Error ? error.name : 'unknown error');
    res.status(500).json({ 
      message: "Failed to fetch jobs"
    });
  }
};

// Get single job by ID (NEW - this was missing)
export const getJobById = async (req: Request, res: Response) => {
  try {
    const { jobId } = req.params;
    
    
    if (!jobId) {
      return res.status(400).json({ message: "Job ID is required" });
    }
    
    const job = await Job.findById(jobId);
    
    if (!job) {
      return res.status(404).json({ message: "Job not found" });
    }
    
    res.status(200).json(job);
  } catch (error: any) {
    console.error("Error fetching job details:", error instanceof Error ? error.name : 'unknown error');
    res.status(500).json({ 
      message: "Failed to fetch job details"
    });
  }
};