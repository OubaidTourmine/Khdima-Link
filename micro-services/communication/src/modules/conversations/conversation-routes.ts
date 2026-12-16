import { json, Router } from "express";
import { requireChatActor } from "../../middleware/chat-auth.js";
import { getConversationMessages, getConversations, getUnreadCount, patchConversationRead } from "./conversation-controller.js";

const router = Router();
router.get("/", requireChatActor, getConversations);
router.get("/unread-count", requireChatActor, getUnreadCount);
router.get("/:id/messages", requireChatActor, getConversationMessages);
router.patch("/:id/read", requireChatActor, json({ limit: "1kb" }), patchConversationRead);

export default router;
