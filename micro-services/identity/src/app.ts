import cookieParser from "cookie-parser";
import express from "express";
import { errorHandler } from "./middleware/errorHandler";
import { requestLogger } from "./middleware/requestLogger";
import authRoutes from "./modules/auth/auth.routes";
import recruiterRoutes from "./modules/recruiters/recruiter.routes";
import displayNamesRoutes from "./modules/users/display-names.routes";

export const app = express();

app.use(requestLogger);
app.use(express.json());
app.use(cookieParser());
app.get("/health", (_req, res) => {
    res.json({ status: "ok" });
});
app.use("/auth", authRoutes);
app.use("/internal/recruiters", recruiterRoutes);
app.use("/internal/users", displayNamesRoutes);
app.use((_req, res) => {
    res.status(404).json({ error: "Not found" });
});
app.use(errorHandler);
