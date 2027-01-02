import { useEffect, useEffectEvent, useRef, type ReactNode } from "react";
import { CircleAlert } from "lucide-react";
import { cn } from "@/lib/utils";

const inputBase =
  "auth-input w-full rounded-lg bg-white border px-3 py-2 pl-10 text-ink placeholder:text-ink/45 focus:outline-none focus:ring-2 transition-colors";

interface FormFieldProps {
  id: string;
  name?: string;
  label: string;
  type?: string;
  value: string;
  onChange: (value: string) => void;
  placeholder?: string;
  error?: string;
  hint?: ReactNode;
  icon: ReactNode;
  endContent?: ReactNode;
}

export function FormField({
  id,
  name,
  label,
  type = "text",
  value,
  onChange,
  placeholder,
  error,
  hint,
  icon,
  endContent,
}: FormFieldProps) {
  const inputRef = useRef<HTMLInputElement>(null);

  // The user or a password manager can fill the field before React starts. React gets no change event for that text.
  const adoptEarlyInput = useEffectEvent(() => {
    const early = inputRef.current?.value;
    if (early && early !== value) onChange(early);
  });
  useEffect(() => {
    adoptEarlyInput();
  }, []);

  return (
    <div>
      <label htmlFor={id} className="text-ink/70 mb-1 block text-sm">
        {label}
      </label>
      <div className="relative">
        <span className="text-ink/50 absolute top-1/2 left-3 size-4 -translate-y-1/2">{icon}</span>
        <input
          ref={inputRef}
          id={id}
          name={name ?? id}
          type={type}
          value={value}
          onChange={(e) => {
            onChange(e.target.value);
          }}
          placeholder={placeholder}
          className={cn(inputBase, error ? "border-track-deep/40 focus:ring-track" : "border-ink/15 focus:ring-track")}
        />
        {endContent}
      </div>
      {error ? (
        <p className="text-track-deep mt-1 flex items-center gap-1 text-xs">
          <CircleAlert className="size-3" />
          {error}
        </p>
      ) : (
        hint
      )}
    </div>
  );
}
