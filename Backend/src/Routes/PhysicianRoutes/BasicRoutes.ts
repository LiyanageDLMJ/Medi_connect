import express, { Request, Response } from "express"; // ✅ Fix: Combined import statement
import { ALL_ROLES, requireRole } from "../../middleware/requireRole";

const router = express.Router();
router.use(requireRole(...ALL_ROLES));

router.get("/", (req: Request, res: Response) => {
    res.send({
        "Message": "This is home route",
        "Greeting": "Hello user"
    });
});

router.get("/CvUpdate", (req: Request, res: Response) => {
    res.send({
        "Message": "this is CvUpdate page"
    });
});

export default router; 