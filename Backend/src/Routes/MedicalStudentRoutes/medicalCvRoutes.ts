import express from "express";
import {
  createMedicalCv,
  getMedicalCvByUser,
  updateMedicalCv,
  deleteMedicalCv
} from "../../controllers/medicalStudentControllers/medicalCvController";
import { validateBody, validateStorageUrlFileContent } from "../../middleware/c02Validation";
import { medicalCvSchema } from "../../validation/c02Schemas";
import { requireRole } from "../../middleware/requireRole";

const router = express.Router();

// Use multer for file upload
router.post("/", requireRole("MedicalStudent"), validateBody(medicalCvSchema), validateStorageUrlFileContent("pdf"), createMedicalCv);

router.get("/:userId", requireRole("MedicalStudent", "Recruiter"), getMedicalCvByUser);
router.put("/:id", requireRole("MedicalStudent"), updateMedicalCv);
router.delete("/:id", requireRole("MedicalStudent"), deleteMedicalCv);

export default router;