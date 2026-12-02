import { Router } from "express";
import multer from "multer";
import { uploadCv , retriveCvs } from "./cv-controller.js";
import { mockAuth } from "../../middleware/mock-auth.js";

const upload = multer({
    storage: multer.memoryStorage(),
    limits: {
        fileSize: 5 * 1024 * 1024
    }
})

const router  = Router()


router.post("/" , mockAuth ,upload.single("file") , uploadCv)
router.get("/" , mockAuth  , retriveCvs )


export default router