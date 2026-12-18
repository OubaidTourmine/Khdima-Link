import { Router } from "express";
import multer from "multer";
import { uploadCv , listCvs } from "./cv-controller.js";
import { requireCandidate } from "../../middleware/candidate-auth.js";

const upload = multer({
    storage: multer.memoryStorage(),
    limits: {
        fileSize: 5 * 1024 * 1024
    }
})

const router  = Router()


router.post("/" , requireCandidate ,upload.single("file") , uploadCv)
router.get("/" , requireCandidate  , listCvs )


export default router