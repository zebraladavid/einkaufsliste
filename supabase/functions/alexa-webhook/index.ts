// Supabase Edge Function (Deno): Empfängt Artikel vom Alexa-Skill.
// URL: https://<PROJECT-REF>.supabase.co/functions/v1/alexa-webhook
// Deploy: npx supabase functions deploy alexa-webhook --no-verify-jwt
// Secret:  npx supabase secrets set ALEXA_WEBHOOK_SECRET=...
// SUPABASE_URL und SUPABASE_SERVICE_ROLE_KEY stellt Supabase automatisch bereit.
import { createClient } from "@supabase/supabase-js";
import { handleWebhook } from "../_shared/webhook.ts";

Deno.serve((req) =>
  handleWebhook(req, {
    secret: Deno.env.get("ALEXA_WEBHOOK_SECRET"),
    client: () =>
      createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!, {
        auth: { persistSession: false },
      }),
  })
);
