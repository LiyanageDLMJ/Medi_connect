import { Request, Response } from "express";
import validator from "validator";
import Degree from "../../models/Degree";
import DegreeApplication from "../../models/DegreeApplication";
import { auditMutation } from "../../utils/auditLog";
import { signedInUser } from "../../middleware/requireAuth";

interface ApplicationRequestBody {
  name: string;
  email: string;
  phone?: string;
  currentEducation?: string;
  linkedIn?: string;
  portfolio?: string;
  additionalInfo?: string;
  degreeId: number;
  degreeName: string;
  institution: string;
}

export const submitApplication = async (req: Request, res: Response) => {
  try {
    const {
      name,
      email,
      phone = "",
      currentEducation = "",
      linkedIn = "",
      portfolio = "",
      additionalInfo = "",
      degreeId,
      degreeName,
      institution,
    } = req.body as ApplicationRequestBody;

    // Validate required fields
    const requiredFields = ["name", "email", "degreeId", "degreeName", "institution"];
    const missingFields = requiredFields.filter((field) => !req.body[field]);
    if (missingFields.length > 0) {
      return res.status(400).json({
        success: false,
        message: `Missing required fields: ${missingFields.join(", ")}`,
      });
    }

    // Validate degreeId is a number
    if (typeof degreeId !== "number" || isNaN(degreeId)) {
      return res.status(400).json({
        success: false,
        message: "Degree ID must be a valid number",
      });
    }

    // Validate email format
    if (!validator.isEmail(email)) {
      return res.status(400).json({
        success: false,
        message: "Invalid email format",
      });
    }

    // Create application record
    const applicationData = {
      name,
      email,
      phone,
      currentEducation,
      linkedIn,
      portfolio,
      additionalInfo,
      degreeId,
      degreeName,
      institution,
      userId: signedInUser(req).id,
      submissionDate: new Date(),
      status: "Submitted",
    };

    const savedApplication = await auditMutation(
      req,
      { action: 'degree_application_create', targetId: String(degreeId) },
      async (session) => {
        const [application] = await DegreeApplication.create([applicationData], { session });
        await Degree.findOneAndUpdate(
          { courseId: degreeId },
          {
            $inc: { applicantsApplied: 1 },
            $set: { updatedAt: new Date() },
          },
          { session },
        );
        return application;
      },
    );

    return res.status(201).json({
      success: true,
      message: "Application submitted successfully",
      data: {
        applicationId: savedApplication._id,
        submissionDate: savedApplication.submissionDate,
        degreeName: savedApplication.degreeName,
        institution: savedApplication.institution,
      },
    });
  } catch (error: unknown) {
    console.error("Error submitting application:", error instanceof Error ? error.name : 'unknown error');
    return res.status(500).json({
      success: false,
      message: "An error occurred while processing your application"
    });
  }
};