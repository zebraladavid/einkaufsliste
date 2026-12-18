// Supabase Edge Function (Deno): HTTPS-Endpoint für den Alexa-Skill.
// URL: https://<PROJECT-REF>.supabase.co/functions/v1/alexa
// Deploy: npx supabase functions deploy alexa --no-verify-jwt --use-api
// Skill-ID im Dashboard unter Edge Functions > Secrets als ALEXA_SKILL_ID hinterlegen.
import { createClient } from "@supabase/supabase-js";
import { handleAlexa } from "../_shared/alexa.ts";

Deno.serve((req) =>
  handleAlexa(req, {
    skillId: Deno.env.get("ALEXA_SKILL_ID"),
    client: () =>
      createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!, {
        auth: { persistSession: false },
      }),
  })
);
