import type { ReactNode } from "react";
import { Button } from "@/components/ui/button";

interface SubmitButtonProps {
  pending: boolean;
  pendingText: string;
  icon: ReactNode;
  children: ReactNode;
}

export function SubmitButton({ pending, pendingText, icon, children }: SubmitButtonProps) {
  return (
    <Button
      type="submit"
      disabled={pending}
      className="bg-ink hover:bg-ink/85 w-full rounded-lg px-4 py-2 font-medium text-white transition-colors"
    >
      {pending ? (
        <span className="flex items-center gap-2">
          <span className="border-ink/15 size-4 animate-spin rounded-full border-2 border-t-current" />
          {pendingText}
        </span>
      ) : (
        <span className="flex items-center gap-2">
          {icon}
          {children}
        </span>
      )}
    </Button>
  );
}
