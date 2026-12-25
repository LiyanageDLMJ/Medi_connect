import { Request, Response } from "express";
import MedicalStudentCv from "../../models/MedicalStudentCv";
import { signedInUser } from "../../middleware/requireAuth";
import { auditMutation } from "../../utils/auditLog";

/**
 * Create or replace the signed-in student's CV
 * Expects body: { data }
 */
export const createMedicalCv = async (req: Request, res: Response) => {
  try {
    const userId = signedInUser(req).id;
    const { data } = req.body;

    if (!data) {
      return res.status(400).json({ message: "Missing required fields" });
    }

    if (!data.resumeRawUrl) {
      return res.status(400).json({ message: "resumeRawUrl is required" });
    }

    const cv = await auditMutation(
      req,
      { action: 'medical_cv_create_or_update', targetId: userId },
      (session) => MedicalStudentCv.findOneAndUpdate(
        { userId },
        { ...data, userId },
        { new: true, upsert: true, session },
      ),
    );
    return res.status(201).json({ success: true, cv });
  } catch (error) {
    console.error("Error creating Medical CV:", error instanceof Error ? error.name : 'unknown error');
    return res.status(500).json({ message: "Server error" });
  }
};

/**
 * Get CV by userId (one per student)
 */
export const getMedicalCvByUser = async (req: Request, res: Response) => {
  try {
    const user = signedInUser(req);
    const { userId } = req.params;
    if (!(await canReadUserCv(user, userId))) {
      return res.status(403).json({ message: ACCESS_DENIED });
    }
    const cv = await MedicalStudentCv.findOne({ userId });
    if (!cv) return res.status(404).json({ message: "CV not found" });
    return res.json(cv);
  } catch (error) {
    console.error("Error fetching Medical CV:", error instanceof Error ? error.name : 'unknown error');
    return res.status(500).json({ message: "Server error" });
  }
};

/**
 * Update CV by id (owner only)
 */
export const updateMedicalCv = async (req: Request, res: Response) => {
  try {
    const user = signedInUser(req);
    const { id } = req.params;
    const updated = await auditMutation(
      req,
      { action: 'medical_cv_update', targetId: id },
      (session) => MedicalStudentCv.findByIdAndUpdate(id, req.body, { new: true, session }),
    );
    if (!updated) return res.status(404).json({ message: "CV not found" });
    return res.json({ success: true, cv: updated });
  } catch (error) {
    console.error("Error updating Medical CV:", error instanceof Error ? error.name : 'unknown error');
    return res.status(500).json({ message: "Server error" });
  }
};

/**
 * Delete CV by id (owner only)
 */
export const deleteMedicalCv = async (req: Request, res: Response) => {
  try {
    const user = signedInUser(req);
    const { id } = req.params;
    const deleted = await auditMutation(
      req,
      { action: 'medical_cv_delete', targetId: id },
      (session) => MedicalStudentCv.findByIdAndDelete(id, { session }),
    );
    if (!deleted) return res.status(404).json({ message: "CV not found" });
    return res.json({ success: true, message: "CV deleted" });
  } catch (error) {
    console.error("Error deleting Medical CV:", error instanceof Error ? error.name : 'unknown error');
    return res.status(500).json({ message: "Server error" });
  }
};