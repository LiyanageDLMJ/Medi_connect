import { Request, Response } from "express";
import MedicalStudentCv from "../../models/MedicalStudentCv";
import { signedInUser } from "../../middleware/requireAuth";
import { ACCESS_DENIED } from "../../middleware/requireRole";
import { isRecordOwner } from "../../services/accessControl";
import { canReadUserCv } from "../../services/fileAccess";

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

    const cv = await MedicalStudentCv.findOneAndUpdate(
      { userId },
      { ...data, userId },
      { new: true, upsert: true }
    );
    return res.status(201).json({ success: true, cv });
  } catch (error) {
    console.error("Error creating Medical CV", error);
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
    console.error("Error fetching Medical CV", error);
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
    const existing = await MedicalStudentCv.findById(id);
    if (!existing) return res.status(404).json({ message: "CV not found" });
    if (!isRecordOwner(existing.userId, user)) {
      return res.status(403).json({ message: ACCESS_DENIED });
    }
    const updateData = { ...req.body };
    delete updateData.userId;
    delete updateData._id;
    const updated = await MedicalStudentCv.findByIdAndUpdate(id, updateData, { new: true });
    return res.json({ success: true, cv: updated });
  } catch (error) {
    console.error("Error updating Medical CV", error);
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
    const existing = await MedicalStudentCv.findById(id);
    if (!existing) return res.status(404).json({ message: "CV not found" });
    if (!isRecordOwner(existing.userId, user)) {
      return res.status(403).json({ message: ACCESS_DENIED });
    }
    await MedicalStudentCv.findByIdAndDelete(id);
    return res.json({ success: true, message: "CV deleted" });
  } catch (error) {
    console.error("Error deleting Medical CV", error);
    return res.status(500).json({ message: "Server error" });
  }
};