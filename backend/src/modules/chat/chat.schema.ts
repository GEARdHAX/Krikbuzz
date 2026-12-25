import { z } from "zod";

export const sendChatSchema = z.object({
  text: z
    .string()
    .trim()
    .min(1, "Message cannot be empty")
    .max(300, "Message cannot exceed 300 characters"),
});

export type SendChatInput = z.infer<typeof sendChatSchema>;
