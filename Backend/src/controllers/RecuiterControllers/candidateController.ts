import { Request, Response, NextFunction, RequestHandler } from "express";
import CvDoctorUpdate from "../../models/CvUpdate";
import { Types } from "mongoose";
import { parsePagination, parseSearchTerm } from "../../utils/queryGuards";

// Helper – return same URL object for view/download
// For Supabase we simply return the raw file URL
const getResumeUrl = (url?: string) => url || "";

/*
 * Candidate Controller
 * Handles all CRUD and comparison operations for doctor CV data
 */

export const getAllCandidates: RequestHandler = async (req: Request, res: Response, next: NextFunction) => {
  try {
    const {
      specialty,
      graduationYear,
      name,
      currentLocation,
      experience,
    } = req.query as Record<string, any>;
    const { page, limit, skip } = parsePagination(req.query as Record<string, unknown>);

    const filter: Record<string, any> = {};

    if (specialty && specialty !== "All Specialties") {
      const safeSpecialty = parseSearchTerm(specialty);
      if (safeSpecialty) filter.specialization = { $regex: safeSpecialty, $options: "i" };
    }
    if (graduationYear && graduationYear !== "All Years") {
      // Handle both string and numeric year formats
      if (typeof graduationYear === 'string' && !isNaN(Number(graduationYear))) {
        filter.graduationDate = graduationYear;
      } else {
        const safeYear = parseSearchTerm(graduationYear);
        if (safeYear) filter.graduationDate = { $regex: safeYear, $options: "i" };
      }
    }
    const safeName = parseSearchTerm(name);
    if (safeName) filter.yourName = { $regex: safeName, $options: "i" };
    const safeLocation = parseSearchTerm(currentLocation);
    if (safeLocation) filter.currentLocation = { $regex: safeLocation, $options: "i" };
    const safeExperience = parseSearchTerm(experience);
    if (safeExperience) filter.experience = { $regex: safeExperience, $options: "i" };

    console.log('Filter being applied:', filter); // Debug log

    const docs = await CvDoctorUpdate.find(filter)
      .limit(limit)
      .skip(skip)
      .sort({ createdAt: -1 })
      .lean();

    console.log(`Found ${docs.length} candidates`); // Debug log

    const enhancedDocs = docs.map(doc => {
      const resumeUrl = getResumeUrl((doc as any).resumeRawUrl || '');
      
      // Ensure we have proper data transformation
      let graduationYear = 'N/A';
      if (doc.graduationDate) {
        try {
          // Try to parse as Date first
          const dateObj = new Date(doc.graduationDate as any);
          if (!isNaN(dateObj.getTime())) {
            graduationYear = dateObj.getFullYear().toString();
          } else if (typeof doc.graduationDate === 'string' || typeof doc.graduationDate === 'number') {
            // If it's already a year string/number, use it directly
            const yearStr = doc.graduationDate.toString();
            if (/^\d{4}$/.test(yearStr)) {
              graduationYear = yearStr;
            }
          }
        } catch (error) {
          console.warn('Error parsing graduation date:', doc.graduationDate);
          graduationYear = 'N/A';
        }
      }

      return {
        ...doc,
        graduationYear, // Add this field for frontend compatibility
        // Map resumeRawUrl to resumePdfUrl for frontend compatibility
        resumePdfUrl: resumeUrl,
        resumeImageUrl: resumeUrl,
        resumeDownloadUrl: resumeUrl,
        resumeRawUrl: resumeUrl, // Keep this for backward compatibility
      };
    });

    const total = await CvDoctorUpdate.countDocuments(filter);

    console.log('Sending response with', enhancedDocs.length, 'candidates'); // Debug log

    res.status(200).json({
      success: true,
      data: enhancedDocs,
      pagination: {
        current: page,
        pages: Math.ceil(total / limit),
        total,
      },
    });
  } catch (err: any) {
    console.error('Error in getAllCandidates:', err);
    next(err);
  }
};

// Helper to convert model field names
const SPECIALTY_FIELD = "specialization";
const YEAR_FIELD = "graduationDate";

// NEW: doctor name suggestions for autocomplete
export const getDoctorNameSuggestions: RequestHandler = async (req: Request, res: Response, next: NextFunction) => {
  try {
    const { name } = req.query;
    const safeName = parseSearchTerm(name);
    if (!safeName) {
      res.json([]);
      return;
    }
    const docs = await CvDoctorUpdate.find({ yourName: { $regex: safeName, $options: "i" } })
      .select("yourName")
      .limit(10)
      .sort({ yourName: 1 });
    const names = docs.map((d) => d.yourName);
    res.json(names);
  } catch (err: any) {
    next(err);
  }
};

