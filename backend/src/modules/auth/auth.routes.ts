import { Router } from "express";
import { requireAuth } from "../../middleware/auth.js";
import { validateBody } from "../../middleware/validate.js";
import { handleGetMe, handleLogin, handleSignup } from "./auth.controller.js";
import { loginSchema, signupSchema } from "./auth.schema.js";

export const authRouter = Router();

authRouter.post("/signup", validateBody(signupSchema), handleSignup);
authRouter.post("/login", validateBody(loginSchema), handleLogin);
authRouter.get("/me", requireAuth, handleGetMe);
