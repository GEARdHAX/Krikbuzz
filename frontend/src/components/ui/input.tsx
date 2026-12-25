import * as React from "react";
import { cn } from "../../lib/utils";

export const Input = React.forwardRef<HTMLInputElement, React.InputHTMLAttributes<HTMLInputElement>>(
  ({ className, type = "text", ...props }, ref) => {
    return (
      <input
        ref={ref}
        type={type}
        className={cn(
          "h-10 w-full min-w-0 rounded-md border border-line bg-white px-3 text-sm text-ink placeholder:text-neutral-500 focus:border-primary focus:outline-none focus-visible:ring-2 focus-visible:ring-primary/40 aria-[invalid=true]:border-red-600",
          className
        )}
        {...props}
      />
    );
  }
);
Input.displayName = "Input";
