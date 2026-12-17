import "server-only";
import { createClient } from "@supabase/supabase-js";

/** Server-Client mit service_role – umgeht RLS, NIE im Browser verwenden. */
export function supabaseAdmin() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !key) {
    throw new Error("NEXT_PUBLIC_SUPABASE_URL oder SUPABASE_SERVICE_ROLE_KEY fehlt");
  }
  return createClient(url, key, { auth: { persistSession: false } });
}
