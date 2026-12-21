import express from "express";
import {
  createMedicalCv,
  getMedicalCvByUser,
  updateMedicalCv,
  deleteMedicalCv
} from "../../controllers/medicalStudentControllers/medicalCvController";
import { validateBody, validateStorageUrlFileContent } from "../../middleware/c02Validation";
import { medicalCvSchema } from "../../validation/c02Schemas";

const router = express.Router();

// Use multer for file upload
router.post("/", validateBody(medicalCvSchema), validateStorageUrlFileContent("pdf"), createMedicalCv);

router.get("/:userId", getMedicalCvByUser);
router.put("/:id", updateMedicalCv);
router.delete("/:id", deleteMedicalCv);

export default router;