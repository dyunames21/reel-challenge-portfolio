import { createClient } from "@supabase/supabase-js";

const rawSupabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL ?? "";
const supabaseAnonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY ?? "";

function normalizeSupabaseUrl(url: string) {
  if (!url) return url;
  const parsed = new URL(url);
  // Supabase client base URL must be project root, not /rest/v1 or /auth/v1.
  return parsed.origin;
}

const supabaseUrl = normalizeSupabaseUrl(rawSupabaseUrl);

export const supabase = createClient(supabaseUrl, supabaseAnonKey);