import express from "express";
import { errorHandler } from "./middleware/error-handler.js";
import conversationRoutes from "./modules/conversations/conversation-routes.js";

const app = express();
app.get("/health", (_request, response) => {
    response.json({ status: "ok", service: "communication" });
});
app.use("/api/conversations", conversationRoutes);
app.use(errorHandler);

export default app;
