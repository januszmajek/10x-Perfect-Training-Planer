import type { APIRoute } from "astro";
import { toAuthErrorCode } from "@/lib/auth-errors";
import { createClient } from "@/lib/supabase";
import { setToastStatus } from "@/lib/toast-notifications";

export const POST: APIRoute = async (context) => {
  const form = await context.request.formData();
  const email = form.get("email") as string;
  const password = form.get("password") as string;

  const supabase = createClient(context.request.headers, context.cookies);
  if (!supabase) {
    return context.redirect("/auth/signup?error=not_configured");
  }
  const { data, error } = await supabase.auth.signUp({ email, password });

  if (error) {
    return context.redirect(`/auth/signup?error=${toAuthErrorCode(error)}`);
  }

  if (!data.session) {
    return context.redirect("/auth/signup?error=signup_unavailable");
  }

  setToastStatus(context.cookies, "account-created", context.url.protocol === "https:");
  return context.redirect("/dashboard", 303);
};
