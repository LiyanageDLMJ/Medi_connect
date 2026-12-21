import { Request, Response, RequestHandler } from "express";
import DegreeApplication from "../../models/DegreeApplication";
import Degree from "../../models/Degree";
import { signedInUser } from "../../middleware/requireAuth";

export const viewDegreeApplications: RequestHandler = async (req: Request, res: Response) => {
  try {
    const instituteId = signedInUser(req).id;
    const { 
      status, 
      fromDate, 
      toDate, 
      degreeId,
      search 
    } = req.query;

    // Scope strictly to degrees owned by this educational institute (TM-06-03)
    const ownedDegrees = await Degree.find({ instituteId }).select('courseId degreeName');
    const ownedCourseIds = ownedDegrees.map(d => d.courseId);

    // Build filter object
    const filter: any = {
      degreeId: { $in: ownedCourseIds },
    };

    // Status filter
    if (status) {
      filter.status = status;
    }

    // Date range filter
    if (fromDate || toDate) {
      filter.submissionDate = {};
      if (fromDate) {
        filter.submissionDate.$gte = new Date(fromDate as string);
      }
      if (toDate) {
        filter.submissionDate.$lte = new Date(toDate as string);
      }
    }

    // Degree program filter (must stay within owned degrees)
    if (degreeId) {
      const requestedId = Number(degreeId);
      filter.degreeId = ownedCourseIds.includes(requestedId) ? requestedId : -1;
    }

    // Search filter (name, email, or degree name)
    if (search) {
      const searchRegex = new RegExp(search as string, 'i');
      const matchingDegrees = ownedDegrees.filter(d => searchRegex.test(d.degreeName));

      filter.$or = [
        { name: searchRegex },
        { email: searchRegex },
        { degreeId: { $in: matchingDegrees.map(d => d.courseId) } }
      ];
    }

    // Fetch applications with filters
    const applications = await DegreeApplication.find(filter)
      .sort({ submissionDate: -1 })
      .lean();

    // Transform data
    const transformedApplications = applications.map((app) => ({
      id: app._id.toString(),
      degreeId: app.degreeId.toString(),
      degreeName: app.degreeName,
      institution: app.institution,
      name: app.name,
      email: app.email,
      phone: app.phone || "",
      currentEducation: app.currentEducation || "",
      linkedIn: app.linkedIn || "",
      portfolio: app.portfolio || "",
      additionalInfo: app.additionalInfo || "",
      status: app.status,
      appliedDate: app.submissionDate.toISOString().split("T")[0],
    }));

    // Get available filters scoped to this institute's degrees
    const statuses = await DegreeApplication.distinct('status', { degreeId: { $in: ownedCourseIds } });

    res.status(200).json({
      applications: transformedApplications,
      filters: {
        statuses,
        degrees: ownedDegrees.map(d => ({
          id: d.courseId,
          name: d.degreeName
        }))
      }
    });
  } catch (error: unknown) {
    console.error("Error fetching applications:", error);
    res.status(500).json({
      success: false,
      message: "An error occurred while fetching applications"
    });
  }
};