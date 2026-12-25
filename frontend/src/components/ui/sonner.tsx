import { Toaster as SonnerToaster } from "sonner";

// Toast container. Toasts sit at the top so they stay clear of the bottom navigation on phones.
export function Toaster() {
  return <SonnerToaster position="top-center" richColors closeButton />;
}
