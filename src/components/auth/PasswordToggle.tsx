import { Eye, EyeOff } from "lucide-react";
import { useLocale } from "@/components/i18n";
import { authMessages } from "@/lib/i18n/messages/auth";

interface PasswordToggleProps {
  visible: boolean;
  onToggle: () => void;
}

export function PasswordToggle({ visible, onToggle }: PasswordToggleProps) {
  const text = authMessages[useLocale()];

  return (
    <button
      type="button"
      onClick={onToggle}
      className="text-muted-foreground hover:text-muted-foreground absolute top-1/2 right-3 -translate-y-1/2 transition-colors"
      aria-label={visible ? text.hidePassword : text.showPassword}
    >
      {visible ? <EyeOff className="size-4" /> : <Eye className="size-4" />}
    </button>
  );
}
