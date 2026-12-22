import { exchangeGoogleCode } from "./google-code";
import { Router } from "express";
import { validate } from "../../middleware/validate";
import { requireAuth, requireRole } from "../../middleware/requireAuth";
import { registerSchema, loginSchema, googleLoginSchema, googleLinkSchema, adminUserUpdateSchema, mfaCodeSchema, mfaChallengeSchema, mfaEnrollmentSchema } from "./auth.schemas";
import * as controller from "./auth.controller";
import * as oauthController from "./oauth.controller";
import { deleteMyAccount } from "./account-deletion";

const router = Router();

router.post("/register", validate(registerSchema), controller.register);
router.post("/login", validate(loginSchema), controller.login);
router.post("/google", exchangeGoogleCode("idToken"), validate(googleLoginSchema), controller.googleLogin);
router.post("/google/link", requireAuth, validate(googleLinkSchema), controller.linkGoogle);
router.get("/42", oauthController.startFortytwo);
router.get("/42/callback", oauthController.fortytwoCallback);
router.get("/mfa", requireAuth, controller.mfaStatus);
router.post("/mfa/enroll", requireAuth, exchangeGoogleCode("googleIdToken"), validate(mfaEnrollmentSchema), controller.mfaEnrollment);
router.post("/mfa/enable", requireAuth, validate(mfaCodeSchema), controller.enableMfa);
router.post("/mfa/challenge", validate(mfaChallengeSchema), controller.completeMfaLogin);
router.post("/mfa/disable", requireAuth, validate(mfaCodeSchema), controller.disableMfa);
router.post("/mfa/recovery-codes/regenerate", requireAuth, validate(mfaCodeSchema), controller.regenerateMfaCodes);
router.post("/refresh", controller.refresh);
router.post("/logout", controller.logout);
router.get("/me", requireAuth, controller.me);
router.delete("/me", deleteMyAccount);
router.get("/admin/users", requireAuth, requireRole("ADMIN"), controller.adminUsers);
router.patch("/admin/users/:id", requireAuth, requireRole("ADMIN"), validate(adminUserUpdateSchema), controller.adminUpdateUser);

export default router;
