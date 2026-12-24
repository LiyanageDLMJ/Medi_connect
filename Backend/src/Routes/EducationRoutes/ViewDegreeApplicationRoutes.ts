import { Router } from "express";
import { viewDegreeApplications } from "../../controllers/educationControllers/viewDegreeApplicationControllers";
import { requireRole } from "../../middleware/requireRole";

const router = Router();

// Route to view degree applications (educational institute's own degrees only)
router.get("/view", requireRole("EducationalInstitute"), viewDegreeApplications);

export default router;