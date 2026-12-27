import { describe, it, expect, beforeEach, vi } from "vitest";
import request from "supertest";
import bcrypt from "bcryptjs";
import { createApp } from "../../backend/src/app.js";
import { signToken } from "../../backend/src/middleware/auth.js";

interface StoredUser {
  id: string;
  email: string;
  passwordHash: string;
  name: string;
  role: "FAN" | "ADMIN";
  createdAt: Date;
  updatedAt: Date;
}

const users = new Map<string, StoredUser>();
let nextId = 1;

vi.mock("../../backend/src/config/db.js", () => {
  return {
    prisma: {
      user: {
        findUnique: async ({ where }: { where: { email: string } }) => {
          return users.get(where.email) ?? null;
        },
        create: async ({
          data,
        }: {
          data: { email: string; passwordHash: string; name: string; role: "FAN" | "ADMIN" };
        }) => {
          const user: StoredUser = {
            id: `user-${nextId++}`,
            email: data.email,
            passwordHash: data.passwordHash,
            name: data.name,
            role: data.role,
            createdAt: new Date(),
            updatedAt: new Date(),
          };
          users.set(user.email, user);
          return user;
        },
      },
    },
  };
});

// This test checks authorization only, so the simulator is stubbed out.
vi.mock("../../backend/src/modules/simulator/simulator.js", () => {
  return {
    simulateNextBall: async (matchId: string) => ({ type: "ball", matchId, seq: 1, ball: {} }),
  };
});

describe("M1 — Authentication and Roles", () => {
  const app = createApp();

  beforeEach(() => {
    users.clear();
    nextId = 1;
  });

  it("allows successful user signup and returns a token with FAN role", async () => {
    const response = await request(app).post("/api/auth/signup").send({
      email: "fan@example.com",
      password: "password123",
      name: "Cricket Fan",
      role: "ADMIN", // Must be ignored by server
    });

    expect(response.status).toBe(201);
    expect(typeof response.body.token).toBe("string");
    expect(response.body.user.email).toBe("fan@example.com");
    expect(response.body.user.name).toBe("Cricket Fan");
    expect(response.body.user.role).toBe("FAN");
    expect(response.body.user.passwordHash).toBeUndefined();
  });

  it("rejects duplicate email signup with 409", async () => {
    await request(app).post("/api/auth/signup").send({
      email: "dup@example.com",
      password: "password123",
      name: "First User",
    });

    const duplicate = await request(app).post("/api/auth/signup").send({
      email: "dup@example.com",
      password: "password123",
      name: "Second User",
    });

    expect(duplicate.status).toBe(409);
  });

  it("allows successful login with correct credentials", async () => {
    await request(app).post("/api/auth/signup").send({
      email: "login@example.com",
      password: "password123",
      name: "Login User",
    });

    const response = await request(app).post("/api/auth/login").send({
      email: "login@example.com",
      password: "password123",
    });

    expect(response.status).toBe(200);
    expect(typeof response.body.token).toBe("string");
    expect(response.body.user.email).toBe("login@example.com");
  });

  it("rejects login with incorrect password", async () => {
    await request(app).post("/api/auth/signup").send({
      email: "wrongpw@example.com",
      password: "password123",
      name: "Wrong PW User",
    });

    const response = await request(app).post("/api/auth/login").send({
      email: "wrongpw@example.com",
      password: "wrong-password",
    });

    expect(response.status).toBe(401);
  });

  it("rejects missing or invalid JWT tokens", async () => {
    const missing = await request(app).get("/api/auth/me");
    expect(missing.status).toBe(401);

    const invalid = await request(app)
      .get("/api/auth/me")
      .set("Authorization", "Bearer not-a-valid-token");
    expect(invalid.status).toBe(401);
  });

  it("prevents a FAN from accessing admin simulation endpoint", async () => {
    const fanToken = signToken({
      id: "fan-1",
      email: "fan@example.com",
      name: "Fan",
      role: "FAN",
    });

    const response = await request(app)
      .post("/api/matches/demo/simulate")
      .set("Authorization", `Bearer ${fanToken}`);

    expect(response.status).toBe(403);
  });

  it("allows an ADMIN to access admin simulation endpoint", async () => {
    const passwordHash = await bcrypt.hash("admin12345", 10);
    users.set("admin@krikbuzz.live", {
      id: "admin-1",
      email: "admin@krikbuzz.live",
      passwordHash,
      name: "Krikbuzz Admin",
      role: "ADMIN",
      createdAt: new Date(),
      updatedAt: new Date(),
    });

    const loginResponse = await request(app).post("/api/auth/login").send({
      email: "admin@krikbuzz.live",
      password: "admin12345",
    });

    const response = await request(app)
      .post("/api/matches/demo/simulate")
      .set("Authorization", `Bearer ${loginResponse.body.token}`);

    expect(response.status).toBe(200);
    expect(response.body.status).toBe("ok");
  });
});
