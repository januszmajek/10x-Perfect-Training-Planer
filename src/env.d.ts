declare namespace App {
  interface Locals {
    supabase: import("@supabase/supabase-js").SupabaseClient<import("@/types/database.types").Database> | null;
    user: import("@supabase/supabase-js").User | null;
    /** The reads of this page, started before the Auth server confirmed `user`. Use them through `loadPageData`. */
    pageRead: import("@/lib/page-reads").StartedPageRead | null;
    /** The language of this request. */
    locale: import("@/lib/i18n/locale").Locale;
  }
}
