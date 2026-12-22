import { eraseAccount } from "./lib/account-erasure.js";
import express from "express";
import { ensureShortlistConversation } from "./modules/conversations/shortlist-conversation.js";
import { errorHandler } from "./middleware/error-handler.js";
import conversationRoutes from "./modules/conversations/conversation-routes.js";

const app = express();
app.delete("/internal/account-erasure/:userId", eraseAccount);

app.get("/health", (_request, response) => {
    response.json({ status: "ok", service: "communication" });
});
app.put("/internal/conversations/:applicationId", ensureShortlistConversation);
app.use("/api/conversations", conversationRoutes);
app.use(errorHandler);

export default app;