// NEW: fetch full CV by doctor name (exact match)
export const getDoctorCvByName: RequestHandler = async (req: Request, res: Response, next: NextFunction) => {
  try {
    const { name } = req.query;

    if (typeof name !== "string" || name.trim() === "") {
      res.status(400).json({ success: false, message: "name query param required" });
      return;
    }
    const doc = await CvDoctorUpdate.findOne({ yourName: name });
    if (!doc) {
      res.status(404).json({ success: false, message: "Doctor CV not found" });
      return;
    }
    
    const resumeUrl = getResumeUrl((doc as any).resumeRawUrl || '');
    const enhancedDoc = {
      ...doc.toObject(),
      resumePdfUrl: resumeUrl,
      resumeImageUrl: resumeUrl,
      resumeDownloadUrl: resumeUrl
    };
    
    res.json({ success: true, data: enhancedDoc });
  } catch (err: any) {
    next(err);
  }
};

export const getCandidatesBySpecialty: RequestHandler = async (req: Request, res: Response, next: NextFunction) => {
  try {
    const { specialty } = req.params;
    const safeSpecialty = parseSearchTerm(specialty);
    if (!safeSpecialty) {
      res.status(400).json({ success: false, message: "specialty parameter required" });
      return;
    }
    const { skip, limit } = parsePagination(req.query as Record<string, unknown>);
    const docs = await CvDoctorUpdate.find({ [SPECIALTY_FIELD]: { $regex: safeSpecialty, $options: "i" } })
      .sort({ [YEAR_FIELD]: -1, yourName: 1 })
      .skip(skip)
      .limit(limit)
      .lean();

    const enhancedDocs = docs.map(doc => {
      const resumeUrl = getResumeUrl((doc as any).resumeRawUrl || '');
      return {
        ...doc,
        resumePdfUrl: resumeUrl,
        resumeImageUrl: resumeUrl,
        resumeDownloadUrl: resumeUrl
      };
    });

    res.status(200).json({ success: true, data: enhancedDocs, count: enhancedDocs.length });
  } catch (err: any) {
    next(err);
  }
};

export const getCandidatesByGraduationYear: RequestHandler = async (req: Request, res: Response, next: NextFunction) => {
  try {
    const { year } = req.params;
    const { skip, limit } = parsePagination(req.query as Record<string, unknown>);
    const docs = await CvDoctorUpdate.find({ [YEAR_FIELD]: year })
      .sort({ yourName: 1 })
      .skip(skip)
      .limit(limit)
      .lean();

    const enhancedDocs = docs.map(doc => {
      const resumeUrl = getResumeUrl((doc as any).resumeRawUrl || '');
      return {
        ...doc,
        resumePdfUrl: resumeUrl,
        resumeImageUrl: resumeUrl,
        resumeDownloadUrl: resumeUrl
      };
    });

    res.status(200).json({ success: true, data: enhancedDocs, count: enhancedDocs.length });
  } catch (err: any) {
    next(err);
  }
};

export const searchCandidatesByName: RequestHandler = async (req: Request, res: Response, next: NextFunction) => {
  try {
    const { name } = req.query;
    const safeName = parseSearchTerm(name);
    if (!safeName) {
      res.status(400).json({ success: false, message: "name parameter required" });
      return;
    }
    const { skip, limit } = parsePagination(req.query as Record<string, unknown>);
    const docs = await CvDoctorUpdate.find({ yourName: { $regex: safeName, $options: "i" } })
      .sort({ yourName: 1 })
      .skip(skip)
      .limit(limit)
      .lean();

    const enhancedDocs = docs.map(doc => {
      const resumeUrl = getResumeUrl((doc as any).resumeRawUrl || '');
      return {
        ...doc,
        resumePdfUrl: resumeUrl,
        resumeImageUrl: resumeUrl,
        resumeDownloadUrl: resumeUrl
      };
    });

    res.status(200).json({ success: true, data: enhancedDocs, count: enhancedDocs.length });
  } catch (err: any) {
    next(err);
  }
};

export const compareCandidates: RequestHandler = async (req: Request, res: Response, next: NextFunction) => {
  try {
    const { candidateIds } = req.body as { candidateIds: string[] };
    if (!candidateIds || !Array.isArray(candidateIds) || candidateIds.length < 2) {
      res.status(400).json({ success: false, message: "At least 2 candidate IDs required" });
      return;
    }
    if (candidateIds.length > 3) {
      res.status(400).json({ success: false, message: "Max 3 candidates can be compared" });
      return;
    }

    const objectIds = candidateIds.map((id) => new Types.ObjectId(id));
    const candidates = await CvDoctorUpdate.find({ _id: { $in: objectIds } });
    if (candidates.length !== candidateIds.length) {
      res.status(404).json({ success: false, message: "One or more candidates not found" });
      return;
    }

    const enhancedCandidates = candidates.map(candidate => {
      const resumeUrl = getResumeUrl((candidate as any).resumeRawUrl || '');
      return {
        ...candidate.toObject(),
        resumePdfUrl: resumeUrl,
        resumeImageUrl: resumeUrl,
        resumeDownloadUrl: resumeUrl
      };
    });

    // Simple common feature calc
    const commonSpecialization = enhancedCandidates.every((c) => c.specialization === enhancedCandidates[0].specialization) ? enhancedCandidates[0].specialization : null;
    const commonGraduationDate = enhancedCandidates.every((c) => c.graduationDate === enhancedCandidates[0].graduationDate) ? enhancedCandidates[0].graduationDate : null;

    const comparison = {
      candidates: enhancedCandidates,
      commonFeatures: {
        specialization: commonSpecialization,
        graduationDate: commonGraduationDate,
      },
    };

    res.status(200).json({ success: true, data: comparison });
  } catch (err: any) {
    next(err);
  }
};

