import { Router, type Request, type Response } from "express";
import { z } from "zod";
import { addSubscription, getPublicKey, removeSubscription } from "./push.service.js";

export const pushRouter = Router();

// The browser needs this key to create a push subscription.
pushRouter.get("/public-key", (_req: Request, res: Response) => {
  const publicKey = getPublicKey();
  if (!publicKey) {
    res.status(503).json({ error: "Wicket alerts are not configured on this server." });
    return;
  }
  res.status(200).json({ publicKey });
});

const subscribeSchema = z.object({
  matchId: z.string().min(1).max(100),
  subscription: z.object({
    endpoint: z.string().url(),
    keys: z.object({
      p256dh: z.string().min(1),
      auth: z.string().min(1),
    }),
  }),
});

pushRouter.post("/subscribe", (req: Request, res: Response) => {
  const parsed = subscribeSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(422).json({ error: "Invalid subscription." });
    return;
  }
  addSubscription(parsed.data.matchId, parsed.data.subscription);
  res.status(201).json({ subscribed: true });
});

const unsubscribeSchema = z.object({
  matchId: z.string().min(1).max(100),
  endpoint: z.string().url(),
});

pushRouter.post("/unsubscribe", (req: Request, res: Response) => {
  const parsed = unsubscribeSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(422).json({ error: "Invalid unsubscribe request." });
    return;
  }
  removeSubscription(parsed.data.matchId, parsed.data.endpoint);
  res.status(200).json({ subscribed: false });
});
