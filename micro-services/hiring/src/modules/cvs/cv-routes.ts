import { Router } from "express";
import multer from "multer";
import { deleteCv, downloadCv, uploadCv , listCvs } from "./cv-controller.js";
import { requireCandidate } from "../../middleware/candidate-auth.js";

const upload = multer({
    storage: multer.memoryStorage(),
    defParamCharset: "utf8",
    limits: {
        fileSize: 5 * 1024 * 1024
    }
})

const router  = Router()


router.post("/" , requireCandidate ,upload.single("file") , uploadCv)
router.get("/" , requireCandidate  , listCvs )
router.get("/:id/download", requireCandidate, downloadCv)
router.delete("/:id", requireCandidate, deleteCv)


export default router
