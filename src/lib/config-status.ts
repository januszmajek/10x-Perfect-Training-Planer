import { SUPABASE_URL, SUPABASE_KEY } from "astro:env/server";

export interface ConfigStatus {
  name: string;
  configured: boolean;
  /** Selects the warning text in the `common` messages. */
  key: "supabase";
  docsUrl?: string;
}

export const configStatuses: ConfigStatus[] = [
  {
    name: "Supabase",
    configured: Boolean(SUPABASE_URL && SUPABASE_KEY),
    key: "supabase",
    docsUrl: "https://github.com/przeprogramowani/10x-astro-starter#supabase-configuration",
  },
];

export const missingConfigs = configStatuses.filter((s) => !s.configured);
