import { Router } from "express";
import { requireAuth } from "../../middleware/auth.js";
import { validateBody } from "../../middleware/validate.js";
import {
  handleGetChatHistory,
  handleSendChatMessage,
} from "./chat.controller.js";
import { sendChatSchema } from "./chat.schema.js";

export const chatRouter = Router();

chatRouter.get("/:id/chat", handleGetChatHistory);
chatRouter.post(
  "/:id/chat",
  requireAuth,
  validateBody(sendChatSchema),
  handleSendChatMessage
);
