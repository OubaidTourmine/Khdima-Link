import { Router } from "express";
import { createApplication } from "./application-controller.js";
import { mockAuth } from "../../middleware/mock-auth.js";

const router = Router();

router.post("/", mockAuth, createApplication);

export default router;