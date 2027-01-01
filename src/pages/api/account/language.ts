import type { APIRoute } from "astro";
import { parseLanguageForm, saveAccountLanguage, setLanguageCookie } from "@/lib/account-language";
import { hasSameOrigin } from "@/lib/ai-provider-key-request";
import type { Locale } from "@/lib/i18n/locale";
import { setToastStatus, type ToastStatus } from "@/lib/toast-notifications";

export const prerender = false;

const ACCOUNT_PATH = "/account";

function redirectToAccount(context: Parameters<APIRoute>[0], status: ToastStatus): Response {
  setToastStatus(context.cookies, status, context.url.protocol === "https:");
  return context.redirect(ACCOUNT_PATH, 303);
}

export const POST: APIRoute = async (context) => {
  if (!context.locals.user || !context.locals.supabase) {
    return context.redirect("/auth/signin", 303);
  }

  if (!hasSameOrigin(context.request, context.url.origin)) {
    return redirectToAccount(context, "language-failed");
  }

  let language: Locale | null;

  try {
    const form = await context.request.formData();
    language = parseLanguageForm(form.entries());
  } catch {
    language = null;
  }

  if (!language || !(await saveAccountLanguage(context.locals.supabase, language))) {
    return redirectToAccount(context, "language-failed");
  }

  setLanguageCookie(context.cookies, language, context.url.protocol === "https:");
  return redirectToAccount(context, "language-saved");
};
