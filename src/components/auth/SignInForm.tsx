import React, { useState } from "react";
import { Mail, Lock, LogIn } from "lucide-react";
import { FormField } from "@/components/auth/FormField";
import { PasswordToggle } from "@/components/auth/PasswordToggle";
import { SubmitButton } from "@/components/auth/SubmitButton";
import { ServerError } from "@/components/auth/ServerError";
import { useSingleSubmit } from "@/components/hooks/useSingleSubmit";
import { LocaleProvider } from "@/components/i18n";
import type { AuthErrorCode } from "@/lib/auth-errors";
import type { Locale } from "@/lib/i18n/locale";
import { authMessages } from "@/lib/i18n/messages/auth";

interface Props {
  serverError?: AuthErrorCode | null;
  locale: Locale;
}

export default function SignInForm({ serverError, locale }: Props) {
  const common = authMessages[locale];
  const text = common.signIn;
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [errors, setErrors] = useState<{ email?: string; password?: string }>({});

  const { formRef, startSubmit, pending, connectionLost } = useSingleSubmit();

  function validate() {
    const next: typeof errors = {};
    if (!email.trim()) {
      next.email = common.emailRequired;
    } else if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      next.email = common.emailInvalid;
    }
    if (!password) {
      next.password = common.passwordRequired;
    }
    setErrors(next);
    return Object.keys(next).length === 0;
  }

  function clearError(field: keyof typeof errors) {
    if (errors[field]) setErrors((prev) => ({ ...prev, [field]: undefined }));
  }

  function handleSubmit(e: React.SubmitEvent<HTMLFormElement>) {
    if (!validate() || !startSubmit()) {
      e.preventDefault();
    }
  }

  return (
    <LocaleProvider locale={locale}>
      <form
        ref={formRef}
        method="POST"
        action="/api/auth/signin"
        className="space-y-4"
        onSubmit={handleSubmit}
        noValidate
      >
        <FormField
          id="email"
          type="email"
          label={common.emailLabel}
          value={email}
          onChange={(v) => {
            setEmail(v);
            clearError("email");
          }}
          placeholder={common.emailPlaceholder}
          error={errors.email}
          icon={<Mail className="size-4" />}
        />

        <FormField
          id="password"
          label={common.passwordLabel}
          type={showPassword ? "text" : "password"}
          value={password}
          onChange={(v) => {
            setPassword(v);
            clearError("password");
          }}
          placeholder={text.passwordPlaceholder}
          error={errors.password}
          icon={<Lock className="size-4" />}
          endContent={
            <PasswordToggle
              visible={showPassword}
              onToggle={() => {
                setShowPassword(!showPassword);
              }}
            />
          }
        />

        <ServerError message={connectionLost ? text.connectionLost : serverError && common.errors[serverError]} />

        <SubmitButton pending={pending} pendingText={text.submitting} icon={<LogIn className="size-4" />}>
          {text.submit}
        </SubmitButton>
      </form>
    </LocaleProvider>
  );
}
