import React, { useState } from "react";
import { Check, KeyRound, LoaderCircle, Trash2, X } from "lucide-react";
import { LocaleProvider } from "@/components/i18n";
import { formatDate } from "@/lib/i18n/format";
import type { Locale } from "@/lib/i18n/locale";
import { accountMessages } from "@/lib/i18n/messages/account";
import { commonMessages } from "@/lib/i18n/messages/common";

const AI_PROVIDER_KEY_MAX_LENGTH = 512;

interface Props {
  configured: boolean;
  provider: "openrouter";
  updatedAt?: string;
  encryptionAvailable: boolean;
  locale: Locale;
}

function formatUpdatedAt(value: string | undefined, locale: Locale): string | null {
  if (!value) {
    return null;
  }

  const date = new Date(value);

  if (Number.isNaN(date.getTime())) {
    return null;
  }

  return formatDate(locale, date, {
    year: "numeric",
    month: "short",
    day: "numeric",
    hour: "2-digit",
    minute: "2-digit",
    timeZone: "UTC",
    timeZoneName: "short",
  });
}

export default function AiKeyForm({ configured, provider, updatedAt, encryptionAvailable, locale }: Props) {
  const text = accountMessages[locale].aiKey;
  const [apiKey, setApiKey] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [savePending, setSavePending] = useState(false);
  const [confirmingRemoval, setConfirmingRemoval] = useState(false);
  const [removePending, setRemovePending] = useState(false);
  const formattedUpdatedAt = formatUpdatedAt(updatedAt, locale);

  function handleSave(event: React.SubmitEvent<HTMLFormElement>) {
    if (apiKey.length === 0 || apiKey.length > AI_PROVIDER_KEY_MAX_LENGTH) {
      event.preventDefault();
      setError(text.keyRequired);
      return;
    }

    setError(null);
    setSavePending(true);
  }

  return (
    <LocaleProvider locale={locale}>
      <div>
        <div
          className={`flex flex-col gap-3 min-[540px]:flex-row min-[540px]:items-center min-[540px]:justify-between ${
            !configured ? "border-border border-b pb-5" : ""
          }`}
        >
          <div>
            <h2 className="text-foreground text-lg font-semibold">OpenRouter</h2>
            <p className="text-muted-foreground mt-1 text-sm">{text.provider(provider)}</p>
          </div>

          {configured ? (
            <div className="mt-1 flex items-start gap-3 min-[540px]:mt-0">
              <div className="min-w-0 text-left min-[540px]:text-right">
                <p className="text-primary text-sm font-semibold">{text.configured}</p>
                {formattedUpdatedAt && (
                  <p className="text-muted-foreground mt-1 text-xs">{text.updated(formattedUpdatedAt)}</p>
                )}
              </div>
              <button
                type="button"
                onClick={() => {
                  setConfirmingRemoval(true);
                }}
                aria-label={text.removeSavedKey}
                title={text.removeSavedKeyTitle}
                className="border-destructive/35 text-destructive hover:bg-destructive/8 focus-visible:outline-ring inline-flex size-10 shrink-0 items-center justify-center rounded-lg border transition-colors focus-visible:outline-2 focus-visible:outline-offset-2"
              >
                <Trash2 aria-hidden="true" className="size-4" />
              </button>
            </div>
          ) : (
            <span className="bg-muted text-muted-foreground mt-2 w-fit rounded-full px-2.5 py-1 text-xs font-medium sm:mt-0">
              {text.notConfigured}
            </span>
          )}
        </div>

        {!configured && (
          <form method="POST" action="/api/account/ai-key" className="mt-6 space-y-4" onSubmit={handleSave} noValidate>
            <div>
              <label htmlFor="apiKey" className="sr-only">
                {text.keyLabel}
              </label>
              <div className="relative mt-3">
                <KeyRound
                  aria-hidden="true"
                  className="text-muted-foreground pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2"
                />
                <input
                  id="apiKey"
                  name="apiKey"
                  type="password"
                  value={apiKey}
                  onChange={(event) => {
                    setApiKey(event.target.value);
                    if (error) setError(null);
                  }}
                  readOnly={savePending || !encryptionAvailable}
                  disabled={!encryptionAvailable}
                  maxLength={AI_PROVIDER_KEY_MAX_LENGTH}
                  autoComplete="off"
                  autoCapitalize="none"
                  spellCheck={false}
                  aria-invalid={error ? "true" : undefined}
                  aria-describedby={error ? "api-key-error" : undefined}
                  className="border-border bg-background/60 text-foreground placeholder:text-muted-foreground focus:border-primary/40 focus:ring-ring w-full rounded-lg border py-2.5 pr-3 pl-10 read-only:cursor-wait focus:ring-2 focus:outline-none disabled:cursor-not-allowed disabled:opacity-50"
                  placeholder={text.keyPlaceholder}
                />
              </div>
              {error && (
                <p id="api-key-error" role="alert" className="text-destructive mt-2 text-sm">
                  {error}
                </p>
              )}
            </div>

            <button
              type="submit"
              disabled={savePending || !encryptionAvailable}
              className="bg-primary text-primary-foreground hover:bg-primary focus-visible:outline-ring inline-flex min-h-10 w-full items-center justify-center gap-2 rounded-lg px-4 py-2.5 text-sm font-semibold transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 disabled:cursor-not-allowed disabled:opacity-50 sm:w-auto"
            >
              {savePending ? (
                <LoaderCircle aria-hidden="true" className="size-4 animate-spin" />
              ) : (
                <Check aria-hidden="true" className="size-4" />
              )}
              <span aria-live="polite">{savePending ? text.saving : text.save}</span>
            </button>
          </form>
        )}

        {configured && confirmingRemoval && (
          <div className="border-destructive/35 bg-destructive/8 mt-5 rounded-xl border p-4">
            <p className="text-destructive text-sm font-medium">{text.confirmRemovalQuestion}</p>
            <div className="mt-3 flex flex-col gap-2 sm:flex-row">
              <form
                method="POST"
                action="/api/account/ai-key/remove"
                onSubmit={() => {
                  setRemovePending(true);
                }}
              >
                <input type="hidden" name="confirm" value="true" />
                <button
                  type="submit"
                  disabled={removePending}
                  className="bg-destructive text-destructive-foreground hover:bg-destructive focus-visible:outline-ring inline-flex min-h-10 w-full items-center justify-center gap-2 rounded-lg px-4 py-2 text-sm font-semibold transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 disabled:cursor-not-allowed disabled:opacity-50 sm:w-auto"
                >
                  {removePending ? (
                    <LoaderCircle aria-hidden="true" className="size-4 animate-spin" />
                  ) : (
                    <Trash2 aria-hidden="true" className="size-4" />
                  )}
                  <span aria-live="polite">{removePending ? text.removing : text.confirmRemoval}</span>
                </button>
              </form>
              <button
                type="button"
                disabled={removePending}
                onClick={() => {
                  setConfirmingRemoval(false);
                }}
                className="border-border text-foreground hover:bg-muted focus-visible:outline-ring inline-flex min-h-10 w-full items-center justify-center gap-2 rounded-lg border px-4 py-2 text-sm font-medium transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 disabled:cursor-not-allowed disabled:opacity-50 sm:w-auto"
              >
                <X aria-hidden="true" className="size-4" />
                {commonMessages[locale].cancel}
              </button>
            </div>
          </div>
        )}
      </div>
    </LocaleProvider>
  );
}
