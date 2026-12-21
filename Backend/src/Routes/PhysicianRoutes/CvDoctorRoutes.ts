import express from 'express';
import { validateBody, validateStorageUrlFileContent } from '../../middleware/c02Validation';
import { doctorCvSchema } from '../../validation/c02Schemas';
const router = express.Router();

const docCvController = require('../../controllers/physicianControllers/cvController');

router.get("/viewDoctorsCv",docCvController.viewDoctorsCv);
router.get("/getDoctorCv", docCvController.getDoctorCv);
router.get("/getCvByUserId/:userId", docCvController.getCvByUserId);
router.post("/addDoctorCv", validateBody(doctorCvSchema), validateStorageUrlFileContent("pdf"), docCvController.addDoctorCv);
router.put("/ReplaceCv/:id",docCvController.ReplaceCv);
router.patch("/updateCv/:id",docCvController.updateCv);
router.delete("/deleteCv/:id",docCvController.deleteCv);

export default router;