import { eraseAccount } from "./lib/account-erasure.js";
import  express  from "express";
import cvSrouter from "./modules/cvs/cv-routes.js";
import { errorHandler } from "./middleware/error-handler.js";
import applicationRouter, { internalApplicationRouter, recruiterRouter } from "./modules/applications/application-routes.js";
import interviewRouter from "./modules/interviews/interview-routes.js";
import { membershipEventRouter } from "./modules/applications/membership-event-routes.js";

const app = express()

app.use(express.json())

app.delete("/internal/account-erasure/:userId", eraseAccount);

app.get("/health", (_request, response) => {
    response.json({ status: "ok", service: "hiring" });
});
app.use("/api/cvs"  ,cvSrouter)
app.use("/api/applications" , applicationRouter)
app.use("/api/interviews", interviewRouter);
app.use("/api/recruiter", recruiterRouter)
app.use("/internal", internalApplicationRouter)
app.use("/internal", membershipEventRouter)
app.use(errorHandler)

export default app