export const getAvailableSpecialties: RequestHandler = async (_req: Request, res: Response, next: NextFunction) => {
  try {
    const specs = await CvDoctorUpdate.distinct(SPECIALTY_FIELD);
    console.log('Available specialties:', specs); // Debug log
    res.status(200).json({ success: true, data: specs.filter(Boolean).sort() });
  } catch (err: any) {
    console.error('Error fetching specialties:', err);
    next(err);
  }
};

export const getAvailableGraduationYears: RequestHandler = async (_req: Request, res: Response, next: NextFunction) => {
  try {
    const years = await CvDoctorUpdate.distinct(YEAR_FIELD);
    console.log('Available graduation years:', years); // Debug log
    // Keep only non-empty string values; this narrows the type to string[]
    const validYears: string[] = years.filter(
      (y): y is string => typeof y === 'string' && y.trim() !== ''
    );

    const sorted = validYears.sort((a, b) => {
      const yearA = parseInt(a, 10);
      const yearB = parseInt(b, 10);
      return yearB - yearA; // Descending order
    });
    res.status(200).json({ success: true, data: sorted });
  } catch (err: any) {
    console.error('Error fetching graduation years:', err);
    next(err);
  }
};

export const getCandidateById: RequestHandler = async (req: Request, res: Response, next: NextFunction) => {
  try {
    const { id } = req.params;
    const doc = await CvDoctorUpdate.findById(id).lean();
    if (!doc) {
      res.status(404).json({ success: false, message: "Candidate not found" });
      return;
    }

    const resumeUrl = getResumeUrl((doc as any).resumeRawUrl || '');
    const enhancedDoc = {
      ...doc,
      resumePdfUrl: resumeUrl,
      resumeImageUrl: resumeUrl,
      resumeDownloadUrl: resumeUrl
    };

    res.status(200).json({ success: true, data: enhancedDoc });
  } catch (err: any) {
    next(err);
  }
};

export const advancedSearch: RequestHandler = async (req: Request, res: Response, next: NextFunction) => {
  try {
    const {
      name,
      specialty,
      graduationYear,
      university,
      location,
      experience,
      certification,
    } = req.query as Record<string, any>;
    const { page, limit, skip } = parsePagination(req.query as Record<string, unknown>, 10);

    const filter: Record<string, any> = {};
    const safeName = parseSearchTerm(name);
    if (safeName) filter.yourName = { $regex: safeName, $options: "i" };
    if (specialty && specialty !== "All Specialties") {
      const safeSpecialty = parseSearchTerm(specialty);
      if (safeSpecialty) filter.specialization = { $regex: safeSpecialty, $options: "i" };
    }
    if (graduationYear && graduationYear !== "All Years") filter.graduationDate = graduationYear;
    const safeUniversity = parseSearchTerm(university);
    if (safeUniversity) filter.university = { $regex: safeUniversity, $options: "i" };
    const safeLocation = parseSearchTerm(location);
    if (safeLocation) filter.currentLocation = { $regex: safeLocation, $options: "i" };
    const safeExperience = parseSearchTerm(experience);
    if (safeExperience) filter.experience = { $regex: safeExperience, $options: "i" };
    if (certification) filter.certificationInput = { $in: (certification as string).split(',') };

    const docs = await CvDoctorUpdate.find(filter)
      .sort({ yourName: 1 })
      .limit(limit)
      .skip(skip)
      .lean();

    const enhancedDocs = docs.map(doc => {
      const resumeUrl = getResumeUrl((doc as any).resumeRawUrl || '');
      return {
        ...doc,
        resumePdfUrl: resumeUrl,
        resumeImageUrl: resumeUrl,
        resumeDownloadUrl: resumeUrl
      };
    });

    const total = await CvDoctorUpdate.countDocuments(filter);

    res.status(200).json({
      success: true,
      data: enhancedDocs,
      pagination: {
        current: page,
        pages: Math.ceil(total / limit),
        total,
      },
      filters: req.query,
    });
  } catch (err: any) {
    next(err);
  }
};