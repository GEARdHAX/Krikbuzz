import type { NextFunction, Request, Response } from "express";
import { loginUser, signupUser } from "./auth.service.js";
import type { LoginInput, SignupInput } from "./auth.schema.js";

export async function handleSignup(
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    const input = req.body as SignupInput;
    const result = await signupUser(input);
    res.status(201).json(result);
  } catch (error) {
    next(error);
  }
}

export async function handleLogin(
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    const input = req.body as LoginInput;
    const result = await loginUser(input);
    res.status(200).json(result);
  } catch (error) {
    next(error);
  }
}

export function handleGetMe(req: Request, res: Response): void {
  res.status(200).json({ user: req.user });
}
