import { Request, Response, RequestHandler } from "express";
import DegreeApplication from "../../models/DegreeApplication";
import Degree from "../../models/Degree";
import { signedInUser } from "../../middleware/requireAuth";
import { HttpError } from "../../utils/httpError";
import { MAX_PAGE_LIMIT, parsePagination, parseSearchTerm } from "../../utils/queryGuards";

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
    const safeSearch = parseSearchTerm(search);
    if (safeSearch) {
      const regexFilter = { $regex: safeSearch, $options: 'i' };
      const degrees = await Degree.find({ degreeName: regexFilter })
        .select('courseId')
        .limit(MAX_PAGE_LIMIT);

      filter.$or = [
        { name: regexFilter },
        { email: regexFilter },
        { degreeId: { $in: degrees.map(d => d.courseId) } }
      ];
    }

    const { skip, limit } = parsePagination(req.query as Record<string, unknown>);
    // Fetch applications with filters
    const applications = await DegreeApplication.find(filter)
      .sort({ submissionDate: -1 })
      .skip(skip)
      .limit(limit)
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

    // Get available filters for frontend
    const statuses = await DegreeApplication.distinct('status');
    const degrees = await Degree.find().select('courseId degreeName').limit(MAX_PAGE_LIMIT);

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
    if (error instanceof HttpError) {
      res.status(error.status).json({ success: false, message: error.message });
      return;
    }
    console.error("Error fetching applications:", error instanceof Error ? error.name : 'unknown error');
    res.status(500).json({
      success: false,
      message: "An error occurred while fetching applications"
    });
  }
};