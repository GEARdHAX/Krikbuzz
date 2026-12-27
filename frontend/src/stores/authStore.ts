import { create } from "zustand";
import type { User } from "../types";

interface AuthState {
  token: string | null;
  user: User | null;
  setAuth: (token: string, user: User) => void;
  clearAuth: () => void;
}

function readStoredToken(): string | null {
  try {
    return localStorage.getItem("krikbuzz_token");
  } catch {
    return null;
  }
}

function readStoredUser(): User | null {
  try {
    const raw = localStorage.getItem("krikbuzz_user");
    return raw ? (JSON.parse(raw) as User) : null;
  } catch {
    return null;
  }
}

export const useAuthStore = create<AuthState>((set) => ({
  token: readStoredToken(),
  user: readStoredUser(),
  setAuth: (token, user) => {
    try {
      localStorage.setItem("krikbuzz_token", token);
      localStorage.setItem("krikbuzz_user", JSON.stringify(user));
    } catch {
      // Ignore storage errors in private browsing.
    }
    set({ token, user });
  },
  clearAuth: () => {
    try {
      localStorage.removeItem("krikbuzz_token");
      localStorage.removeItem("krikbuzz_user");
    } catch {
      // Ignore storage errors.
    }
    set({ token: null, user: null });
  },
}));
