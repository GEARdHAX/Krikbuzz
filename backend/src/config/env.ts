import dotenv from "dotenv";
import { z } from "zod";

dotenv.config();

const envSchema = z.object({
  PORT: z.coerce.number().int().positive().default(4000),
  NODE_ENV: z.enum(["development", "test", "production"]).default("development"),
  CLIENT_URL: z.string().default("http://localhost:5173"),
  DATABASE_URL: z.string().min(1).default("postgresql://postgres:postgres@localhost:5432/krikbuzz?schema=public"),
  JWT_SECRET: z.string().min(16).default("dev-only-change-this-secret-key"),
  JWT_EXPIRES_IN: z.string().default("7d"),
  ADMIN_EMAIL: z.string().email().default("admin@krikbuzz.live"),
  ADMIN_PASSWORD: z.string().min(8).default("admin12345"),
  ADMIN_NAME: z.string().min(1).default("Krikbuzz Admin"),
});

export const env = envSchema.parse(process.env);
