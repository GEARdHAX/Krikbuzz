import { Router } from "express";
import { validateBody } from "../../middleware/validate.js";
import { askMatchSchema, handleAskMatch } from "./ai.controller.js";

export const aiRouter = Router();

aiRouter.post("/:id/ask", validateBody(askMatchSchema), handleAskMatch);
