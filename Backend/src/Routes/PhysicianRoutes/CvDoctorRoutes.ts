import express from 'express';
import { validateBody, validateStorageUrlFileContent } from '../../middleware/c02Validation';
import { doctorCvSchema } from '../../validation/c02Schemas';
import { requireRole } from '../../middleware/requireRole';
const router = express.Router();

const docCvController = require('../../controllers/physicianControllers/cvController');

router.get("/viewDoctorsCv", requireRole('Recruiter'), docCvController.viewDoctorsCv);
router.get("/getDoctorCv", requireRole('Recruiter'), docCvController.getDoctorCv);
router.get("/getCvByUserId/:userId", requireRole('Doctor', 'Recruiter'), docCvController.getCvByUserId);
router.post("/addDoctorCv", requireRole('Doctor'), validateBody(doctorCvSchema), validateStorageUrlFileContent("pdf"), docCvController.addDoctorCv);
router.put("/ReplaceCv/:id", requireRole('Doctor'), docCvController.ReplaceCv);
router.patch("/updateCv/:id", requireRole('Doctor'), docCvController.updateCv);
router.delete("/deleteCv/:id", requireRole('Doctor'), docCvController.deleteCv);

export default router;