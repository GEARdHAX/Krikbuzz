import bcrypt from "bcryptjs";
import { prisma } from "../../config/db.js";
import { AppError } from "../../middleware/errorHandler.js";
import { signToken, type AuthenticatedUser } from "../../middleware/auth.js";
import type { LoginInput, SignupInput } from "./auth.schema.js";

const SALT_ROUNDS = 10;

interface AuthResult {
  token: string;
  user: AuthenticatedUser;
}

export async function signupUser(input: SignupInput): Promise<AuthResult> {
  const existingUser = await prisma.user.findUnique({
    where: { email: input.email },
  });

  if (existingUser) {
    throw new AppError("An account with this email already exists", 409);
  }

  const passwordHash = await bcrypt.hash(input.password, SALT_ROUNDS);

  // Never trust a role supplied by the client. Public signup always creates a FAN.
  const createdUser = await prisma.user.create({
    data: {
      email: input.email,
      passwordHash,
      name: input.name,
      role: "FAN",
    },
  });

  const user: AuthenticatedUser = {
    id: createdUser.id,
    email: createdUser.email,
    name: createdUser.name,
    role: createdUser.role,
  };

  const token = signToken(user);

  return { token, user };
}

export async function loginUser(input: LoginInput): Promise<AuthResult> {
  const existingUser = await prisma.user.findUnique({
    where: { email: input.email },
  });

  if (!existingUser) {
    throw new AppError("Invalid email or password", 401);
  }

  const passwordMatches = await bcrypt.compare(input.password, existingUser.passwordHash);

  if (!passwordMatches) {
    throw new AppError("Invalid email or password", 401);
  }

  const user: AuthenticatedUser = {
    id: existingUser.id,
    email: existingUser.email,
    name: existingUser.name,
    role: existingUser.role,
  };

  const token = signToken(user);

  return { token, user };
}
