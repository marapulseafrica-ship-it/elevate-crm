import { createClient } from "@supabase/supabase-js";
import { inngest } from "@/inngest/client";

// Every night: mark trials and paid plans whose end date has passed as expired.
// (The app also treats a passed end date as expired immediately, so this keeps the
// database and the admin dashboard in step.)
export const expireSubscriptions = inngest.createFunction(
  { id: "expire-subscriptions", triggers: [{ cron: "TZ=Africa/Lusaka 5 0 * * *" }] },
  async ({ step }) => {
    const expired = await step.run("expire-overdue-subscriptions", async () => {
      const supabaseAdmin = createClient(
        process.env.NEXT_PUBLIC_SUPABASE_URL!,
        process.env.SUPABASE_SERVICE_ROLE_KEY!
      );
      const { data, error } = await supabaseAdmin.rpc("expire_subscriptions");
      if (error) throw new Error(error.message);
      return data as number;
    });
    return { expired };
  }
);
