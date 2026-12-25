declare namespace App {
  interface Locals {
    supabase: import("@supabase/supabase-js").SupabaseClient<import("@/types/database.types").Database> | null;
    /** The user that the Auth server confirmed. On page loads it stays null until `loadForVerifiedUser` resolves. */
    user: import("@supabase/supabase-js").User | null;
    /** The running Auth server check of a page load. Use it through `loadForVerifiedUser`. */
    sessionCheck: import("@/lib/request-session").SessionCheck | null;
  }
}
