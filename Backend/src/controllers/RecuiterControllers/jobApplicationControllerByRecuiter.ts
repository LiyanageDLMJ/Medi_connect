import { Request, Response } from 'express';
import JobApplication from '../../models/JobApplication';
import Job from '../../models/Job'; // Make sure this import is present
import { signedInUser } from '../../middleware/requireAuth';
import { ACCESS_DENIED } from '../../middleware/requireRole';
import { ownsJob } from '../../services/accessControl';
import { parsePagination } from '../../utils/queryGuards';

// Get all job applications
export const getApplications = async (req: Request, res: Response) => {
  try {
    const recruiterId = signedInUser(req).id;

    // Find all jobs posted by this recruiter
    const jobs = await Job.find({ recruiterId });
    const jobIds = jobs.map(job => job._id);

    const { skip, limit } = parsePagination(req.query as Record<string, unknown>);
    // Find all applications for those jobs
    const applications = await JobApplication.find({ jobId: { $in: jobIds } })
      .populate('jobId', 'title hospitalName location department')
      .sort({ appliedDate: -1 })
      .skip(skip)
      .limit(limit);

    res.status(200).json(applications);
  } catch (error: any) {
    console.error("Failed to fetch applications:", error);
    res.status(500).json({ 
      message: "Failed to fetch applications"
    });
  }
};

// Mark application as viewed (owning recruiter only)
export const markAsViewed = async (req: Request, res: Response) => {
  try {
    const { id } = req.params;
    const recruiterId = signedInUser(req).id;

    const existing = await JobApplication.findById(id);
    if (!existing) {
      return res.status(404).json({ message: "Application not found" });
    }
    if (!(await ownsJob(existing.jobId, recruiterId))) {
      return res.status(403).json({ message: ACCESS_DENIED });
    }

    const application = await JobApplication.findByIdAndUpdate(
      id,
      {
        viewedByRecruiter: true,
        viewedAt: new Date(),
        recruiterId: recruiterId,
      },
      { new: true }
    );

    res.status(200).json({
      message: "Application marked as viewed",
      application
    });
  } catch (error: any) {
    console.error('Error marking as viewed:', error);
    res.status(500).json({ 
      message: "Failed to mark application as viewed"
    });
  }
};

// Update application status (owning recruiter only)
export const updateStatus = async (req: Request, res: Response) => {
  try {
    const { id } = req.params;
    const recruiterId = signedInUser(req).id;
    const { status, recruiterFeedback } = req.body;

    const existing = await JobApplication.findById(id);
    if (!existing) {
      return res.status(404).json({ message: "Application not found" });
    }
    if (!(await ownsJob(existing.jobId, recruiterId))) {
      return res.status(403).json({ message: ACCESS_DENIED });
    }

    console.log('Updating application:', id, 'with status:', status);

    const application = await JobApplication.findByIdAndUpdate(
      id,
      {
        status,
        recruiterFeedback: recruiterFeedback || '',
        lastUpdate: new Date(),
      },
      { new: true }
    ).populate('jobId', 'title hospitalName location');

    res.status(200).json({
      message: "Application status updated successfully",
      application
    });
  } catch (error: any) {
    console.error('Error updating status:', error);
    res.status(500).json({ 
      message: "Failed to update application status"
    });
  }
};
