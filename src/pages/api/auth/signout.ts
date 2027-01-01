import type { APIRoute } from "astro";
import { landingPath } from "@/lib/i18n/locale";
import { createClient } from "@/lib/supabase";

export const POST: APIRoute = async (context) => {
  const supabase = createClient(context.request.headers, context.cookies);
  if (supabase) {
    await supabase.auth.signOut();
  }
  return context.redirect(landingPath(context.locals.locale));
};
