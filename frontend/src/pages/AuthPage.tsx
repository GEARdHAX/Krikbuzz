import { Loader2 } from "lucide-react";
import { useState } from "react";
import { useMutation } from "@tanstack/react-query";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { z } from "zod";
import { toast } from "sonner";
import { apiRequest } from "../lib/api";
import { useAuthStore } from "../stores/authStore";
import { Alert } from "../components/ui/alert";
import { Button } from "../components/ui/button";
import { Input } from "../components/ui/input";
import { Separator } from "../components/ui/separator";
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "../components/ui/dialog";
import { Label } from "../components/ui/label";
import type { User } from "../types";

type AuthMode = "login" | "signup";

// Rules mirror the backend (backend/src/modules/auth/auth.schema.ts).
const emailRule = z.string().trim().email("Enter a valid email address");

const loginSchema = z.object({
  name: z.string(),
  email: emailRule,
  password: z.string().min(1, "Password is required"),
});

const signupSchema = z.object({
  name: z
    .string()
    .trim()
    .min(2, "Name must be at least 2 characters")
    .max(80, "Name must be 80 characters or fewer"),
  email: emailRule,
  password: z.string().min(6, "Password must be at least 6 characters"),
});

interface AuthFormValues {
  name: string;
  email: string;
  password: string;
}

interface AuthResponse {
  token: string;
  user: User;
}

export function AuthPage() {
  const { user, setAuth, clearAuth } = useAuthStore();
  const [mode, setMode] = useState<AuthMode>("login");
  const [serverError, setServerError] = useState<string | null>(null);

  const form = useForm<AuthFormValues>({
    resolver: zodResolver(mode === "login" ? loginSchema : signupSchema),
    defaultValues: { name: "", email: "", password: "" },
  });

  const authMutation = useMutation({
    mutationFn: (values: AuthFormValues) => {
      const path = mode === "login" ? "/api/auth/login" : "/api/auth/signup";
      const body = mode === "login"
        ? { email: values.email, password: values.password }
        : { name: values.name, email: values.email, password: values.password };
      return apiRequest<AuthResponse>(path, {
        method: "POST",
        body: JSON.stringify(body),
      });
    },
    onSuccess: (data) => {
      setServerError(null);
      setAuth(data.token, data.user);
      toast.success(`Welcome, ${data.user.name}`);
    },
    onError: (error: Error) => {
      setServerError(error.message);
    },
  });

  function switchMode() {
    setMode(mode === "login" ? "signup" : "login");
    setServerError(null);
    form.clearErrors();
  }

  if (user) {
    return (
      <div className="mx-auto max-w-sm space-y-5 rounded-lg border border-line bg-card p-6">
        <h1 className="text-xl font-semibold text-ink">Profile</h1>
        <dl className="divide-y divide-line text-sm">
          <div className="flex items-center justify-between py-2.5">
            <dt className="text-muted-text">Name</dt>
            <dd className="font-medium text-ink">{user.name}</dd>
          </div>
          <div className="flex items-center justify-between gap-4 py-2.5">
            <dt className="text-muted-text">Email</dt>
            <dd className="truncate font-medium text-ink">{user.email}</dd>
          </div>
          <div className="flex items-center justify-between py-2.5">
            <dt className="text-muted-text">Role</dt>
            <dd>
              <span className="rounded-full bg-primary px-2 py-0.5 text-xs font-medium text-canvas">{user.role}</span>
            </dd>
          </div>
        </dl>
        <Separator />
        <Dialog>
          <DialogTrigger asChild>
            <Button variant="outline" className="w-full">
              Sign out
            </Button>
          </DialogTrigger>
          <DialogContent>
            <DialogHeader>
              <DialogTitle>Sign out of Krikbuzz Live?</DialogTitle>
              <DialogDescription>You can sign back in at any time. Your predictions are kept.</DialogDescription>
            </DialogHeader>
            <DialogFooter>
              <DialogClose asChild>
                <Button variant="outline">Cancel</Button>
              </DialogClose>
              <DialogClose asChild>
                <Button onClick={clearAuth}>Sign out</Button>
              </DialogClose>
            </DialogFooter>
          </DialogContent>
        </Dialog>
      </div>
    );
  }

  const { errors } = form.formState;

  return (
    <div className="mx-auto max-w-sm space-y-5 rounded-lg border border-line bg-card p-6">
      <div>
        <h1 className="text-xl font-semibold text-ink">
          {mode === "login" ? "Sign in" : "Create account"}
        </h1>
        <p className="mt-1 text-sm text-neutral-600">
          {mode === "login"
            ? "Sign in to predict overs and join fan chat."
            : "Join Krikbuzz Live as a fan."}
        </p>
      </div>

      {serverError && <Alert variant="destructive">{serverError}</Alert>}

      <form
        className="space-y-4"
        noValidate
        onSubmit={form.handleSubmit((values) => authMutation.mutate(values))}
      >
        {mode === "signup" && (
          <div className="space-y-1.5">
            <Label htmlFor="auth-name">Name</Label>
            <Input
              id="auth-name"
              autoComplete="name"
              aria-invalid={errors.name ? "true" : "false"}
              aria-describedby={errors.name ? "auth-name-error" : undefined}
              {...form.register("name")}
            />
            {errors.name && (
              <p id="auth-name-error" className="text-xs text-red-600">
                {errors.name.message}
              </p>
            )}
          </div>
        )}

        <div className="space-y-1.5">
          <Label htmlFor="auth-email">Email</Label>
          <Input
            id="auth-email"
            type="email"
            spellCheck={false}
            autoComplete="email"
            aria-invalid={errors.email ? "true" : "false"}
            aria-describedby={errors.email ? "auth-email-error" : undefined}
            {...form.register("email")}
          />
          {errors.email && (
            <p id="auth-email-error" className="text-xs text-red-600">
              {errors.email.message}
            </p>
          )}
        </div>

        <div className="space-y-1.5">
          <Label htmlFor="auth-password">Password</Label>
          <Input
            id="auth-password"
            type="password"
            autoComplete={mode === "login" ? "current-password" : "new-password"}
            aria-invalid={errors.password ? "true" : "false"}
            aria-describedby={errors.password ? "auth-password-error" : undefined}
            {...form.register("password")}
          />
          {errors.password && (
            <p id="auth-password-error" className="text-xs text-red-600">
              {errors.password.message}
            </p>
          )}
        </div>

        <Button type="submit" className="w-full" disabled={authMutation.isPending}>
          {authMutation.isPending ? (
            <>
              <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
              Please wait…
            </>
          ) : mode === "login" ? (
            "Sign in"
          ) : (
            "Create account"
          )}
        </Button>
      </form>

      <p className="text-center text-sm text-neutral-600">
        {mode === "login" ? "New to Krikbuzz? " : "Already have an account? "}
        <button
          type="button"
          onClick={switchMode}
          className="font-medium text-primary hover:underline"
        >
          {mode === "login" ? "Create account" : "Sign in"}
        </button>
      </p>
    </div>
  );
}
