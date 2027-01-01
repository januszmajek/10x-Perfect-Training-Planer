import type { APIRoute } from "astro";
import { toAuthErrorCode } from "@/lib/auth-errors";
import { setLanguageCookie } from "@/lib/account-language";
import { isLocale } from "@/lib/i18n/locale";
import { createClient } from "@/lib/supabase";

export const POST: APIRoute = async (context) => {
  const form = await context.request.formData();
  const email = form.get("email") as string;
  const password = form.get("password") as string;

  const supabase = createClient(context.request.headers, context.cookies);
  if (!supabase) {
    return context.redirect("/auth/signin?error=not_configured");
  }
  const { data, error } = await supabase.auth.signInWithPassword({ email, password });

  if (error) {
    return context.redirect(`/auth/signin?error=${toAuthErrorCode(error)}`);
  }

  // A new device remembers the account language, also for the pages after sign-out.
  // Supabase returns null for a user that was created without metadata.
  const metadata = data.user.user_metadata as { language?: unknown } | null | undefined;
  if (isLocale(metadata?.language)) {
    setLanguageCookie(context.cookies, metadata.language, context.url.protocol === "https:");
  }

  return context.redirect("/dashboard", 303);
};
